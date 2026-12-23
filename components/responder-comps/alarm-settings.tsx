'use client';

import { Capacitor } from '@capacitor/core';
import { AlarmChannels } from '@/lib/native-alarm-channels';
import { CHANNELS, ANNOUNCEMENT_CHANNEL } from '@/lib/push/channels';

// Android only. Lets the responder turn on "Override Do Not Disturb" for each alarm.
export default function AlarmSettings() {
  if (!Capacitor.isNativePlatform()) return null;

  const alarms = CHANNELS.filter((c) => c.id !== ANNOUNCEMENT_CHANNEL);

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 space-y-2">
      <p className="font-semibold text-gray-900">Let alarms sound during Do Not Disturb</p>
      <p className="text-sm text-gray-600">
        Open each alarm below and turn on <strong>Override Do Not Disturb</strong>.
      </p>
      <div className="flex flex-wrap gap-2">
        {alarms.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => AlarmChannels.openChannelSettings({ channelId: c.id })}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50"
          >
            {c.name}
          </button>
        ))}
      </div>
    </section>
  );
}