'use client';

import { useEffect, useState, type ReactNode } from 'react';
import {
  RiWhatsappLine,
  RiPhoneLine,
  RiVoiceprintLine,
  RiClaudeLine,
  RiServerLine,
  RiTimeLine,
  RiSparklingLine,
  RiFileDownloadLine,
  RiErrorWarningLine,
  RiCoinsLine,
  RiRefreshLine,
  RiPulseLine,
  RiDatabase2Line,
  RiChatVoiceLine,
  RiCpuLine,
} from '@remixicon/react';
import { Button } from '@/components/base/buttons/button';
import { ButtonGroup, ButtonGroupItem } from '@/components/base/buttons/button-group';
import { StatCards } from '@/components/application/dashboard/stat-cards';
import type { CostReport, Period } from '@/server/costing/report';
import { cx } from '@/utils/cx';

const ranges = { today: 'Today', '7d': '7 days', '30d': '30 days', month: 'This month' } as const;
const sources = [
  ['claude', 'Claude agent', RiClaudeLine, 'bg-chart-5-active'],
  ['messages', 'WhatsApp messages', RiWhatsappLine, 'bg-chart-1-active'],
  ['sarvam', 'Sarvam AI', RiVoiceprintLine, 'bg-chart-4-active'],
  ['line', 'WhatsApp calling', RiPhoneLine, 'bg-chart-3-active'],
  ['server', 'Server', RiServerLine, 'bg-chart-2-active'],
] as const;
const count = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 1 });
const date = (t: string) =>
  new Date(t).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });
const stamp = (t?: string) =>
  t
    ? date(t) +
      ' · ' +
      new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })
    : 'Awaiting sync';
const currency = (n: number, unit: string) =>
  n.toLocaleString('en-IN', {
    style: 'currency',
    currency: unit,
    minimumFractionDigits: 2,
    maximumFractionDigits: n > 0 && n < 0.01 ? 6 : n > 0 && n < 1 ? 4 : 2,
  });
const hint = 'text-body-2-regular text-text-primary opacity-75';
const panel =
  'flex min-w-0 flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-4 sm:p-6';
const columns = 'grid gap-4 xl:grid-cols-2';
const link = 'text-text-primary! underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring';
type Money = (n: number | null | undefined) => string;

