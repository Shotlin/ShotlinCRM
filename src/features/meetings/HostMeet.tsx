'use client';

import { RiArrowLeftLine, RiFileCopyLine, RiPlayCircleLine, RiVideoOnLine } from '@remixicon/react';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useState } from 'react';
import { Button, ButtonLink } from '@/components/base/buttons/button';
import { guestUrl, meetRequest } from './api';

const Room = dynamic(() => import('./Room').then((module) => module.Room), { ssr: false });
const recordingLabels = {
  starting: 'Starting',
  recording: 'Recording',
  processing: 'Saving to R2',
  ready: 'Ready',
  failed: 'Recording failed',
};

type Status = {
  title: string;
  leadId: string | null;
  state: 'open' | 'ending' | 'ended';
  inviteOpen: boolean;
  waiting: Array<{ id: string; name: string }>;
  recordings: Array<{ id: string; state: keyof typeof recordingLabels; createdAt: string }>;
};

export function HostMeet({ meetingId }: { meetingId: string }) {
  const path = `/api/meetings/${meetingId}`;
  const [status, setStatus] = useState<Status | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pollError, setPollError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const next = await meetRequest<Status>(path, undefined, controller.signal);
        if (controller.signal.aborted) return;
        setStatus(next);
        setPollError('');
        if (next.state === 'ended') setAuthToken(null);
      } catch (cause) {
        if (controller.signal.aborted) return;
        setPollError((cause as Error).message);
      }
      timer = window.setTimeout(poll, 2500);
    }

    timer = window.setTimeout(poll, 0);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [path]);

  const record = useCallback(async () => {
    setError('');
    try {
      await meetRequest(path, { action: 'record' });
    } catch (cause) {
      setError((cause as Error).message);
    }
  }, [path]);

  const onJoined = useCallback(() => {
    setJoined(true);
    void record();
  }, [record]);

  const onLeft = useCallback(() => {
    setJoined(false);
    setAuthToken(null);
  }, []);

  async function act(body: Record<string, unknown>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await meetRequest<{ authToken?: string }>(path, body);
      if (result.authToken) setAuthToken(result.authToken);
      else {
        if (body.action === 'end') onLeft();
        if (body.action === 'revoke') setNotice('The guest invitation has been revoked.');
        setStatus(await meetRequest<Status>(path));
      }
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(guestUrl(meetingId));
      setNotice('Guest link copied.');
    } catch {
      setError('Could not copy the guest link.');
    }
  }

  const activeRecording = status?.recordings[0]?.state === 'recording';

  return (
    <main className="dark flex min-h-dvh w-full flex-col gap-4 bg-background-full px-4 py-4 text-text-primary">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col items-start gap-2">
          <ButtonLink href={status?.leadId ? `/meet?leadId=${encodeURIComponent(status.leadId)}` : '/meet'} leadingIcon={RiArrowLeftLine} variant="ghost">Back to meetings</ButtonLink>
          <h1 className="text-title-2-medium text-text-primary"><bdi>{status?.title ?? 'Shotlin Meet'}</bdi></h1>
        </div>
        {status && status.state !== 'ended' && (
          <div className="flex flex-wrap gap-2">
            {status.inviteOpen && <Button leadingIcon={RiFileCopyLine} variant="secondary" onClick={() => void copyLink()}>Copy guest link</Button>}
            {status.inviteOpen && <Button variant="secondary" disabled={busy} onClick={() => void act({ action: 'revoke' })}>Revoke guest invite</Button>}
            <Button variant="danger" disabled={busy} onClick={() => void act({ action: 'end' })}>
              {status.state === 'ending' ? 'Retry ending meeting' : 'End for everyone'}
            </Button>
          </div>
        )}
      </header>
      {pollError && <p role="alert" className="text-body-regular text-text-error-primary">{pollError}</p>}
      {error && <p role="alert" className="text-body-regular text-text-error-primary">{error}</p>}
      {notice && <p role="status" className="text-body-regular text-text-secondary">{notice}</p>}
      {!status && !pollError && <p role="status" className="text-body-regular text-text-secondary">Loading meeting…</p>}
      {status && (
        <div className="grid flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <section aria-label="Call" className="flex min-h-0 min-w-0 flex-col gap-3">
            {authToken ? (
              <>
                <div className="min-h-96 flex-1"><Room authToken={authToken} onJoined={onJoined} onLeft={onLeft} /></div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={onLeft}>Return to host lobby</Button>
                  {joined && !activeRecording && (
                    <Button variant="secondary" disabled={busy} onClick={() => void act({ action: 'record' })}>Start or retry recording</Button>
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-col items-start gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5">
                <h2 className="text-title-3-semibold text-text-primary">{status.state === 'ended' ? 'Meeting ended' : 'Host room'}</h2>
                {status.state === 'open' && (
                  <>
                    <p className="text-body-regular text-text-secondary">Join the call to start recording, then admit your guests from the waiting room.</p>
                    <Button leadingIcon={RiVideoOnLine} disabled={busy} onClick={() => void act({ action: 'join' })}>Join as host</Button>
                  </>
                )}
              </div>
            )}
          </section>
          <aside className="flex flex-col gap-4">
            {status.state === 'open' && (
              <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-4">
                <h2 className="text-title-3-semibold text-text-primary">Waiting room</h2>
                {status.waiting.length === 0 && (
                  <p className="text-body-regular text-text-secondary">{status.inviteOpen ? 'No guests waiting.' : 'The guest invitation is closed.'}</p>
                )}
                {status.waiting.length > 0 && !activeRecording && (
                  <p className="text-body-regular text-text-secondary">Guests can be admitted once recording starts.</p>
                )}
                <ul className="flex flex-col gap-3">
                  {status.waiting.map((guest) => (
                    <li key={guest.id} className="flex flex-col gap-2 border-t border-separator-border pt-3">
                      <bdi className="wrap-anywhere text-body-medium text-text-primary">{guest.name}</bdi>
                      <div className="flex flex-wrap gap-2">
                        <Button size="small" disabled={busy || !activeRecording} onClick={() => void act({ action: 'decide', guestId: guest.id, admit: true })}>Admit</Button>
                        <Button size="small" variant="secondary" disabled={busy} onClick={() => void act({ action: 'decide', guestId: guest.id, admit: false })}>Deny</Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-4">
              <h2 className="text-title-3-semibold text-text-primary">Recordings</h2>
              {status.recordings.length === 0 && <p className="text-body-regular text-text-secondary">No recording yet.</p>}
              <ul className="flex flex-col gap-3">
                {status.recordings.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-col gap-1">
                      <span className="text-body-medium text-text-primary">{recordingLabels[item.state]}</span>
                      <time dateTime={item.createdAt} className="text-caption-1-semibold text-text-secondary">{new Date(item.createdAt).toLocaleString('en-IN')}</time>
                    </div>
                    {item.state === 'ready' && (
                      <ButtonLink href={`${path}/recordings/${item.id}`} target="_blank" rel="noopener noreferrer" variant="secondary" size="small" leadingIcon={RiPlayCircleLine}>
                        Open MP4
                      </ButtonLink>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      )}
    </main>
  );
}
