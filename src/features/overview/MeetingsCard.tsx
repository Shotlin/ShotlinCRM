'use client';

import { useEffect, useState } from 'react';
import { RiCheckLine, RiFileCopyLine, RiPhoneLine, RiWhatsappLine } from '@remixicon/react';
import { meetingClock, meetingLink, meetingMessage, missedCallLink } from '../../lib/meeting-text';
import { Link } from '../../lib/router';
import { CallResultForm } from './CallResultForm';

type Meeting = {
  leadId: string; at: string; brief: string; name: string; phone: string;
  outcome: string | null; note: string; proposal: string | null;
};

const day = (value: number | string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(value));
// A call counts as "now" from ten minutes before until half an hour after its time.
const OVER_AFTER = 30 * 60_000;

function countdown(at: number, now: number) {
  const minutes = Math.round((at - now) / 60_000);
  if (minutes <= 10 && minutes >= -30) return minutes > 0 ? `in ${minutes} min` : 'now';
  if (minutes < 0) return 'time passed';
  const hours = Math.floor(minutes / 60);
  return hours >= 24 ? `in ${Math.round(hours / 24)} days` : hours ? `in ${hours}h ${minutes % 60}m` : `in ${minutes} min`;
}

// Booked calls, with today's in red and one tap to introduce yourself from your own WhatsApp.
export function MeetingsCard() {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [founder, setFounder] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState('');
  const [open, setOpen] = useState('');
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const load = () => {
      setNow(Date.now());
      void fetch('/api/meetings', { cache: 'no-store' })
        .then((response) => (response.ok ? response.json() : null))
        .then((payload: { meetings: Meeting[]; founder: string } | null) => {
          if (!payload) return;
          setMeetings(payload.meetings);
          setFounder(payload.founder);
        })
        .catch(() => undefined);
    };
    load();
    const timer = setInterval(load, 20_000);
    return () => clearInterval(timer);
  }, [version]);

  const copy = (key: string, value: string) => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(''), 1500);
    });
  };

  const today = meetings.filter((meeting) => day(meeting.at) === day(now));
  const next = meetings.find((meeting) => !meeting.outcome && new Date(meeting.at).getTime() + OVER_AFTER > now);

  return (
    <section className={`card meetings-card${today.some((meeting) => !meeting.outcome && new Date(meeting.at).getTime() + OVER_AFTER > now) ? ' live' : ''}`} aria-label="Meetings">
      <div className="meetings-head">
        <h2>
          Meetings
          {today.length ? <span className="meetings-badge">{today.length} today</span> : null}
        </h2>
        <span>India time</span>
      </div>
      {meetings.length ? (
        <ul>
          {meetings.map((meeting) => {
            const at = new Date(meeting.at).getTime();
            const over = at + OVER_AFTER <= now;
            const isToday = day(meeting.at) === day(now);
            const text = { name: meeting.name, phone: meeting.phone, at: meeting.at, founder };
            const state = meeting.outcome ? 'closed' : over ? 'over' : isToday ? (meeting === next ? 'today next' : 'today') : '';
            return (
              <li key={meeting.leadId} className={state}>
                <div className="meeting-when">
                  <strong>{meetingClock(meeting.at)}</strong>
                  <span>{meeting.outcome === 'talked' ? 'talked' : meeting.outcome === 'no_answer' ? 'no answer' : countdown(at, now)}</span>
                </div>
                <div className="meeting-who">
                  <Link to={`/leads/${meeting.leadId}`}>{meeting.name || meeting.phone}</Link>
                  <span>{meeting.phone}</span>
                  {meeting.brief ? <p>{meeting.brief}</p> : null}
                  {meeting.outcome ? (
                    <p className={`meeting-result ${meeting.outcome}`}>
                      <b>{meeting.outcome === 'talked' ? 'Call done' : 'No answer'}</b>
                      {meeting.note ? `\n${meeting.note}` : ''}
                    </p>
                  ) : null}
                  {meeting.proposal ? (
                    <div className="meeting-proposal">
                      <span>{meeting.proposal === 'sent' ? 'Proposal sent' : 'Proposal to make'}</span>
                      {meeting.proposal === 'wanted' ? <Link to={`/agreements/new?kind=proposal&leadId=${meeting.leadId}`}>Add my proposal PDF</Link> : null}
                    </div>
                  ) : null}
                </div>
                <div className="meeting-actions">
                  <button type="button" className="meeting-mark" aria-expanded={open === meeting.leadId} onClick={() => setOpen(open === meeting.leadId ? '' : meeting.leadId)}>
                    <RiCheckLine size={18} aria-hidden />
                    {meeting.outcome ? 'Change result' : 'What happened?'}
                  </button>
                  {meeting.outcome === 'no_answer' ? (
                    <a className="meeting-wa" href={missedCallLink(text)} target="_blank" rel="noreferrer">
                      <RiWhatsappLine size={18} aria-hidden />
                      Say we tried to call
                    </a>
                  ) : null}
                  <a className="meeting-wa" href={meetingLink(text)} target="_blank" rel="noreferrer">
                    <RiWhatsappLine size={18} aria-hidden />
                    WhatsApp with intro
                  </a>
                  <a href={`tel:${meeting.phone}`}>
                    <RiPhoneLine size={16} aria-hidden />
                    Phone call
                  </a>
                  <button type="button" onClick={() => copy(`n${meeting.leadId}`, meeting.phone)}>
                    <RiFileCopyLine size={16} aria-hidden />
                    {copied === `n${meeting.leadId}` ? 'Copied' : 'Copy number'}
                  </button>
                  <button type="button" onClick={() => copy(`t${meeting.leadId}`, meetingMessage(text))}>
                    <RiFileCopyLine size={16} aria-hidden />
                    {copied === `t${meeting.leadId}` ? 'Copied' : 'Copy message'}
                  </button>
                </div>
                {open === meeting.leadId ? (
                  <CallResultForm
                    meeting={meeting}
                    onSaved={() => {
                      setOpen('');
                      setVersion((value) => value + 1);
                    }}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="meetings-empty">No meetings booked. When a customer agrees a time, it shows here.</p>
      )}
    </section>
  );
}