function Heading({ icon: Icon, children, value }: { icon: typeof RiCoinsLine; children: ReactNode; value?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-headline-medium">
        <Icon className="size-5 text-foreground-icon-secondary" aria-hidden />
        {children}
      </h2>
      {value && <span className="text-headline-medium tabular-nums">{value}</span>}
    </div>
  );
}
function Row({ name, detail, value }: { name: ReactNode; detail?: ReactNode; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-separator-border py-3">
      <div className="flex min-w-0 flex-col gap-1 wrap-anywhere">
        <div className="text-body-medium">{name}</div>
        {detail && <div className={hint}>{detail}</div>}
      </div>
      <div className="shrink-0 text-end text-body-medium tabular-nums">{value}</div>
    </div>
  );
}
function exportCosts(r: CostReport) {
  const data = [
    [
      'Day IST',
      'WhatsApp messages INR',
      'Line INR',
      'Sarvam INR metered',
      'Claude INR equivalent',
      'Server bills INR',
      'USD to INR',
      'FX date',
    ],
    ...r.daily.map((d) => [
      d.date,
      r.meta.known ? d.messages : null,
      r.meta.lineKnown ? d.line : null,
      d.sarvam,
      r.fx ? d.claude : null,
      r.bills ? d.server : null,
      r.fx?.rate,
      r.fx?.date,
    ]),
    [],
    ['Meta category', 'Delivered', 'Free', 'INR', 'INR per message'],
    ...r.meta.categories.map((c) => [
      c.category,
      c.volume,
      c.free,
      r.meta.known ? c.cost : null,
      r.meta.known && c.volume ? c.cost / c.volume : null,
    ]),
    [],
    ['Service market', 'Paid', 'Free', 'INR', 'INR per paid delivery'],
    ...(r.service?.markets ?? []).map((m) => [m.country, m.paid, m.free, m.cost, m.paid ? m.cost / m.paid : null]),
    [],
    [
      'Call UTC',
      'TTS model',
      'Seconds',
      'STT INR',
      'TTS INR',
      'Chat INR',
      'Est. line INR (already covered by Meta)',
      'Cache hits',
      'Saved INR',
      'Est. total INR',
      'INR/min',
      'Median response ms',
    ],
    ...r.voices.map((v) => [
      v.at,
      v.ttsModel,
      v.seconds,
      v.sttInr,
      v.ttsInr,
      v.llmInr,
      v.whatsappInr,
      v.cacheHits,
      v.audioSavingsInr,
      v.estimatedInr,
      v.estimatedInrPerMinute,
      v.voiceToAudioMsMedian,
    ]),
    [],
    ['Cache fills', 'Characters', 'Warm-up INR'],
    [r.warm.clips, r.warm.characters, r.warm.inr],
    [],
    ['Voice notes', 'Seconds', 'STT INR', 'Unpriced'],
    [r.notes.count, r.notes.seconds, r.notes.inr, r.notes.unknown],
    [],
    ['Claude', 'Requests', 'USD equivalent', 'Input', 'Output', 'Cache reads', 'Cache writes', 'Unpriced'],
    ...r.agent.map((a) => [a.name, a.requests, a.usd, a.input, a.output, a.cached, a.writes, a.unknown]),
    [],
    ['Issue', 'Count', 'Last UTC'],
    ...r.issues.map((i) => [i.code, i.count, i.last]),
    [],
    ['Week start', 'Week end', 'Sonnet summary', 'Suggested work'],
    ...r.history.map((h) => [h.from, h.to, h.summary, h.actions]),
  ];
  const csv = data
    .map((row) =>
      row
        .map(
          (c) =>
            '"' +
            String(c ?? '')
              .replace(/^\s*[=+@-]/, "'$&")
              .replaceAll('"', '""') +
            '"',
        )
        .join(','),
    )
    .join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
  a.download = 'shotlin-costs-' + r.period + '-' + r.daily.at(-1)?.date + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function Breakdown({ r, money }: { r: CostReport; money: Money }) {
  const [focus, setFocus] = useState<number | null>(null);
  const daily = r.daily;
  const totals = daily.map((d) => sources.reduce((n, [k]) => n + d[k], 0));
  const max = Math.max(0.001, ...totals);
  const index = focus ?? totals.indexOf(Math.max(...totals));
  const active = daily[index] ?? daily[0];
  const known = {
    claude: Boolean(r.fx),
    messages: r.meta.known,
    line: r.meta.lineKnown,
    server: r.bills > 0,
    sarvam: r.voices.length + r.notes.count + r.warm.characters > 0,
  };
  return (
    <div className="grid gap-4 xl:grid-cols-5">
      <section className={cx(panel, 'xl:col-span-3')}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className={hint}>Tracked spend · estimate</p>
            <div className="text-display-4-medium tabular-nums">{money(r.total)}</div>
          </div>
          <p className="rounded-full bg-background-secondary-default px-3 py-1 text-caption-1-medium text-text-primary opacity-75">
            {date(daily[0].date)} – {date(daily.at(-1)!.date)} IST
          </p>
        </div>
        <figure className="flex grow flex-col justify-end gap-2">
          <figcaption className="flex flex-wrap justify-between gap-2 text-body-2-medium">
            <span>
              {focus === null ? 'Peak day' : 'Selected day'} · {date(active.date)}
            </span>
            <span>{money(totals[index])}</span>
          </figcaption>
          <div
            className="relative flex h-36 items-stretch gap-0.5 border-b border-separator-border sm:gap-1"
            onMouseLeave={() => setFocus(null)}
          >
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="pointer-events-none absolute inset-x-0 border-t border-dashed border-separator-border"
                style={{ top: i * 25 + '%' }}
              />
            ))}
            {daily.map((d, i) => (
              <Button
                key={d.date}
                variant="ghost"
                className="relative h-full! min-w-0! flex-1 rounded-md! p-0! [&>span]:contents!"
                aria-label={date(d.date) + ' ' + money(totals[i])}
                onMouseEnter={() => setFocus(i)}
                onFocus={() => setFocus(i)}
                onClick={() => setFocus(i)}
                onBlur={() => setFocus(null)}
              >
                <span
                  className={cx(
                    'mx-auto flex h-full w-full max-w-14 flex-col-reverse justify-start overflow-hidden rounded-t-md transition-opacity',
                    focus !== null && i !== focus && 'opacity-50',
                  )}
                >
                  {sources.map(([key, , , color]) => (
                    <span key={key} className={cx('w-full', color)} style={{ height: (100 * d[key]) / max + '%' }} />
                  ))}
                </span>
              </Button>
            ))}
          </div>
          <div className="flex justify-between text-caption-1-regular text-text-primary opacity-75">
            {daily
              .filter(
                (_, i) => i === 0 || i === daily.length - 1 || (daily.length > 4 && i === Math.floor(daily.length / 2)),
              )
              .map((d) => (
                <span key={d.date}>{date(d.date)}</span>
              ))}
          </div>
        </figure>
        <p className={hint}>
          Includes reported Meta charges, measured AI usage and tagged server bills. Missing usage is excluded.
        </p>
      </section>
      <section className={cx(panel, 'xl:col-span-2')}>
        <Heading icon={RiCoinsLine}>Spend by service</Heading>
        <div className="flex h-3 overflow-hidden rounded-full bg-background-tertiary-default">
          {sources.map(([key, , , color]) => (
            <span
              key={key}
              className={color}
              style={{ width: (r.total ? (100 * r.totals[key]) / r.total : 0) + '%' }}
            />
          ))}
        </div>
        <div>
          {sources.map(([key, label, Icon, color]) => (
            <Row
              key={key}
              name={
                <span className="flex items-center gap-2">
                  <span className={cx('size-2 shrink-0 rounded-full', color)} />
                  <Icon className="size-5 shrink-0" aria-hidden />
                  {label}
                </span>
              }
              value={known[key] ? money(r.totals[key]) : key === 'server' ? 'No bill' : '—'}
            />
          ))}
        </div>
        <p className={hint}>
          {r.fx ? '$1 = ₹' + r.fx.rate + ' · ' + r.fx.date + ' · Frankfurter' : 'FX unavailable · USD charges excluded'}
        </p>
      </section>
    </div>
  );
}

