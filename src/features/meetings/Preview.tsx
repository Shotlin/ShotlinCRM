'use client';

import { useEffect, useRef, useState } from 'react';
import { RiMicLine, RiMicOffLine, RiVideoOnLine, RiVideoOffLine } from '@remixicon/react';
import { Button } from '@/components/base/buttons/button';

export function Preview({ name, onMediaChange }: { name: string; onMediaChange: (media: { audio: boolean; video: boolean }) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [camera, setCamera] = useState(false);
  const [mic, setMic] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => {
    stream.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function toggle(kind: 'audio' | 'video') {
    const existing = stream.current?.getTracks().find((track) => track.kind === kind && track.readyState === 'live');
    if (existing) {
      existing.stop();
      stream.current?.removeTrack(existing);
      if (kind === 'audio') setMic(false);
      else setCamera(false);
      onMediaChange({ audio: kind === 'audio' ? false : mic, video: kind === 'video' ? false : camera });
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: kind === 'audio', video: kind === 'video' });
      if (!stream.current) stream.current = new MediaStream();
      const track = media.getTracks()[0];
      stream.current.addTrack(track);
      track.onended = () => { if (kind === 'audio') setMic(false); else setCamera(false); };
      if (video.current) video.current.srcObject = stream.current;
      if (kind === 'audio') setMic(true);
      else setCamera(true);
      onMediaChange({ audio: kind === 'audio' ? true : mic, video: kind === 'video' ? true : camera });
      setError('');
    } catch {
      setError(`Could not access your ${kind === 'audio' ? 'microphone' : 'camera'}. Check browser permissions.`);
    }
  }

  return (
    <div className="flex w-full flex-col gap-4">
      <div className="relative grid aspect-video w-full place-items-center overflow-hidden rounded-3xl bg-background-tertiary-default">
        <video ref={video} autoPlay muted playsInline className={camera ? 'h-full w-full object-cover' : 'hidden'} />
        {!camera && <span className="grid size-24 place-items-center rounded-full bg-accent-700 text-title-1-medium text-text-primary">{name.trim().charAt(0).toUpperCase() || 'S'}</span>}
        <div className="absolute bottom-4 flex gap-2">
          <Button iconOnly variant="secondary" leadingIcon={mic ? RiMicLine : RiMicOffLine} aria-label={mic ? 'Turn microphone off' : 'Turn microphone on'} onClick={() => void toggle('audio')} />
          <Button iconOnly variant="secondary" leadingIcon={camera ? RiVideoOnLine : RiVideoOffLine} aria-label={camera ? 'Turn camera off' : 'Turn camera on'} onClick={() => void toggle('video')} />
        </div>
      </div>
      {error && <p role="alert" className="text-body-regular text-text-error-primary">{error}</p>}
    </div>
  );
}
