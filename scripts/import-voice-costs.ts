// Pipe the crm-voice journal (-o cat) through this once. The only imported
// fields are usage counters for calls already owned by a known workspace.
import { createInterface } from 'node:readline';
import { pool } from '../src/server/db/client';
import { VoiceUsage } from '../src/server/voice/usage';

const allowed = new Set([
  ...Object.keys(new VoiceUsage().estimate(0, 'inbound')),
  'voiceToAudioMsMedian',
  'turns',
  'inGapsOver100ms',
]);
const seen = new Map<string, Record<string, string | number | null>>();
for await (const line of createInterface({ input: process.stdin })) {
  const m = /^\[voice\] (?:usage|quality) (\S+) (\{.*\})$/.exec(line);
  if (!m) continue;
  const facts = seen.get(m[1]) ?? {};
  try {
    for (const [key, value] of Object.entries(JSON.parse(m[2]))) {
      if (!allowed.has(key)) continue;
      if (value === null || (typeof value === 'number' && Number.isFinite(value))) facts[key] = value;
      if (
        ['route', 'ttsModel', 'chatModel'].includes(key) &&
        typeof value === 'string' &&
        /^[a-z0-9.:_-]{1,50}$/i.test(value)
      )
        facts[key] = value;
    }
    seen.set(m[1], facts);
  } catch {
    continue;
  }
}
let saved = 0;
for (const [id, facts] of seen) {
  if (!facts.seconds) continue;
  const result = await pool.query(
    `insert into automation_costs(workspace_id,kind,event_id,facts,occurred_at)
    select workspace_id,'voice',id,$2::jsonb,started_at from whatsapp_calls where id=$1
    on conflict do nothing`,
    [id, facts],
  );
  saved += result.rowCount ?? 0;
}
console.log({ saved });
await pool.end();
