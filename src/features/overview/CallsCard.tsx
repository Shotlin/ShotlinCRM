'use client';

import { useCallback, useEffect, useState } from 'react';
import { PhoneIncoming, PhoneMissed, PhoneOff } from 'lucide-react';
import { Link } from '../../lib/router';

type CallRow = {
  id: string;
  leadId: string | null;
  name: string;
  phone: string;
  status: string;
  startedAt: string;
  durationSeconds: number | null;
  seen: boolean;
};

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// Recent WhatsApp calls, with missed ones on top so nobody is forgotten.
export function CallsCard() {
  const [calls, setCalls] = useState<CallRow[]>([]);
  const [missedUnseen, setMissedUnseen] = useState(0);

  const load = useCallback(() => {
    void fetch('/api/calls', { cache: 'no-store' })
      .then((response) => response.json())
      .then((payload: { calls: CallRow[]; missedUnseen: number }) => {
        setCalls(payload.calls);
        setMissedUnseen(payload.missedUnseen);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 15_000);
    return () => clearInterval(timer);
  }, [load]);

  const markSeen = () => {
    void fetch('/api/calls/seen', { method: 'POST' }).then(load);
  };

  const shown = calls.slice(0, 6);
  return (
    <section className="card calls-card" aria-label="WhatsApp calls">
      <div className="calls-head">
        <h2>
          WhatsApp calls
          {missedUnseen ? <span className="calls-badge">{missedUnseen} missed</span> : null}
        </h2>
        {missedUnseen ? (
          <button type="button" className="text-link" onClick={markSeen}>
            Mark as seen
          </button>
        ) : null}
      </div>
      {shown.length ? (
        <ul>
          {shown.map((call) => (
            <li key={call.id} className={call.status === 'missed' && !call.seen ? 'missed' : ''}>
              {call.status === 'missed' ? <PhoneMissed size={16} /> : call.status === 'declined' ? <PhoneOff size={16} /> : <PhoneIncoming size={16} />}
              <Link to="/inbox">{call.name || call.phone}</Link>
              <span>
                {call.status === 'missed'
                  ? 'Missed call'
                  : call.status === 'declined'
                    ? 'Declined'
                    : call.status === 'no_answer'
                      ? 'No answer'
                    : call.durationSeconds
                      ? `${Math.floor(call.durationSeconds / 60)}m ${call.durationSeconds % 60}s`
                      : call.status}
              </span>
              <time>{when(call.startedAt)}</time>
            </li>
          ))}
        </ul>
      ) : (
        <p className="calls-empty">No calls yet. When someone calls your WhatsApp number, it rings here.</p>
      )}
    </section>
  );
}
