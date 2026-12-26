import { sql } from 'drizzle-orm';
import { db } from '../db/client';
import { sendManualMessage } from '../services/messages/send';
import { agentMode } from './policy';

const texts = {
  hinglish: 'Sir, aapko kaisa app ya software chahiye? Apni requirement thoda bata dijiye: business kya hai, aur kya kya chahiye. Samajh kar main aapko sahi option suggest aur guide karunga 🙏',
  english: 'Sir, what kind of app or software do you need? Please tell me a little about your requirement: your business and what you expect. Then I can suggest and guide you properly 🙏',
  bengali: 'স্যার, আপনার কী ধরনের app বা software দরকার? আপনার ব্যবসা আর কী কী চাইছেন একটু বলুন। বুঝে নিয়ে আমি সঠিক option suggest আর guide করব 🙏',
};

// The language of the second welcome message they got.
export const nudgeText = (welcome: string) => texts[/[ঀ-৿]/.test(welcome) ? 'bengali' : /which city are you in/i.test(welcome) ? 'english' : 'hinglish'];

type Quiet = { workspace_id: string; lead_id: string; message_id: string; body: string };

// Two minutes after the two welcome messages with no answer, one short question about their need.
export async function nudgeSilent() {
  if (agentMode() !== 'auto') return;
  const found = await db.execute(sql`
    select x.workspace_id, x.lead_id, x.id as message_id, x.body
    from (
      select distinct on (m.lead_id) m.workspace_id, m.lead_id, m.id, m.body, m.direction, m.sent_at, m.client_idempotency_key as key
      from messages m where m.state <> 'failed' and m.sent_at > now() - interval '30 minutes'
      order by m.lead_id, m.sent_at desc, m.created_at desc
    ) x
    join leads l on l.id = x.lead_id
    where x.direction = 'outbound' and x.key ~ '^agent:[^:]+:2$' and x.sent_at < now() - interval '2 minutes'
      and l.client_id is null and not (l.tags ?| array['opted-out', 'agent-off', 'ai:not_buyer', 'ai:bot', 'no-followup'])
      -- Someone who already told us their need is not asked what they need.
      and not exists (select 1 from messages i where i.lead_id = x.lead_id and i.direction = 'inbound'
        and (i.body ~* 'FM-[0-9A-F]{6}|i want to build' or length(i.body) > 160))
  `);
  for (const row of found.rows as unknown as Quiet[]) {
    await sendManualMessage({ workspaceId: row.workspace_id, leadId: row.lead_id, body: nudgeText(row.body), clientIdempotencyKey: `agent:nudge:${row.message_id}` })
      .catch((error) => console.warn('[agent] nudge not sent', row.lead_id, error instanceof Error ? error.message : error));
  }
}
