'use client';

import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Link } from '../../lib/router';
import { useCrmStore } from '../../store/crmStore';

const DAYS = 14;
const dayKey = (value: string | number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(value));
const dayLabel = (value: number) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' }).format(value);
const axis = { fill: '#6e716b', fontSize: 11 };

function Chart({ title, note, data, bars }: { title: string; note: string; data: Record<string, string | number>[]; bars: { key: string; name: string; color: string }[] }) {
  return (
    <article className="card section-card">
      <div className="section-head">
        <div>
          <h2>{title}</h2>
          <p>{note}</p>
        </div>
        <Link to="/inbox" className="text-link">Inbox</Link>
      </div>
      <div className="lead-chart" role="img" aria-label={`${title}. ${note}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#efefec" vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axis} interval="preserveStartEnd" minTickGap={16} />
            <YAxis width={32} tickLine={false} axisLine={false} tick={axis} allowDecimals={false} />
            <Tooltip cursor={{ fill: 'rgba(128,128,128,0.12)' }} />
            {bars.length > 1 ? <Legend iconType="square" wrapperStyle={{ fontSize: 12 }} /> : null}
            {bars.map((bar) => (
              <Bar key={bar.key} dataKey={bar.key} name={bar.name} fill={bar.color} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </article>
  );
}

// Two weeks of real WhatsApp activity: who wrote for the first time, and how much was said.
export function LeadCharts({ now }: { now: Date }) {
  const messages = useCrmStore((state) => state.messages);
  const data = useMemo(() => {
    const days = Array.from({ length: DAYS }, (_, index) => {
      const at = now.getTime() - (DAYS - 1 - index) * 86_400_000;
      return { key: dayKey(at), label: dayLabel(at), newChats: 0, received: 0, sent: 0 };
    });
    const byKey = new Map(days.map((day) => [day.key, day]));
    const first = new Map<string, string>();
    for (const message of messages) {
      const day = byKey.get(dayKey(message.sentAt));
      if (message.direction === 'inbound') {
        const seen = first.get(message.leadId);
        if (!seen || message.sentAt < seen) first.set(message.leadId, message.sentAt);
        if (day) day.received += 1;
      } else if (day) day.sent += 1;
    }
    for (const at of first.values()) {
      const day = byKey.get(dayKey(at));
      if (day) day.newChats += 1;
    }
    return days;
  }, [messages, now]);

  return (
    <section className="lead-chart-grid" aria-label="Last 14 days">
      <Chart title="New chats" note={`People who wrote first, last ${DAYS} days.`} data={data} bars={[{ key: 'newChats', name: 'New chats', color: '#008069' }]} />
      <Chart title="Messages" note="Received and sent each day." data={data} bars={[{ key: 'received', name: 'Received', color: '#171816' }, { key: 'sent', name: 'Sent', color: '#25d366' }]} />
    </section>
  );
}