function ServiceCharges({ r, money }: { r: CostReport; money: Money }) {
  const data = r.service;
  const countries = new Intl.DisplayNames(['en'], { type: 'region' });
  return (
    <section className={panel}>
      <Heading icon={RiWhatsappLine}>Service charges by country</Heading>
      <p className={hint}>
        The 24-hour window lets you reply without a template.{' '}
        <a
          className={link}
          href="https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/#free-tier-of-monthly-service-messages"
          target="_blank"
          rel="noreferrer"
        >
          Meta includes 1,000 free Service messages
        </a>{' '}
        per business number each month. Rates then depend on the recipient’s country.
      </p>
      {data ? (
        <>
          <div className="flex flex-col gap-1 rounded-xl bg-background-secondary-default p-3">
            <p className="text-body-medium">
              This month · {count(data.monthFree)} free · {count(data.monthPaid)} paid
            </p>
            <p className={hint}>
              {data.firstPaid
                ? 'First paid deliveries on ' + date(data.firstPaid) + ' IST'
                : 'No paid Service deliveries reported yet'}
            </p>
          </div>
          <div>
            <p className={cx(hint, 'pb-2')}>Selected period · average per paid delivery</p>
            {data.markets.map((m) => (
              <Row
                key={m.country}
                name={m.country === 'Unknown' ? 'Unspecified' : countries.of(m.country)}
                detail={count(m.paid) + ' paid · ' + count(m.free) + ' free'}
                value={
                  <>
                    {money(m.cost)}
                    {m.paid > 0 && <p className={hint}>{money(m.cost / m.paid)} each</p>}
                  </>
                }
              />
            ))}
            {!data.markets.length && <p className={hint}>No Service messages in this period.</p>}
          </div>
        </>
      ) : (
        <p className={hint}>Awaiting Meta pricing data</p>
      )}
    </section>
  );
}

