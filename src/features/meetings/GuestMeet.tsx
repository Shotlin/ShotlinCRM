'use client';

import { RiLockLine, RiVideoOnLine } from '@remixicon/react';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { Preview } from './Preview';
import { meetRequest } from './api';

const Room = dynamic(() => import('./Room').then((module) => module.Room), { ssr: false });

type Lobby = { secret: string } | { authToken: string } | 'denied' | 'closed' | 'left' | null;

export function GuestMeet({ meetingId }: { meetingId: string }) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [lobby, setLobby] = useState<Lobby>(null);
  const [error, setError] = useState('');
  const [media, setMedia] = useState({ audio: false, video: false });
  const [saving, setSaving] = useState(false);
  const endpoint = `/api/meetings/guest/${meetingId}`;
  const secret = lobby && typeof lobby === 'object' && 'secret' in lobby ? lobby.secret : null;
  const authToken = lobby && typeof lobby === 'object' && 'authToken' in lobby ? lobby.authToken : null;
  const leave = useCallback(() => setLobby('left'), []);

  useEffect(() => {
    if (!secret) return;
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const result = await meetRequest<{ state: 'waiting' | 'admitted' | 'closed' | 'denied'; authToken?: string }>(
          endpoint, { action: 'poll', secret }, controller.signal,
        );
        if (controller.signal.aborted) return;
        setError('');
        if (result.state === 'admitted' && result.authToken) {
          setLobby({ authToken: result.authToken });
          return;
        }
        if (result.state === 'closed' || result.state === 'denied') {
          setLobby(result.state);
          return;
        }
      } catch (cause) {
        if (controller.signal.aborted) return;
        setError((cause as Error).message);
      }
      timer = window.setTimeout(poll, 2000);
    }

    timer = window.setTimeout(poll, 0);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [secret, endpoint]);

  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const result = await meetRequest<{ secret: string }>(endpoint, { action: 'request', name, password });
      setPassword('');
      setLobby(result);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  }


  if (authToken) {
    return (
      <main className="dark flex h-dvh flex-col bg-background-full text-text-primary">
        <Room authToken={authToken} onLeft={leave} skipSetup initialMedia={media} />
      </main>
    );
  }

  return (
    <main className="dark flex min-h-dvh flex-col bg-background-full text-text-primary">
      <header className="flex items-center justify-between border-b border-separator-border px-6 py-4">
        <span className="text-headline-medium">Shotlin Meet</span>
        <span className="text-body-2-regular text-text-secondary">This meeting is recorded</span>
      </header>
      <div className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-8 px-6 py-10 md:grid-cols-2">
        <Preview name={name} onMediaChange={setMedia} />
        <section className="mx-auto flex w-full max-w-md flex-col gap-5">
          <div className="flex flex-col gap-2">
            <h1 className="text-title-2-medium">{secret ? 'Waiting for the host' : 'Join your meeting'}</h1>
            <p className="text-body-regular text-text-secondary">
              {secret ? 'Your request has been sent. Check your camera and microphone while you wait.' : 'Enter your name and meeting password to request access.'}
            </p>
          </div>
          {secret ? (
            <div className="flex flex-col items-start gap-4">
              <p role="status" className="text-body-medium text-text-secondary">Waiting for approval…</p>
              <Button variant="secondary" onClick={() => { setError(''); setLobby(null); }}>Cancel request</Button>
            </div>
          ) : lobby ? (
            <div className="flex flex-col items-start gap-4">
              <p role="status" className="text-body-regular">{lobby === 'left' ? 'You left the call.' : lobby === 'denied' ? 'The host declined your request.' : 'The meeting or your request has expired.'}</p>
              <Button variant="secondary" onClick={() => setLobby(null)}>Return to join form</Button>
            </div>
          ) : (
            <form className="flex flex-col gap-4" onSubmit={request}>
              <Input label="Your name" value={name} onChange={setName} name="name" isRequired inputDir="auto" />
              <Input label="Meeting password" value={password} onChange={setPassword} name="password" type="password" isRequired inputDir="ltr" leadingIcon={RiLockLine} />
              <Button leadingIcon={RiVideoOnLine} type="submit" disabled={saving} className="w-full">{saving ? 'Requesting…' : 'Request to join'}</Button>
            </form>
          )}
          {error && <p role="alert" className="text-body-regular text-text-error-primary">{error}</p>}
        </section>
      </div>
    </main>
  );
}
