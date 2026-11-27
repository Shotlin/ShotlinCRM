'use client';

import { RiAddLine, RiArrowLeftLine, RiFileCopyLine, RiSendPlaneLine, RiVideoOnLine, RiTimeLine, RiLockLine } from '@remixicon/react';
import { useEffect, useState, type FormEvent } from 'react';
import { Button, ButtonLink } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { guestUrl, meetRequest } from './api';

type Entry = { id: string; title: string; state: 'open' | 'ending' | 'ended'; createdAt: string };
type Created = { id: string; password: string; inviteExpiresAt: string };
type List = { rooms: Entry[]; configured: boolean };

export function MeetingList({ leadId }: { leadId?: string }) {
  const [list, setList] = useState<List | null>(null);
  const [title, setTitle] = useState('Client meeting');
  const [created, setCreated] = useState<Created | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const path = leadId ? `/api/meetings?leadId=${encodeURIComponent(leadId)}` : '/api/meetings';

  useEffect(() => {
    const controller = new AbortController();
    void meetRequest<List>(path, undefined, controller.signal).then(setList).catch((cause: Error) => {
      if (!controller.signal.aborted) setError(cause.message);
    });
    return () => controller.abort();
  }, [path]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const room = await meetRequest<Created>('/api/meetings', { leadId, title });
      setCreated(room);
      setList((current) => current && {
        ...current,
        rooms: [{ id: room.id, title: title.trim(), state: 'open', createdAt: new Date().toISOString() }, ...current.rooms],
      });
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copy(value: string, message: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(message);
    } catch {
      setError('Clipboard access is unavailable. Select and copy the text instead.');
    }
  }

  async function send(id: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await meetRequest<{ duplicate?: boolean }>('/api/messages/send', {
        leadId,
        body: `Join your Shotlin Meet call in Chrome: ${guestUrl(id)}\nEnter the password shared by your host, then request to join.`,
        clientIdempotencyKey: `meet-invite-${id}`,
      });
      setNotice(result.duplicate
        ? 'This invite was already queued. Check its delivery status in the Inbox.'
        : 'Invite queued for WhatsApp. Share the password separately.');
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page">
      <div className="flex w-full flex-col gap-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-2">
            <h1 className="text-title-1-medium text-text-primary">Shotlin Meet</h1>
            <p className="text-body-regular text-text-secondary">Create a private meeting and share the link with your guests.</p>
          </div>
          <ButtonLink href={leadId ? `/inbox?leadId=${encodeURIComponent(leadId)}` : '/'} leadingIcon={RiArrowLeftLine} variant="secondary">
            {leadId ? 'Back to Inbox' : 'Back to overview'}
          </ButtonLink>
        </header>

        <div className="grid items-start gap-6 lg:grid-cols-2">
          <section className="flex flex-col gap-6 rounded-3xl border border-border-button-default bg-background-primary-default p-6">
            <div className="flex items-start gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-background-tertiary-default text-foreground-icon-primary">
                <RiVideoOnLine aria-hidden="true" className="size-6" />
              </span>
              <div className="flex flex-col gap-1">
                <h2 className="text-title-3-semibold">Start a meeting</h2>
                <p className="text-body-2-regular text-text-secondary">Give your meeting a name to create an invite.</p>
              </div>
            </div>
            {list?.configured && (
              <form className="flex flex-col gap-4" onSubmit={create}>
                <Input label="Meeting title" value={title} onChange={setTitle} isRequired />
                <Button type="submit" leadingIcon={RiAddLine} disabled={busy} className="w-full">{busy ? 'Creating meeting…' : 'Create meeting link'}</Button>
              </form>
            )}
            {list && !list.configured && <p role="status" className="text-body-regular text-text-secondary">Meeting service is unavailable. Check your meeting settings.</p>}
            {!list && !error && <p role="status" className="text-body-regular text-text-secondary">Loading…</p>}
          </section>

          {created ? (
            <section className="flex flex-col gap-5 rounded-3xl border border-border-button-default bg-background-primary-default p-6">
              <div className="flex flex-col gap-1">
                <h2 className="text-title-3-semibold">Your meeting is ready</h2>
                <p className="text-body-2-regular text-text-secondary">Share the link and password with your guests.</p>
              </div>
              <div className="flex flex-col gap-3">
                <Input label="Meeting link" isReadOnly value={guestUrl(created.id)} inputDir="ltr" />
                <Button variant="secondary" leadingIcon={RiFileCopyLine} onClick={() => void copy(guestUrl(created.id), 'Link copied.')}>Copy link</Button>
              </div>
              <div className="flex flex-col gap-3">
                <Input label="Meeting password" isReadOnly value={created.password} inputDir="ltr" leadingIcon={RiLockLine} />
                <Button variant="secondary" leadingIcon={RiFileCopyLine} onClick={() => void copy(created.password, 'Password copied.')}>Copy password</Button>
                <p className="text-body-2-regular text-text-secondary">Copy the password now. It is only shown once. The link expires after 24 hours.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <ButtonLink href={`/meet/host/${created.id}`} leadingIcon={RiVideoOnLine}>Open host room</ButtonLink>
                {leadId && <Button variant="secondary" leadingIcon={RiSendPlaneLine} disabled={busy} onClick={() => void send(created.id)}>Send link on WhatsApp</Button>}
              </div>
            </section>
          ) : (
            <section className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-6">
              <h2 className="text-headline-medium">How guests join</h2>
              <p className="text-body-regular text-text-secondary">Guests enter the meeting password and wait for you to admit them. You can share your screen and record the call.</p>
            </section>
          )}
        </div>

        {error && <p role="alert" className="text-body-regular text-text-error-primary">{error}</p>}
        {notice && <p role="status" className="text-body-regular text-text-secondary">{notice}</p>}

        {list && (
          <section className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <RiTimeLine aria-hidden="true" className="size-5 text-foreground-icon-secondary" />
              <h2 className="text-title-3-semibold">Your meetings</h2>
            </div>
            {list.rooms.length === 0 && <p className="rounded-3xl border border-border-button-default bg-background-primary-default p-6 text-body-regular text-text-secondary">Your meetings will appear here.</p>}
            <ul className="flex flex-col gap-2">
              {list.rooms.map((room) => (
                <li key={room.id} className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-4">
                  <div className="flex min-w-0 items-center gap-4">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-background-tertiary-default text-foreground-icon-secondary"><RiVideoOnLine aria-hidden="true" className="size-5" /></span>
                    <div className="flex min-w-0 flex-col gap-1">
                      <span className="text-body-medium text-text-primary"><bdi>{room.title}</bdi></span>
                      <time dateTime={room.createdAt} className="text-caption-1-semibold text-text-secondary">{new Date(room.createdAt).toLocaleString('en-IN')}</time>
                    </div>
                  </div>
                  <ButtonLink href={`/meet/host/${room.id}`} variant="secondary">
                    {room.state === 'ended' ? 'View recordings' : 'Open host room'}
                  </ButtonLink>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