function Details({ r, money }: { r: CostReport; money: Money }) {
  const v = r.voices;
  const sum = (pick: (row: (typeof v)[number]) => number | null) => v.reduce((n, x) => n + (pick(x) ?? 0), 0);
  const hits = sum((x) => x.cacheHits),
    misses = sum((x) => x.cacheMisses);
  const tts = [...new Set(v.map((x) => x.ttsModel))];
  const totalRequests = r.agent.reduce((n, m) => n + m.requests, 0);
  const dollars = (usd: number) => (r.fx ? money(usd * r.fx.rate) : currency(usd, 'USD'));
  const known = (a: number) => (v.length ? money(a) : '—');
  const first = r.agent[0];
  const utility = r.meta.categories.find((c) => c.category === 'UTILITY');
  const paid = utility ? utility.volume - utility.free : 0;
  const line = r.meta.lineKnown ? r.totals.line : null;
  return (
    <>
      <StatCards
        className="gap-2 sm:gap-4"
        stats={[
          {
            icon: RiWhatsappLine,
            label: 'Per message',
            value: money(r.meta.unit),
            caption: count(r.meta.volume) + ' delivered',
          },
          {
            icon: RiTimeLine,
            label: 'Per minute',
            value: money(r.rates.minute),
            caption: count(r.rates.seconds / 60) + ' metered min',
          },
          {
            icon: RiPhoneLine,
            label: 'Per call',
            value: money(r.rates.call),
            caption: r.rates.count + ' metered calls',
          },
          {
            icon: RiClaudeLine,
            label: 'Per Claude run',
            value: totalRequests && r.agent.every((a) => !a.unknown) ? dollars(r.usd / totalRequests) : '—',
            caption: count(totalRequests) + ' requests',
          },
        ].map((s) => ({ ...s, delta: '', deltaColor: 'neutral' as const }))}
      />
      <div className={columns}>
        <section className={panel}>
          <Heading icon={RiWhatsappLine} value={r.meta.known ? money(r.totals.messages) : '—'}>
            WhatsApp messages
          </Heading>
          <p className={hint}>
            {count(r.stats.sent)} sent · {count(r.stats.received)} incoming in CRM
          </p>
          <div>
            {r.meta.known
              ? r.meta.categories.map((c) => (
                  <Row
                    key={c.category}
                    name={<span className="capitalize">{c.category.toLowerCase().replaceAll('_', ' ')}</span>}
                    detail={
                      count(c.volume) +
                      ' delivered · ' +
                      count(c.volume - c.free) +
                      ' paid · ' +
                      count(c.free) +
                      ' free'
                    }
                    value={
                      <>
                        {money(c.cost)}
                        <p className={hint}>{c.volume ? money(c.cost / c.volume) + ' / msg' : '—'}</p>
                      </>
                    }
                  />
                ))
              : 'Meta pricing unavailable'}
          </div>
          <p className={hint}>
            Average includes free deliveries. Meta totals can lag CRM activity. Synced {stamp(r.meta.at)} IST.
          </p>
        </section>
        <ServiceCharges r={r} money={money} />
      </div>
      <div className={columns}>
        <section className={panel}>
          <Heading icon={RiCpuLine}>Messaging budget</Heading>
          <div>
            <Row
              name="Owner alerts"
              detail={r.stats.updates + ' updates saved · ' + r.stats.notices + ' notifications sent'}
              value={r.stats.waiting + ' waiting'}
            />
            <Row
              name="Templates delivered"
              detail="Owner alerts · agreement or payment reminders"
              value={r.stats.owner_templates + ' · ' + r.stats.reminders}
            />
            <Row
              name="Per paid utility message"
              detail="Average across all markets"
              value={utility && r.meta.known && paid > 0 ? money(utility.cost / paid) : '—'}
            />
          </div>
          <p className={hint}>
            One owner notification until you reply. No automatic sales follow-ups after silence. After 24 hours, only
            eligible agreement and payment reminders go to customers.
          </p>
          <p className={hint}>
            {first?.usd
              ? 'Review ' +
                first.name +
                ' first. It accounts for ' +
                count((first.usd * 100) / r.usd) +
                '% of Claude cost. Test cheaper routing on repeated questions before changing the default.'
              : 'Compare voice cache usage across calls before changing the voice.'}
          </p>
        </section>
      </div>
      <div className={columns}>
        <section className={panel}>
          <Heading icon={RiPhoneLine} value={money(line)}>
            WhatsApp calling
          </Heading>
          <p className={hint}>
            {r.stats.connected} connected in CRM · {r.meta.lineCalls} reported by Meta
          </p>
          <div>
            <Row
              name="Line per minute"
              detail={count(r.meta.lineSeconds / 60) + ' min from Meta'}
              value={money(line != null && r.meta.lineSeconds ? (line * 60) / r.meta.lineSeconds : null)}
            />
            <Row
              name="Line per call"
              detail={'Synced ' + stamp(r.meta.lineAt) + ' IST'}
              value={money(line != null && r.meta.lineCalls ? line / r.meta.lineCalls : null)}
            />
            <Row
              name="Metered voice + line"
              detail="Sample only · already covered above"
              value={r.rates.count ? money(r.rates.total) : '—'}
            />
            <Row
              name="Calls with full usage"
              detail="Line estimate, speech and conversation model"
              value={r.rates.count}
            />
          </div>
          <p className={hint}>
            Per-minute and per-call estimates use complete call records only. Post-call summaries appear under Claude.
          </p>
        </section>
      </div>
      <div className={columns}>
        <section className={panel}>
          <Heading
            icon={RiVoiceprintLine}
            value={v.length + r.notes.count + r.warm.characters ? money(r.totals.sarvam) : '—'}
          >
            Sarvam AI
          </Heading>
          <div>
            <Row
              name="Speech recognition"
              detail={count(sum((x) => Math.ceil(x.sttSamples / 16000))) + ' billable seconds'}
              value={known(sum((x) => x.sttInr))}
            />
            {tts.map((name) => {
              const rows = v.filter((x) => x.ttsModel === name);
              return (
                <Row
                  key={name}
                  name={'Speech · ' + name}
                  detail={
                    count(rows.reduce((n, x) => n + x.ttsCharacters, 0)) +
                    ' characters · ' +
                    rows.length +
                    (rows.length === 1 ? ' call' : ' calls')
                  }
                  value={
                    rows.some((x) => x.ttsInr == null) ? 'Partial' : money(rows.reduce((n, x) => n + x.ttsInr!, 0))
                  }
                />
              );
            })}
            <Row
              name={[...new Set(v.map((x) => x.chatModel))].join(', ') || 'Conversation model'}
              detail={
                count(sum((x) => x.promptTokens)) +
                ' input · ' +
                count(sum((x) => x.cachedTokens)) +
                ' cached · ' +
                count(sum((x) => x.completionTokens)) +
                ' output'
              }
              value={v.some((x) => x.llmInr == null) ? 'Partial' : known(sum((x) => x.llmInr))}
            />
            <Row
              name="Voice notes · Saaras v3"
              detail={r.notes.count + ' notes · ' + r.notes.seconds + ' seconds · ' + r.notes.unknown + ' unpriced'}
              value={r.notes.count ? money(r.notes.inr) : '—'}
            />
            <Row
              name="Cache warm-up"
              detail={r.warm.clips + ' clips · ' + count(r.warm.characters) + ' characters'}
              value={r.warm.unknown ? 'Partial' : r.warm.characters ? money(r.warm.inr) : '—'}
            />
            <Row
              name="Audio cache"
              detail={hits + ' hits · ' + misses + ' misses · ' + sum((x) => x.cacheBypasses) + ' bypasses'}
              value={hits + misses ? count((100 * hits) / (hits + misses)) + '%' : '—'}
            />
            <Row
              name="Estimated savings"
              detail={count(sum((x) => x.reusedCharacters)) + ' reused characters'}
              value={known(sum((x) => x.audioSavingsInr))}
            />
          </div>
          <p className={hint}>Only recorded usage is included. Cache savings are already reflected in speech costs.</p>
        </section>
        <section className={panel}>
          <Heading icon={RiClaudeLine} value={dollars(r.usd)}>
            Claude agent
          </Heading>
          <p className={hint}>
            {count(r.stats.rules)} preset replies · {count(r.stats.cached)} cached answers
          </p>
          <div>
            {r.agent.map((a) => (
              <Row
                key={a.name}
                name={a.name}
                detail={
                  <>
                    {count(a.requests)} requests{a.unknown ? ' · ' + a.unknown + ' unpriced' : ''}
                    {a.input + a.output > 0 && (
                      <p>
                        {count(a.input)} in · {count(a.output)} out · {count(a.cached)} cache reads · {count(a.writes)}{' '}
                        writes
                      </p>
                    )}
                  </>
                }
                value={a.unknown === a.requests ? '—' : dollars(a.usd)}
              />
            ))}
          </div>
          <p className={hint}>
            API-equivalent cost. Subscription bills can differ. Token counters exclude {count(r.legacy)} historical
            runs. Separate CRM analysis runs with token use and no price ({count(r.stats.unpriced)}) are excluded.
          </p>
        </section>
      </div>
      <section className={panel}>
        <Heading icon={RiChatVoiceLine}>Call details</Heading>
        <p className={hint}>
          Each row includes estimated line charges. The overall total uses Meta’s reported line cost once.
        </p>
        <div>
          {!v.length && <p>No metered calls in this period.</p>}
          {v.map((x, i) => (
            <Row
              key={i}
              name={stamp(x.at) + ' · ' + x.ttsModel + ' · ' + count(x.seconds) + 's'}
              detail={
                <>
                  {'STT ' +
                    money(x.sttInr) +
                    ' · TTS ' +
                    money(x.ttsInr) +
                    ' · Chat ' +
                    money(x.llmInr) +
                    ' · Line ' +
                    money(x.whatsappInr)}
                  <p>
                    {x.cacheHits} cache hits · Median response{' '}
                    {x.voiceToAudioMsMedian != null ? x.voiceToAudioMsMedian + ' ms' : 'unavailable'}
                  </p>
                </>
              }
              value={
                <>
                  {money(x.estimatedInr)}
                  <p className={hint}>{money(x.estimatedInrPerMinute)} / min</p>
                </>
              }
            />
          ))}
        </div>
      </section>
    </>
  );
}

