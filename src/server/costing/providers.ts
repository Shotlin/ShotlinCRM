import { pool } from '../db/client';
import { saveFact, track } from './meter';

export const day = 86_400_000;
export const dateKey = (time: number) => new Date(time + 19800000).toISOString().slice(0, 10);
export const midnight = (time: number) => Date.parse(dateKey(time) + 'T00:00:00+05:30');
export type MetaPoint = {
  start: number;
  cost: number;
  direction?: string;
  average_duration?: number;
  count?: number;
  pricing_category?: string;
  pricing_type?: string;
  country?: string;
  volume?: number;
};
export type Feed = { points: MetaPoint[]; currency: 'USD' | 'INR' };
const env = process.env;

async function graph(id: string, fields: string) {
  const url = new URL(`https://graph.facebook.com/${env.META_GRAPH_VERSION ?? 'v23.0'}/${id}`);
  url.searchParams.set('fields', fields);
  const res = await fetch(url, {
    headers: { Authorization: 'Bearer ' + env.WHATSAPP_CLOUD_TOKEN },
    signal: AbortSignal.timeout(15000),
    cache: 'no-store',
  });
  if (!res.ok) throw Error('Meta analytics unavailable');
  return res.json();
}

async function meta(workspace: string) {
  const phone = (await graph(env.WHATSAPP_PHONE_NUMBER_ID!, 'display_phone_number')).display_phone_number.replace(
    /\D/g,
    '',
  );
  if (!/^\d{7,16}$/.test(phone)) throw Error('Missing number');
  const now = Date.now();
  const range = `.start(${(midnight(now) - 34 * day) / 1000}).end(${Math.floor(now / 1000)}).granularity(DAILY).phone_numbers(["${phone}"])`;
  await Promise.all(
    ['pricing_analytics', 'call_analytics'].map(async (field) => {
      const calls = field === 'call_analytics';
      const dims = calls ? '["DIRECTION"]' : '["PRICING_CATEGORY","PRICING_TYPE","COUNTRY"]';
      const result = await graph(env.WHATSAPP_WABA_ID!, 'currency,' + field + range + '.dimensions(' + dims + ')');
      if (!['INR', 'USD'].includes(result.currency) || !Array.isArray(result[field]?.data))
        throw Error('Invalid analytics');
      const points = result[field].data
        .flatMap((x: { data_points: MetaPoint[] }) => x.data_points)
        .map((p: MetaPoint) => {
          if (!Number.isFinite(p.start) || !Number.isFinite(p.cost) || !Number.isFinite(calls ? p.count : p.volume))
            throw Error('Missing cost');
          return calls
            ? {
                start: p.start,
                cost: p.cost,
                count: p.count,
                direction: p.direction,
                average_duration: p.average_duration,
              }
            : {
                start: p.start,
                cost: p.cost,
                volume: p.volume,
                pricing_category: p.pricing_category,
                pricing_type: p.pricing_type,
                country: p.country,
              };
        });
      await saveFact(workspace, 'feed', field, { currency: result.currency, points });
    }),
  );
}

async function fx(workspace: string) {
  const last = await pool.query(
    "select 1 from automation_costs where workspace_id=$1 and kind='feed' and event_id='fx' and occurred_at>now()-interval '6 hours'",
    [workspace],
  );
  if (last.rowCount) return;
  const res = await fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR', {
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json();
  if (
    !res.ok ||
    data.base !== 'USD' ||
    !Number.isFinite(data.rates?.INR) ||
    data.rates.INR <= 0 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(data.date)
  )
    throw Error('Invalid FX');
  await saveFact(workspace, 'feed', 'fx', { rate: data.rates.INR, date: data.date });
}

// This deployment has a single account-level Cloud API credential. Never
// replicate it across tenants when additional WhatsApp connections are added.
export async function syncProviders() {
  const { rows } = await pool.query('select workspace_id from whatsapp_connections limit 2');
  if (rows.length !== 1) return;
  const workspace = rows[0].workspace_id;
  await Promise.all([
    fx(workspace).catch(() => track(workspace, 'issue', { code: 'Exchange rate sync failed' })),
    meta(workspace).catch(() => track(workspace, 'issue', { code: 'Meta billing sync failed' })),
  ]);
  return workspace as string;
}
