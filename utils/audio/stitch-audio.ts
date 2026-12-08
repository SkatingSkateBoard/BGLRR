const SRC_RATE = 48000;
const TARGET_RATE = 16000; // speech stays clear and is good for your transcription step

export async function stitchToWav(sessions: Blob[]): Promise<Blob> {
  const decodeCtx = new AudioContext({ sampleRate: SRC_RATE });
  const decoded: AudioBuffer[] = [];
  for (const blob of sessions) {
    try {
      decoded.push(await decodeCtx.decodeAudioData(await blob.arrayBuffer()));
    } catch (e) {
      console.warn("Skipping unreadable recording session:", e);
    }
  }
  await decodeCtx.close();
  if (decoded.length === 0) throw new Error("No decodable audio");

  const channels = 2;
  const total = decoded.reduce((n, b) => n + b.length, 0);
  const merged = new AudioBuffer({ numberOfChannels: channels, length: total, sampleRate: SRC_RATE });

  let offset = 0;
  for (const b of decoded) {
    for (let c = 0; c < channels; c++) {
      const src = b.getChannelData(Math.min(c, b.numberOfChannels - 1));
      merged.copyToChannel(src, c, offset);
    }
    offset += b.length;
  }

  // Resample to the target rate
  const frames = Math.ceil((total * TARGET_RATE) / SRC_RATE);
  const off = new OfflineAudioContext(channels, frames, TARGET_RATE);
  const node = off.createBufferSource();
  node.buffer = merged;
  node.connect(off.destination);
  node.start();
  const rendered = await off.startRendering();

  return encodeWav(rendered);
}

function encodeWav(buf: AudioBuffer): Blob {
  const ch = buf.numberOfChannels;
  const rate = buf.sampleRate;
  const dataSize = buf.length * ch * 2;
  const view = new DataView(new ArrayBuffer(44 + dataSize));
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };

  str(0, "RIFF"); view.setUint32(4, 36 + dataSize, true); str(8, "WAVE");
  str(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, ch, true); view.setUint32(24, rate, true);
  view.setUint32(28, rate * ch * 2, true); view.setUint16(32, ch * 2, true); view.setUint16(34, 16, true);
  str(36, "data"); view.setUint32(40, dataSize, true);

  const chans = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let p = 44;
  for (let i = 0; i < buf.length; i++) {
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, chans[c][i]));
      view.setInt16(p, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      p += 2;
    }
  }
  return new Blob([view], { type: "audio/wav" });
}