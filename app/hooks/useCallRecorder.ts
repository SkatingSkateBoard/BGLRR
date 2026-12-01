"use client";

import { useRef, useCallback } from "react";
import { Room, RoomEvent, RemoteTrack, Track } from "livekit-client";
import { createClient } from "@/utils/supabase/client";
import { saveChunk, loadSessions, deleteRows } from "@/utils/audio/recording-storage";
import { stitchToWav } from "@/utils/audio/stitch-audio";

export function useCallRecorder(room: Room | undefined, requestId: number) {
  const ctxRef = useRef<AudioContext | null>(null);
  const destRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const mergerRef = useRef<ChannelMergerNode | null>(null);
  const sourcesRef = useRef<MediaStreamAudioSourceNode[]>([]);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const addedRef = useRef<Set<string>>(new Set());
  const mimeRef = useRef("audio/webm");
  const cleanupRef = useRef<(() => void) | null>(null);
  // Every IndexedDB write is chained here so stop and finalize can wait for them
  const pendingWritesRef = useRef<Promise<void>>(Promise.resolve());

  // Connects track into a specific channel (0 = Left/Operator, 1 = Right/Resident)
  const addTrack = useCallback((mst: MediaStreamTrack, channelIndex: number) => {
    if (!ctxRef.current || !mergerRef.current) return;
    if (addedRef.current.has(mst.id)) return;
    if (mst.readyState === "ended") return;

    addedRef.current.add(mst.id);
    try {
      const source = ctxRef.current.createMediaStreamSource(new MediaStream([mst]));
      source.connect(mergerRef.current, 0, channelIndex);
      sourcesRef.current.push(source); // Prevent browser GC mid-call
    } catch (e) {
      console.error(`Failed to connect channel ${channelIndex}:`, e);
      addedRef.current.delete(mst.id);
    }
  }, []);

  // Starts a new recording session. Each join creates one session.
  const start = useCallback(async () => {
    if (!room || recorderRef.current) return;

    // 1. Native 48kHz WebRTC rate (prevents Chrome resampling distortion)
    const ctx = new AudioContext({ sampleRate: 48000 });
    await ctx.resume();
    ctxRef.current = ctx;

    // 2. Explicit 2-channel stereo destination
    const dest = ctx.createMediaStreamDestination();
    dest.channelCount = 2;
    dest.channelCountMode = "explicit";
    dest.channelInterpretation = "speakers";
    destRef.current = dest;

    // 3. Stereo merger (0 = Left, 1 = Right)
    const merger = ctx.createChannelMerger(2);
    merger.connect(dest);
    mergerRef.current = merger;

    // 4. Local user (Operator -> Channel 0 / Left)
    room.localParticipant.audioTrackPublications.forEach((p) => {
      if (p.track?.mediaStreamTrack) addTrack(p.track.mediaStreamTrack, 0);
    });

    // 5. Existing remote user (Resident -> Channel 1 / Right)
    room.remoteParticipants.forEach((participant) =>
      participant.audioTrackPublications.forEach((p) => {
        if (p.track?.mediaStreamTrack) addTrack(p.track.mediaStreamTrack, 1);
      })
    );

    // 6. Dynamic track listeners
    const onSub = (track: RemoteTrack) => {
      if (track.kind === Track.Kind.Audio && track.mediaStreamTrack) {
        addTrack(track.mediaStreamTrack, 1);
      }
    };

    const onLocal = (pub: any) => {
      if (pub.track?.kind === Track.Kind.Audio && pub.track?.mediaStreamTrack) {
        addTrack(pub.track.mediaStreamTrack, 0);
      }
    };

    room.on(RoomEvent.TrackSubscribed, onSub);
    room.on(RoomEvent.LocalTrackPublished, onLocal);

    cleanupRef.current = () => {
      room.off(RoomEvent.TrackSubscribed, onSub);
      room.off(RoomEvent.LocalTrackPublished, onLocal);
    };

    // 7. Browser-compatible codec selection
    if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) {
      mimeRef.current = "audio/webm;codecs=opus";
    } else if (MediaRecorder.isTypeSupported("audio/mp4;codecs=mp4a.40.2")) {
      mimeRef.current = "audio/mp4;codecs=mp4a.40.2";
    } else {
      mimeRef.current = "audio/mp4";
    }

    // Session identity lives in closure so late chunks always land in the right session
    const sessionStart = Date.now();
    let seq = 0;
    const mime = mimeRef.current;

    // 64kbps gives 32kbps per channel so Tagalog consonants stay crisp
    const recorder = new MediaRecorder(dest.stream, {
      mimeType: mime,
      audioBitsPerSecond: 64000,
    });

    recorder.ondataavailable = (e) => {
      if (!e.data || e.data.size === 0) return;
      const row = { requestId, sessionStart, seq: ++seq, blob: e.data, mime };
      pendingWritesRef.current = pendingWritesRef.current
        .then(() => saveChunk(row))
        .catch((err) => console.error("Chunk save failed:", err));
    };

    recorder.start(5000);
    recorderRef.current = recorder;
  }, [room, addTrack, requestId]);

  // Stops the current session and makes sure every chunk is in IndexedDB.
  // Does not upload anything.
  const stopSession = useCallback(async () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
        if (recorder.state === "recording") recorder.requestData(); // Flush final buffer
        recorder.stop();
      });
    }
    recorderRef.current = null;

    cleanupRef.current?.();
    cleanupRef.current = null;
    addedRef.current.clear();

    sourcesRef.current.forEach((s) => s.disconnect());
    sourcesRef.current = [];

    if (ctxRef.current) {
      await ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }
    mergerRef.current = null;
    destRef.current = null;

    await pendingWritesRef.current;
  }, []);

  // Stops recording, stitches every saved session into one WAV, uploads it,
  // and returns the storage path. Chunks stay in IndexedDB until clear() is called,
  // so a failed notify can be retried.
  const finalize = useCallback(async (): Promise<string | null> => {
    await stopSession();

    const { sessions } = await loadSessions(requestId);
    if (sessions.length === 0) return null;

    const wav = await stitchToWav(sessions); // throws if nothing decodes

    const path = `request-${requestId}/${Date.now()}.wav`;
    const { error } = await createClient()
      .storage.from("call-recordings")
      .upload(path, wav, { contentType: "audio/wav" });

    if (error) throw error;
    return path;
  }, [requestId, stopSession]);

  // Removes this request's local chunks after the upload and notify have succeeded
  const clear = useCallback(async () => {
    const { ids } = await loadSessions(requestId);
    if (ids.length > 0) await deleteRows(ids);
  }, [requestId]);

  return { start, stopSession, finalize, clear };
}