'use client';
import { useCallback, useEffect, useState } from 'react';
import { Button, ButtonLink } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { DirectionProvider } from '@/components/foundations/direction/direction';
import type { Facts } from '@/server/agent/qualification';
type Lead = {
  id: string;
  name: string;
  company: string;
  tags: string[];
  phone: string;
  score: number;
  ready: boolean;
  blocked: boolean;
  facts: Facts | null;
  price: string;
  checked_at: string;
  arjun_at: string;
  consent_at: string;
  meeting: string;
  follow_up_at:string;
  call_note: string;
  previous_summary: string;
  customer_note: string;
  model_usd: string;
  uploads: string;
  status: string;
};
type Data = {
  leads: Lead[];
  stats: Record<string, string>;
  countries: { region: string; outbound: string; templates: string }[];
  limits: {
    daily: number | null;
    monthly: number | null;
    today: number;
    month: number;
    known: boolean;
    service?: { markets: { country: string; paid: number; free: number; cost: number }[] };
    asOf: string;
    warning: boolean;
    paused: boolean;
  };
};
const box =
  'rounded-3xl border border-border-button-default bg-background-primary-default p-5 flex flex-col gap-4';
const date = (s: string) => (s ? new Date(s).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Pending');
const money = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const api = '/api/sales-control';
type Save = (a: Record<string, unknown>) => Promise<void>;
function Review({ lead: l, save }: { lead: Lead; save: Save }) {
  const [ref, setRef] = useState(''),
    [at, setAt] = useState('');
  const f = l.facts ?? {},
    paused = l.tags.includes('agent-off');
  const locked = l.tags.some((t) => ['opted-out', 'restricted:+92'].includes(t));
  return (
    <details className="rounded-3xl border border-border-button-default bg-background-primary-default p-4">
      <summary className="cursor-pointer text-body-medium">
        {l.name} · {l.company || f.business || l.phone} ·{' '}
        {l.blocked
          ? 'Restricted'
          : paused
            ? 'Paused'
            : l.facts && Object.keys(l.facts).length
              ? l.status + ' · ' + l.score + '/100'
              : 'Awaiting assessment'}{' '}
        {f.founderReason ? ' · Founder requested' : ''}
      </summary>
      <div className="mt-4 flex flex-col gap-4 text-body-regular">
        <p className="text-text-secondary">
          {f.summary ||
            f.requirement ||
            l.previous_summary ||
            (l.customer_note ? 'Recent customer message · ' + l.customer_note : 'No sales brief recorded yet.')}
        </p>
        {l.price && <p className="whitespace-pre-line text-body-medium">{l.price}</p>}
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {Object.entries({
            ...f,
            summary: '',
            'Call permission or request': date(l.consent_at),
            'Arjun consultation': date(l.arjun_at),
            'Call notes': l.call_note,
            Uploads: l.uploads,
            'Registry check': date(l.checked_at),
            'Model cost recorded': '$' + Number(l.model_usd).toFixed(4),
            'Meeting (IST)': date(l.meeting),
            'Follow-up (IST)':l.follow_up_at?date(l.follow_up_at):'None',
          })
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k}>
                <dt className="text-caption-1-semibold capitalize text-text-tertiary">
                  {k.replace(/([a-z])([A-Z])/g, '$1 $2')}
                </dt>
                <dd className="break-words">{v}</dd>
              </div>
            ))}
        </dl>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href={'/inbox?leadId=' + encodeURIComponent(l.id)}>Open chat</ButtonLink>
          {!locked &&
            (!l.blocked ? (
              <>
                <Button
                  variant="secondary"
                  onClick={() => save({ id: l.id, action: paused ? 'resume' : 'pause' })}
                >
                  {paused ? 'Resume AI' : 'Pause AI'}
                </Button>
                <Button variant="danger" onClick={() => save({ id: l.id, action: 'block' })}>
                  Block outreach
                </Button>
              </>
            ) : (
              <Button variant="secondary" onClick={() => save({ id: l.id, action: 'restore' })}>
                Restore with AI paused
              </Button>
            ))}
        </div>
        {!l.blocked && Number(l.uploads) > 0 && !l.checked_at && (
          <div className="flex flex-col gap-2">
            <p>Check the uploaded certificate with its issuing registry. Trading and legal names may differ.</p>
            <Input
              label="Registry and verification reference"
              value={ref}
              onChange={setRef}
              placeholder="GST, Udyam or Trade licence reference"
            />
            <Button
              variant="secondary"
              disabled={ref.trim().length < 8}
              onClick={() => save({ action: 'verify', id: l.id, evidence: ref })}
            >
              I verified the registration
            </Button>
          </div>
        )}
        {f.founderReason && !l.ready && (
          <p>
            Booking requires a qualified scope, commercial terms, timeline, accepted proposal or agreement stage,
            Arjun consultation and verified documents.
          </p>
        )}
        {l.ready && !l.meeting && (
          <>
            <Input
              label="Agreed founder meeting time in IST"
              placeholder="YYYY-MM-DD HH:mm"
              value={at}
              onChange={setAt}
            />
            <Button
              disabled={
                !/^\d{4}-\d\d-\d\d [0-2]\d:[0-5]\d$/.test(at) || isNaN(Date.parse(at.replace(' ', 'T') + '+05:30'))
              }
              onClick={() =>
                save({ action: 'approve', id: l.id, at: new Date(at.replace(' ', 'T') + '+05:30').toISOString() })
              }
            >
              Approve and schedule
            </Button>
          </>
        )}
      </div>
    </details>
  );
}
export default function SalesControl() {
  const [data, setData] = useState<Data>(),
    [error, setError] = useState(''),
    [q, setQ] = useState(''),
    [daily, setDaily] = useState(''),
    [monthly, setMonthly] = useState('');
  const load = useCallback(async (query: string, init = false) => {
    try {
      const r = await fetch(api + '?q=' + encodeURIComponent(query), { cache: 'no-store' });
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      setData(d);
      if (init) {
        setDaily(String(d.limits.daily ?? ''));
        setMonthly(String(d.limits.monthly ?? ''));
      }
      setError('');
    } catch (e) {
      setError(String(e));
    }
  }, []);
  useEffect(() => {
    void load('', true);
  }, [load]);
  const save: Save = async (a) => {
    try {
      const r = await fetch(api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(a),
      });
      if (!r.ok) throw Error((await r.json()).error);
      await load(q);
    } catch (e) {
      setError(String(e));
    }
  };
  const b = data?.limits;
  return (
    <DirectionProvider
      locale="en-IN"
      className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-4 text-text-primary md:p-8"
    >
      <h1 className="text-title-1-medium">Sales control</h1>
      {error && (
        <p role="alert" className="sticky top-0 bg-background-primary-default p-3 text-text-error-primary">
          {error}
        </p>
      )}
      {!data && !error && <p>Loading conversation data…</p>}
      {data && b && (
        <>
          <section className={box}>
            <h2 className="text-title-3-semibold">Outreach overview</h2>
            <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
              {Object.entries({
                country: '+92 restricted',
                stopped: 'Non-buyers',
                paused: 'AI paused',
                requests: 'Founder requests',
                calls: 'Arjun calls reviewed',
                verified: 'Registrations verified',
                clients: 'Client records',
              }).map(([key, label]) => (
                <div key={key}>
                  <dt className="text-body-2-regular text-text-secondary">{label}</dt>
                  <dd className="text-title-2-medium">{data.stats[key]}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setQ('restricted:');
                  void load('restricted:');
                }}
              >
                Restricted contacts
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setQ('founderReason');
                  void load('founderReason');
                }}
              >
                Founder requests
              </Button>
            </div>
          </section>
          <section className={box}>
            <h2 className="text-title-3-semibold">WhatsApp spending</h2>
            <p>
              {b.known
                ? 'Today ' + money(b.today) + ' · This month ' + money(b.month)
                : 'Billing data unavailable'}{' '}
              · Last feed {date(b.asOf)} IST
            </p>
            {b.paused ? (
              <p role="alert">Paid outreach paused. Check limits and billing coverage.</p>
            ) : (
              b.warning && <p role="alert">Spending reached 80% of a limit.</p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Daily limit (₹)" value={daily} onChange={setDaily} />
              <Input label="Monthly limit (₹)" value={monthly} onChange={setMonthly} />
            </div>
            <p className="text-body-2-regular text-text-secondary">
              Leave blank for no limit. Reported spend can lag. Limits pause nonessential templates. Owner notices
              and essential service replies remain available.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={![daily, monthly].every((v) => !v || /^[1-9]\d*$/.test(v))}
                onClick={() =>
                  save({ action: 'limits', daily: Number(daily) || null, monthly: Number(monthly) || null })
                }
              >
                Save limits
              </Button>
              <ButtonLink href="/costing" variant="secondary">
                Cost breakdown
              </ButtonLink>
            </div>
            <p className="text-body-medium">Meta service messages this month</p>
            {b.service?.markets.map((m) => (
              <p key={m.country}>
                {m.country} · {m.paid} paid · {m.free} free · {money(m.cost)}
              </p>
            ))}
            <p className="text-body-medium">Last 30 days · CRM sends</p>
            {data.countries.map((c) => (
              <p key={c.region}>
                {c.region} · {c.outbound} outbound · {c.templates} templates
              </p>
            ))}
          </section>
          <h2 className="text-title-3-semibold">Lead review</h2>
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void load(q);
            }}
          >
            <Input
              label="Search the latest 100 matches"
              value={q}
              onChange={setQ}
              placeholder="Name, phone, tag or project"
            />
            <Button type="submit">Search</Button>
          </form>
          {data.leads.map((l) => (
            <Review key={l.id} lead={l} save={save} />
          ))}
          {!data.leads.length && <p>No matching contacts.</p>}
        </>
      )}
    </DirectionProvider>
  );
}
