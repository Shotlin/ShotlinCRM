'use client';

import { useEffect, useState } from 'react';
import { RealtimeKitProvider, useRealtimeKitClient } from '@cloudflare/realtimekit-react';
import { RtkMeeting } from '@cloudflare/realtimekit-react-ui';

export function Room({
  authToken,
  onJoined,
  onLeft,
  skipSetup = false,
  initialMedia,
}: {
  authToken: string;
  onJoined?: () => void;
  onLeft: () => void;
  skipSetup?: boolean;
  initialMedia?: { audio: boolean; video: boolean };
}) {
  const [meeting, initMeeting] = useRealtimeKitClient();
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let mounted = true;
    // The initial SDK instance and its credentials both belong to this mounted room.
    // Use the client returned by init for cleanup, including a slow setup.
    const pending = Promise.resolve().then(() => mounted ? initMeeting({
      authToken,
      defaults: {
        audio: initialMedia?.audio ?? false,
        video: initialMedia?.video ?? false,
        mediaConfiguration: {
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } },
          screenshare: { width: { max: 1920 }, height: { max: 1080 }, frameRate: { ideal: 12, max: 24 } },
        },
      },
    }) : undefined);
    void pending.then((client) => {
      if (mounted && !client) setLoadFailed(true);
    }).catch(() => { if (mounted) setLoadFailed(true); });
    return () => {
      mounted = false;
      void pending.then((client) => client?.leave()).catch(() => undefined);
    };
  }, [authToken, initMeeting, initialMedia]);

  useEffect(() => {
    if (!meeting) return;
    const joined = ({ reconnected }: { reconnected: boolean }) => { if (!reconnected) onJoined?.(); };
    const left = ({ state }: { state: string }) => { if (state !== 'disconnected') onLeft(); };
    meeting.self.on('roomJoined', joined);
    meeting.self.on('roomLeft', left);
    return () => {
      meeting.self.off('roomJoined', joined);
      meeting.self.off('roomLeft', left);
    };
  }, [meeting, onJoined, onLeft]);

  if (loadFailed) return <p role="alert" className="p-4 text-body-regular text-text-error-primary">Could not open the call. Return to the lobby to try again.</p>;
  if (!meeting) return <p role="status" className="p-4 text-body-regular text-text-secondary">Opening the call…</p>;

  return (
    <div className="h-full min-h-96 w-full overflow-hidden">
      <RealtimeKitProvider value={meeting}>
        <RtkMeeting mode="fill" meeting={meeting} showSetupScreen={!skipSetup} />
      </RealtimeKitProvider>
    </div>
  );
}