function Diagnostics({ r, money }: { r: CostReport; money: Money }) {
  const [week, setWeek] = useState('');
  const current = r.history.find((h) => h.to === week) ?? r.history[0];
  const [show, setShow] = useState(false);
  return (
    <>
      <section className={panel}>
        <Heading icon={RiServerLine} value={r.bills ? money(r.totals.server) : 'No bill'}>
          Server costs
        </Heading>
        <p className={hint}>
          Add the CRM share in{' '}
          <a className={link} href="/expenses">
            Expenses
          </a>{' '}
          under Hosting, cloud &amp; APIs. Start the title with <strong>[server] </strong> followed by the provider.
          Bills count on the payment date.
        </p>
      </section>
      <div className={columns}>
        <section className={panel}>
          <Heading icon={RiSparklingLine}>Sonnet weekly review</Heading>
          {current ? (
            <>
              <p className={hint}>
                {date(current.from)} – {date(current.to)} · Saved weekly on Sunday IST
              </p>
              <p className="text-body-regular">{current.summary}</p>
              <p className="whitespace-pre-line rounded-2xl bg-background-secondary-default p-4 text-body-regular">
                {current.actions}
              </p>
              {r.history.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {r.history.map((h) => (
                    <Button
                      size="small"
                      key={h.to}
                      aria-pressed={current.to === h.to}
                      variant={current.to === h.to ? 'primary' : 'secondary'}
                      onClick={() => setWeek(h.to)}
                    >
                      Week ending {date(h.to)}
                    </Button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p>Waiting for the first complete report.</p>
          )}
        </section>
        <section className={panel}>
          <Heading icon={RiErrorWarningLine}>Error log</Heading>
          <p className={hint}>Grouped by service · last occurrence in IST</p>
          <div>
            {r.issues.length === 0 && 'No recorded errors in this period.'}
            {r.issues.map((i) => (
              <Row
                key={i.code}
                name={i.code.replaceAll('_', ' ')}
                detail={
                  <>
                    {stamp(i.last)}
                    {i.code.includes('401') && (
                      <p>
                        Check provider credentials in{' '}
                        <a className={link} href="/settings/ai">
                          AI settings
                        </a>
                        .
                      </p>
                    )}
                  </>
                }
                value={<span className="text-text-error-primary">{count(i.count)}</span>}
              />
            ))}
          </div>
        </section>
      </div>
      <div className="flex flex-col items-start gap-3">
        <Button variant="secondary" leadingIcon={RiDatabase2Line} aria-expanded={show} onClick={() => setShow(!show)}>
          Calculation notes
        </Button>
        {show && (
          <p className={hint}>
            Daily totals use India time and the displayed reference FX rate for the entire period. Meta analytics
            refresh every five minutes. Sarvam estimates use logged STT seconds, synthesized characters and reported
            token usage. Model prices and coverage can change. The weekly review uses the latest completed
            Sunday–Saturday period, independent of the dashboard filter. Invoices, provider credits and tax adjustments
            can differ.
          </p>
        )}
      </div>
    </>
  );
}

export function Costing() {
  const [range, setRange] = useState<Period>('7d');
  const [unit, setUnit] = useState<'INR' | 'USD'>('INR');
  const [version, reload] = useState(0);
  const [result, setResult] = useState<CostReport>();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setBusy(true);
      try {
        const response = await fetch('/api/costing?range=' + range, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (controller.signal.aborted) return;
        setResult(data);
        setError(false);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }
    void load();
    const check = () => {
      if (!document.hidden) void load();
    };
    const timer = setInterval(check, 60000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      controller.abort();
      document.removeEventListener('visibilitychange', check);
    };
  }, [range, version]);
  const r = result?.period === range ? result : undefined;
  const money: Money = (n) =>
    n == null ? '—' : unit === 'USD' ? (r?.fx ? currency(n / r.fx.rate, unit) : '—') : currency(n, unit);
  const stale = r && [r.meta.at, r.meta.lineAt].some((t) => !t || Date.parse(r.at) - Date.parse(t) > 900000);
  return (
    <div className="min-h-screen bg-background-full text-body-regular text-text-primary [&_button]:text-text-primary! [&_button[aria-pressed=true]]:text-text-white! [&_button]:text-body-medium! [&_button]:focus-visible:ring-2 [&_button]:focus-visible:ring-border-focus-ring">
      <div className="mx-auto flex max-w-screen-2xl flex-col gap-4 px-3 pt-5 pb-28 sm:px-6 lg:p-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-title-1-semibold">Automation costs</h1>
            <p className={cx('flex items-center gap-1.5', hint)}>
              <RiPulseLine className="size-4" aria-hidden />
              {busy ? 'Refreshing…' : r ? 'CRM updated ' + stamp(r.at) + ' IST' : 'Waiting for data'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ButtonGroup aria-label="Currency">
              {(['INR', 'USD'] as const).map((u) => (
                <ButtonGroupItem
                  key={u}
                  selected={unit === u}
                  className={unit === u ? 'bg-accent-600! text-text-white!' : undefined}
                  onClick={() => setUnit(u)}
                >
                  {u}
                </ButtonGroupItem>
              ))}
            </ButtonGroup>
            <Button
              leadingIcon={RiRefreshLine}
              iconOnly
              aria-label="Refresh data"
              variant="secondary"
              disabled={busy}
              onClick={() => reload((v) => v + 1)}
            />
            <Button
              variant="secondary"
              disabled={!r}
              leadingIcon={RiFileDownloadLine}
              onClick={() => r && exportCosts(r)}
            >
              Export CSV
            </Button>
          </div>
        </header>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ButtonGroup aria-label="Reporting period" className="max-w-full">
            {(Object.keys(ranges) as Period[]).map((k) => (
              <ButtonGroupItem
                key={k}
                selected={k === range}
                className={cx('px-2! sm:px-3!', k === range && 'bg-accent-600! text-text-white!')}
                onClick={() => setRange(k)}
              >
                {ranges[k]}
              </ButtonGroupItem>
            ))}
          </ButtonGroup>
          {r && (
            <p className={hint}>
              {r.bills ? '' : 'Server bill missing · '}
              {r.rates.count} fully metered calls
            </p>
          )}
        </div>
        {error && (
          <p role="alert" className="text-text-error-primary">
            Refresh failed. {r ? 'Showing the last available snapshot.' : 'Try refreshing again.'}
          </p>
        )}
        {stale && (
          <p role="status" className="text-text-error-primary">
            Meta sync is delayed. Check the last sync times below.
          </p>
        )}
        {r ? (
          <>
            <Breakdown key={range} r={r} money={money} />
            <Details r={r} money={money} />
            <Diagnostics r={r} money={money} />
          </>
        ) : (
          !error && <p role="status">Loading costs…</p>
        )}
      </div>
    </div>
  );
}
