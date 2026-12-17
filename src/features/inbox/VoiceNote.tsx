'use client';

import { useEffect, useRef, useState } from 'react';
import { Mic, SendHorizontal, Trash2 } from 'lucide-react';
import { useCrmStore } from '../../store/crmStore';
import { useToast } from '../../components/ui/Toast';
import { micErrorMessage } from '../../lib/mic';

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

function pickType() {
  for (const type of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

// Hold-free voice note: tap the mic, speak, tap send. Sent as a real WhatsApp voice message.
export function VoiceNote({ leadId, disabled }: { leadId: string; disabled?: boolean }) {
  const refresh = useCrmStore((state) => state.refresh);
  const { notify } = useToast();
  const [recording, setRecording] = useState(false);
  const [sending, setSending] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const send = useRef(true);

  useEffect(() => {
    if (!recording) return;
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 500);
    return () => clearInterval(timer);
  }, [recording]);

  const release = () => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  };

  // Leaving the chat or the page never leaves the microphone on.
  useEffect(() => () => {
    send.current = false;
    if (recorder.current?.state === 'recording') recorder.current.stop();
    release();
  }, []);

  async function start() {
    if (disabled || recording || sending) return;
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      notify(micErrorMessage(error));
      return;
    }
    const type = pickType();
    const media = new MediaRecorder(stream.current, type ? { mimeType: type } : undefined);
    chunks.current = [];
    send.current = true;
    media.ondataavailable = (event) => {
      if (event.data.size) chunks.current.push(event.data);
    };
    media.onstop = () => {
      release();
      setRecording(false);
      if (!send.current || !chunks.current.length) return;
      void upload(new Blob(chunks.current, { type: media.mimeType || type || 'audio/webm' }));
    };
    recorder.current = media;
    media.start();
    setSeconds(0);
    setRecording(true);
  }

  async function upload(blob: Blob) {
    setSending(true);
    try {
      const form = new FormData();
      form.set('leadId', leadId);
      form.set('body', '');
      form.set('voice', '1');
      form.set('file', new File([blob], 'voice-note', { type: blob.type }));
      form.set('clientIdempotencyKey', globalThis.crypto.randomUUID());
      const response = await fetch('/api/messages/media', { method: 'POST', body: form });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error ?? 'The voice note could not be sent');
      }
      await refresh().catch(() => undefined);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'The voice note could not be sent');
    } finally {
      setSending(false);
    }
  }

  const stop = (shouldSend: boolean) => {
    send.current = shouldSend;
    recorder.current?.stop();
  };

  if (recording) {
    return (
      <div className="wa-voice-bar" role="status" aria-label="Recording voice note">
        <button type="button" className="wa-icon-btn" onClick={() => stop(false)} aria-label="Cancel voice note">
          <Trash2 size={22} />
        </button>
        <span className="wa-voice-dot" aria-hidden="true" />
        <span className="wa-voice-time">{clock(seconds)}</span>
        <span className="wa-voice-hint">Recording…</span>
        <button type="button" className="wa-send ready" onClick={() => stop(true)} aria-label="Send voice note">
          <SendHorizontal size={22} />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      className="wa-send ready wa-mic"
      onClick={() => void start()}
      disabled={disabled || sending}
      aria-label="Record a voice note"
      title="Record a voice note"
    >
      <Mic size={22} />
    </button>
  );
}
