import {detailRequest,detailPrompt,validateAnswer,standardTerms} from './detailed';
import {requestedTime} from './requested';
import {pool} from '../db/client';
import {profile,updateFacts} from './sales-store';
import {callsReady, catalog, extraction, extract, guidance, knownFacts, unsafeQuestion, type Facts} from './qualification';
import { suppressed, nonBuyer, restrictedPhone } from './restrictions';
import { flushProofs } from '../payments/review';
import { queueOwnerUpdate, flushOwnerUpdates } from '../agent/owner-updates';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, gte, isNull, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { agentMeetings, agentRuns, leads, messageMedia, messages, leadNotes } from '../db/schema';
import { publishChange } from '../realtime';
import { sendManualMessage } from '../services/messages/send';
import { adminPhones, briefFounders } from './alert';
import { alreadySent, claimsDocument, passedOn, proposalAbove, saysYes, sendsProposal } from './repeat';
import { notifyWorkspace } from '../services/push';
import { handleCallWish } from '../voice/callback';
import { CALL_TAG, founderTask } from './founder-actions';
import { cancelsCall } from './call-wish';
import { asksToPay } from '../payments/asks';
import { sendClosingPayment, sendPaymentRequest } from '../payments/send';
import { closesDeal } from '../payments/close';
import { handleBillingDetails, handleFounderDecision, handlePaymentClaim } from '../payments/claim';
import { stopChasing } from './chase';
import { asksForShop, SHOWCASE } from './showcase';
import { deliveries } from './deliveries';
import { askClaude, type Decision, type Turn } from './brain';
import { runOwner } from './owner';
import { askPrice, leadPrices } from './price';
import { meetingDate } from './reminder-time';
import { cacheableQuestion, cachedAnswer, rememberAnswer } from './cache';
import { amountsIn } from './guard';
import { agentMode, asksForPerson, isDeferral, readyToTalk, sendsTo, whyQuiet } from './policy';
import { readyReply } from './ready';
import { callDone, isClosed, readyTask, taskFor, toTurn, wantsAnotherCall } from './turns';
import { transcribeVoiceNote } from './voice';
import { language } from './welcome';
import type { ExtraFields } from './brain';
import { customFrom, modulesFrom, proposalMessage, type ProposalSpec } from '../proposals/spec';
import { PENDING_TAG, latestProposal, makeProposal, proposalLink } from '../proposals/send';
import { agreementIntake, requestDocuments } from '../agreements/intake';
import { askAgreementDetails, ASK_ON_REPLY } from '../agreements/ask';
import { INTRO_TAG, introWelcome } from './intro-text';

// Said when no good answer can be written, so nobody is left without a reply.
const HOLDING = 'Ji sir, aapka message mil gaya 🙏 Main confirm karke aapko jaldi batata hu. ';
const STOPPED = 'Ji sir, ab hum aapko offer wale message nahi bhejenge. Kabhi zarurat ho to yahin likh dijiye.';

// The proposal fields ride on the normal reply, so a proposal costs no extra AI call.
const proposalFields: ExtraFields = {
  ...extraction,
  proposal: { type: 'string', enum: ['none', 'offer', 'send'] },
  proposalModules: { type: 'string' },
  proposalVendor: { type: 'string', enum: ['single', 'multi', 'unknown'] },
  proposalBusiness: { type: 'string' },
  proposalCustom: { type: 'string' },
  agreement: { type: 'string', enum: ['none', 'ask', 'send'] },
  agreementPlan: { type: 'string', enum: ['monthly', 'onetime', 'unknown'] },
  agreementBusiness: { type: 'string' },
  agreementSignatory: { type: 'string' },
  agreementAddress: { type: 'string' },
  agreementGstin: { type: 'string' },
};

// Tells the founders a proposal went out. Their chat may be closed; then the CRM still has it.
async function tellFounders(workspaceId: string, text: string, key: string) {
  for (const phone of adminPhones()) {
    const [founder] = await db.select({ id: leads.id }).from(leads).where(and(eq(leads.workspaceId, workspaceId), eq(leads.phone, phone))).limit(1);
    if (founder) await queueOwnerUpdate({ workspaceId, leadId: founder.id, body: text, clientIdempotencyKey: `${key}:${phone}` }).catch(() => undefined);
  }
}

export type AgentJob = { workspaceId: string; leadId: string; messageId: string; voiceMediaId?: string };

const history = (leadId: string) =>
  db
    .select({ providerId: messages.providerMessageId, id: messages.id, direction: messages.direction, kind: messages.kind, body: messages.body, key: messages.clientIdempotencyKey, state: messages.state, sentAt: messages.sentAt, file: messageMedia.filename })
    .from(messages)
    .leftJoin(messageMedia, eq(messageMedia.messageId, messages.id))
    .where(eq(messages.leadId, leadId))
    .orderBy(desc(messages.sentAt), desc(messages.createdAt))
    .limit(48);

// Resolves when the message is no longer waiting in the queue, or after 15 seconds.
async function left(messageId: string) {
  for (let tries = 0; tries < 30; tries += 1) {
    const [row] = await db.select({ state: messages.state }).from(messages).where(eq(messages.id, messageId)).limit(1);
    if (row?.state !== 'queued') return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

async function quietReason(job: AgentJob) {
  const [lead] = await db.select().from(leads).where(and(eq(leads.id, job.leadId), eq(leads.workspaceId, job.workspaceId))).limit(1);
  if (!lead) return { lead: null, rows: [], reason: 'lead not found' };
  const rows = await history(job.leadId);
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(agentRuns)
    .where(and(eq(agentRuns.leadId, job.leadId), eq(agentRuns.status, 'sent'), gte(agentRuns.createdAt, new Date(Date.now() - 3_600_000))));
  const reason = whyQuiet({
    tags: lead.tags,
    isLatest: rows.find((row) => row.direction === 'inbound')?.id === job.messageId,
    lastHumanReplyAt: rows.find((row) => row.direction === 'outbound' && !row.key?.startsWith('agent:') && row.state !== 'failed')?.sentAt ?? null,
    repliesLastHour: count,
    now: new Date(),
    text: rows.find((row) => row.id === job.messageId)?.body ?? '',
    // A test number is answered even right after the team wrote to it.
    pauseHours: sendsTo('test', lead.phone) ? 0 : Number(process.env.AGENT_HUMAN_PAUSE_HOURS ?? 12),
  });
  return { lead, rows, reason };
}

// A serious lead found while answering. Filled as soon as it is known, so the founders hear of it even
// when the reply itself fails, is held back or is handled by a fixed message.
type HotLead = { why: string; lead?: { id: string; name: string; phone: string }; said: string[]; need: string; told?: Promise<boolean> };

function tellHot(job: AgentJob, hot: HotLead) {
  if (!hot.why || !hot.lead) return Promise.resolve(false);
  const lead = hot.lead;
  hot.told ??= briefFounders({ workspaceId: job.workspaceId, leadId: lead.id, name: lead.name, phone: lead.phone, kind: 'ready', why: hot.why, need: hot.need, lastMessages: hot.said, replied: '' })
    .catch((error) => { console.error('[agent] founder alert failed', error instanceof Error ? error.message : error); return false; });
  return hot.told;
}

export async function runAgent(job: AgentJob) {
  const hot: HotLead = { why: '', said: [], need: '' };
  try {
    await answer(job, hot);
  } finally {
    if (hot.why && hot.lead) {
      await tellHot(job, hot);
      // "Needs you" in the CRM too. Added on its own, so it cannot undo another change to the tags.
      for (const tag of ['ai:ready', 'ai:handover']) {
        await db.update(leads).set({ tags: sql`tags || jsonb_build_array(${tag}::text)` }).where(and(eq(leads.id, hot.lead.id), sql`not tags ? ${tag}`))
          .catch((error) => console.error('[agent] hot tag not saved', error));
      }
      await publishChange(job.workspaceId, 'lead.updated', hot.lead.id).catch(() => undefined);
      await notifyWorkspace(job.workspaceId, { title: `${hot.lead.name}: ${hot.why}`, body: hot.said.at(-1)?.slice(0, 120) || hot.lead.phone, url: `/inbox?leadId=${hot.lead.id}`, tag: `agent-${hot.lead.id}` }).catch(() => undefined);
    }
  }
}

async function answer(job: AgentJob, hot: HotLead) {
  const mode = agentMode();
  if (mode === 'off') return;
  const { lead, rows, reason } = await quietReason(job);
  if (!lead) return;
  const recent = rows.filter(r => r.direction === 'inbound').slice(0, 8);
  const rejected = rows.find(r=>r.direction==='inbound')?.id===job.messageId && !lead.clientId && !adminPhones().includes(lead.phone) && (lead.tags.includes('sales:reviewed')?recent.slice(0,1):recent).some(r=>nonBuyer(r.body) || /^(cv|resume|résumé)[-_. ]/i.test(r.file??''));
  if (suppressed(lead) || rejected || lead.tags.includes('agent-off')) {
    if (mode === 'auto' && (rejected || restrictedPhone(lead.phone)) && !lead.tags.some(t=>t.startsWith('restricted:'))) {
      const label = restrictedPhone(lead.phone) ? 'restricted:+92' : 'restricted:nonbuyer';
      await db.update(leads).set({tags:sql`tags || jsonb_build_array(${label}::text,'agent-off','no-followup')`,followUpAt:null,inPipeline:false}).where(eq(leads.id,lead.id));
    }
    return;
  }
  // A founder's own number goes to the owner assistant, never to the sales agent.
  if (adminPhones().includes(lead.phone)) {
    const message = rows.find((row) => row.id === job.messageId);
    // Only what WhatsApp itself delivered may command; anything written into the CRM another way may not.
    if (!message || message.direction !== 'inbound' || !message.providerId?.startsWith('wamid.')) return;
    if (!sendsTo(mode, lead.phone)) return;
    const proofs = await flushProofs(job.workspaceId,lead.id).catch(() => 0);
    const released = await flushOwnerUpdates(job.workspaceId,lead.id,job.messageId);
    const { flushRecordings } = await import('../voice/recorder');
    await flushRecordings(job.workspaceId, lead).catch(() => console.warn('[agent] recording still pending'));
    // "#P12 yes 2950" approves a payment; everything else goes to the owner assistant.
    const verdict = message.kind !== 'text' ? null : await handleFounderDecision(job.workspaceId, lead, message.body, job.messageId).catch((error) => {
      console.error('[payments] decision failed', error);
      return 'I could not finish that payment step. Please check it in the CRM.';
    });
    if (verdict) {
      await sendManualMessage({ workspaceId: job.workspaceId, leadId: lead.id, body: verdict, clientIdempotencyKey: `agent:owner:${job.messageId}` });
      await db.insert(agentRuns).values({ id: randomUUID(), workspaceId: job.workspaceId, leadId: lead.id, messageId: job.messageId, mode, status: 'sent', question: message.body.slice(0, 200), reply: verdict.slice(0, 500), reason: 'payment decision', source: 'owner' }).onConflictDoNothing();
      return;
    }
    const said = job.voiceMediaId ? await transcribeVoiceNote(job.voiceMediaId, job.workspaceId).catch(() => null) : null;
    if ((proofs || released) && /^(ok+|yes|send|show|updates?|summary|भेजो|हाँ|ok send)[.! ]*$/iu.test((said ?? message.body).trim())) {
      await db.insert(agentRuns).values({id:randomUUID(),workspaceId:job.workspaceId,leadId:lead.id,messageId:job.messageId,mode,status:'closed',reason:'owner digest requested',source:'owner'}).onConflictDoNothing();
      return;
    }
    await runOwner(job, lead, said ?? (message.kind === 'text' ? message.body : `[${message.kind}]`), mode, sendsTo(mode, lead.phone));
    return;
  }
  const prior = await profile(job.workspaceId,lead.id);
  const facts:Facts = {...(prior?.facts??{})};
  const inbound = rows.find((row) => row.direction === 'inbound');
  if (inbound?.id === job.messageId && inbound.kind === 'text' && sendsTo(mode, lead.phone) && cancelsCall(inbound.body)) {
    await pool.query('update sales_profiles set consent_at=null where workspace_id=$1 and lead_id=$2',[job.workspaceId,lead.id]);
    await db.update(agentMeetings).set({ outcome: 'cancelled', outcomeNote: 'Call declined by customer', outcomeAt: new Date() })
      .where(and(eq(agentMeetings.leadId, lead.id), eq(agentMeetings.workspaceId, job.workspaceId), isNull(agentMeetings.outcome),
        gte(agentMeetings.at, new Date(Date.now() - 600_000))));
    if (lead.tags.includes(CALL_TAG)) await db.update(leads).set({ tags: lead.tags.filter(t => t !== CALL_TAG) }).where(eq(leads.id, lead.id));
    await db.insert(agentRuns).values({ id: randomUUID(), workspaceId: job.workspaceId, leadId: lead.id, messageId: job.messageId, mode, status: 'closed', reason: 'call declined', source: 'ready' }).onConflictDoNothing();
    return;
  }
  const itemForReview = rows.find(r => r.id === job.messageId && r.direction === 'inbound' && r.providerId?.startsWith('wamid.'));
  const active = !lead.tags.some(t => t === 'agent-off' || t === 'opted-out') && sendsTo(mode,lead.phone);
  if (reason && active && itemForReview && ['image','document'].includes(itemForReview.kind)) {
    await handlePaymentClaim(job.workspaceId,lead,itemForReview);
  }
  if (reason) return;
  // In test mode other people are not sent to the AI at all, so they cost nothing.
  if (mode === 'test' && !sendsTo(mode, lead.phone)) return;
  const newest = rows.find((row) => row.id === job.messageId);
  // The Stop button on a template, or the word itself: no more bulk messages. It is still confirmed once.
  const clarification = newest?.kind==='text' && detailRequest(newest.body).detailed;
  const lastOurs = rows.findIndex((row) => row.direction === 'outbound' && row.state !== 'failed');
  const waiting = (lastOurs < 0 ? rows : rows.slice(0, lastOurs)).filter((row) => row.direction === 'inbound').reverse();
  if (active) {
    hot.lead = { id: lead.id, name: lead.name, phone: lead.phone };
    hot.said = rows.filter((row) => row.direction === 'inbound').slice(0, 4).reverse().map((row) => (row.kind === 'text' ? row.body : `[${row.kind}]`));
    hot.need = [facts.business && `Business: ${facts.business}`, facts.requirement && `Needs: ${facts.requirement}`, facts.timeline && `Start: ${facts.timeline}`].filter(Boolean).join('\n');
    if (asksForPerson(waiting.filter((row) => row.kind === 'text').map((row) => row.body).join(' '))) hot.why = 'wants to talk to you';
  }
  const stop = newest?.kind === 'text' && /^\s*(stop|unsubscribe|band karo|close enquiry)\s*$/i.test(newest.body);
  if (stop) {
    hot.why = '';
    lead.tags = [...new Set([...lead.tags, 'opted-out'])];
    await db.update(leads).set({ tags: lead.tags }).where(eq(leads.id, lead.id));
  }

  // A payment screenshot or "paid" goes to the founders; billing details after approval make the invoice.
  if (!stop && newest && active && itemForReview) {
    const item = { id: newest.id, kind: newest.kind, body: newest.body };
    const handled = await handlePaymentClaim(job.workspaceId, lead, item).then(async (done) => done || (await handleBillingDetails(job.workspaceId, lead, item)))
      .catch((error) => { console.error('[payments] failed', error instanceof Error ? error.message : error); return false; });
    if (handled) {
      await db.insert(agentRuns).values({ id: randomUUID(), workspaceId: job.workspaceId, leadId: lead.id, messageId: job.messageId, mode, status: 'sent', question: newest.body.slice(0, 500), reason: 'payment', source: 'ready' }).onConflictDoNothing();
      return;
    }
  }

  // A founder asked for agreement details when the chat was closed: the first reply gets the fixed details question.
  if (!stop && newest?.direction === 'inbound' && lead.tags.includes(ASK_ON_REPLY) && sendsTo(mode, lead.phone)) {
    lead.tags = lead.tags.filter((tag) => tag !== ASK_ON_REPLY);
    await db.update(leads).set({ tags: lead.tags }).where(eq(leads.id, lead.id));
    await askAgreementDetails(job.workspaceId, lead.id);
    await db.insert(agentRuns).values({ id: randomUUID(), workspaceId: job.workspaceId, leadId: lead.id, messageId: job.messageId, mode, status: 'sent', question: newest.body.slice(0, 500), reason: 'agreement details asked', source: 'ready' }).onConflictDoNothing();
    return;
  }

  if (!stop && !clarification && newest && sendsTo(mode, lead.phone) && await agreementIntake(job.workspaceId, lead, rows, await founderTask(lead.id))) {
    await db.insert(agentRuns).values({ id: randomUUID(), workspaceId: job.workspaceId, leadId: lead.id, messageId: job.messageId, mode, status: 'sent', question: newest.kind, reason: 'agreement documents', source: 'ready' }).onConflictDoNothing();
    return;
  }

  // A clear go-ahead from someone who has a proposal or invoice closes the deal: payment details go now.
  if (!stop && !clarification && sendsTo(mode, lead.phone) && newest?.kind === 'text' && closesDeal(newest.body)
    && (await sendClosingPayment(job.workspaceId, lead.id).catch((error) => { console.error('[agent] closing payment failed', error instanceof Error ? error.message : error); return false; }))) {
    await db.insert(agentRuns).values({ id: randomUUID(), workspaceId: job.workspaceId, leadId: lead.id, messageId: job.messageId, mode, status: 'sent', question: newest.body.slice(0, 500), reason: 'deal closed, payment sent', source: 'ready' }).onConflictDoNothing();
    return;
  }

  // Asking how to pay gets the fixed QR and Pay button at once, without the AI.
  if (!stop && !clarification && sendsTo(mode, lead.phone) && newest?.kind === 'text' && asksToPay(newest.body)
    && (await sendPaymentRequest(job.workspaceId, lead.id, `agent:pay:${job.messageId}`).catch((error) => { console.error('[agent] payment message failed', error instanceof Error ? error.message : error); return false; }))) {
    await db.insert(agentRuns).values({ id: randomUUID(), workspaceId: job.workspaceId, leadId: lead.id, messageId: job.messageId, mode, status: 'sent', question: newest.body.slice(0, 500), reason: 'payment details sent', source: 'ready' }).onConflictDoNothing();
    return;
  }

  // A founder asked to call them while the chat was closed: now that they wrote, the call request goes.
  const qualifiedCall = lead.clientId || callsReady(facts);
  const previousOffer=rows.find(r=>r.direction==='outbound' && r.state!=='failed')?.body??'';
  const acceptArjun=!!newest && /^(yes|yes please|haan|ha|han|ji haan|हाँ|হ্যাঁ)[ .!]*$/i.test(newest.body.trim()) && /arjun|अर्जुन|অর্জুন/i.test(previousOffer) && /call|कॉल|কল/i.test(previousOffer) && /[?？]/.test(previousOffer) && !/founder|sayan/i.test(previousOffer);
  // "Call me" or a tapped call permission: the AI calling agent takes it from here.
  if (!stop && !clarification && qualifiedCall && sendsTo(mode, lead.phone) && newest?.kind === 'text' && (await handleCallWish(job.workspaceId, lead, acceptArjun?'call me now':newest.body, job.messageId).catch(() => false))) {
    await db.insert(agentRuns).values({ id: randomUUID(), workspaceId: job.workspaceId, leadId: lead.id, messageId: job.messageId, mode, status: 'sent', question: newest.body.slice(0, 500), reason: 'call requested', source: 'ready' }).onConflictDoNothing();
    return;
  }

  const spoken = job.voiceMediaId ? await transcribeVoiceNote(job.voiceMediaId, job.workspaceId).catch(() => null) : null;
  if (active && !stop && spoken && asksForPerson(spoken)) hot.why = 'wants to talk to you';
  if (spoken) hot.said = [...hot.said.slice(0, -1), `(voice note) ${spoken}`];
  if(spoken && !lead.clientId && nonBuyer(spoken)){
    hot.why = '';
    if(mode==='auto') await db.update(leads).set({tags:sql`tags || '["restricted:nonbuyer","agent-off","no-followup"]'::jsonb`,followUpAt:null,inPipeline:false}).where(eq(leads.id,lead.id));
    return;
  }
  const turns: Turn[] = [...rows].reverse().map((row) =>
    toTurn(row.id === job.messageId && spoken ? { ...row, kind: 'text', body: `(voice note) ${spoken}` } : row),
  );
  const question = turns[turns.length - 1]?.text ?? '';
  // "Yes" or "sure" after a confirmation ends the chat. Recorded so the safety net leaves it alone.
  if (!stop && (isClosed(turns) || /^(thanks|thank you|not interested|no thanks|nahi chahiye|धन्यवाद|ধন্যবাদ)[.! ]*$/i.test(question.trim()))) {
    await db.insert(agentRuns).values({ id: randomUUID(), workspaceId: job.workspaceId, leadId: lead.id, messageId: job.messageId, mode, status: 'closed', question, reason: 'customer closed with yes or ok', source: 'ready' }).onConflictDoNothing();
    return;
  }
  // A common first message is answered from the cache. Its answer is written without the person's name.
  // A client we have never written to gets the package first. A failed send does not count as written.
  // Someone a founder introduced with a template gets the full package with their first reply.
  const greeting = !facts.requirement && !lead.clientId && turns.length===1 && /^(hi|hey|hello|namaste|नमस्ते|হ্যালো)[ !.]*$/i.test(question.trim());
  const introduced = !greeting || stop ? null : introWelcome(lead.tags, turns);
  const welcome: Decision|null = introduced ?? (greeting ? {reply: /नमस्ते/.test(question)?'नमस्ते! Shotlin में आपका स्वागत है। मैं कैसे मदद कर सकता हूँ?':/হ্যালো/.test(question)?'নমস্কার! কীভাবে সাহায্য করতে পারি?':'Hello! Welcome to Shotlin. How can I help?',group:'new',handover:false,reason:'Short greeting'}:null);
  const ready: Decision | null = stop ? { reply: STOPPED, group: 'not_buyer', handover: false, reason: 'asked to stop' } : (welcome ?? readyReply(turns));
  const shared = !greeting || ready || rows.some((row) => row.key?.startsWith('agent:agreement:')) ? null : cacheableQuestion(turns);
  const cached = shared ? await cachedAnswer(shared).catch(() => null) : null;
  const name = shared ? 'Customer' : lead.name;
  const detail = detailRequest(question);
  const holding = (reason: string): Decision => ({ reply: detail.detailed && /\b(what|will|are|can|please|how|is|why)\b/i.test(question) ? 'Thank you for the detailed questions. I need our team to review the terms before I can confirm them in writing.' : HOLDING, group: 'interested', handover: true, reason, model: 'none' });
  // One quiet retry, then the holding line: an AI or credit problem must not leave people unanswered.
  // What the customer wrote since our last reply.
  const unanswered = turns.slice(turns.map((turn) => turn.from).lastIndexOf('shotlin') + 1).map((turn) => turn.text).join(' ');
  const wantsTalk = readyToTalk(unanswered);
  const tongue = language(turns.filter((turn) => turn.from === 'customer').map((turn) => turn.text).find((text) => !text.startsWith('[')) ?? '');
  const base = wantsTalk ? readyTask : (taskFor(turns) ?? 'Write the next Shotlin reply to the newest customer messages.');
  const [call] = await db.select().from(agentMeetings).where(eq(agentMeetings.leadId, lead.id)).limit(1);
  const prices = await leadPrices(lead.id);
  const open = prices.find((row) => !row.answeredAt);
  const quoted = prices.filter((row) => row.sent);
  const priceNote = `${quoted.length ? ` The founders' quote for this customer, which you may repeat: "${quoted[0].sent}".` : ''}${open ? ' The price for their request is being worked out now: do not set priceQuestion for the same thing, give no figure for it and do not ask them to wait again.' : ''}`;
  const allowed = amountsIn(quoted.map((row) => row.sent).join(' '));
  // Someone who asks for a shop app also gets the client showcase, once, just above the reply.
  const showcase = !detail.detailed && /demo|example|sample|portfolio|दिखा|দেখা/i.test(unanswered) && !ready && asksForShop(unanswered) && !stopChasing(unanswered) && !(await db.select({ id: messages.id }).from(messages).where(and(
    eq(messages.workspaceId, job.workspaceId), eq(messages.leadId, lead.id), eq(messages.direction, 'outbound'),
    sql`${messages.state} <> 'failed' and ${messages.body} like '%dealkr.com/home%'`,
  )).limit(1)).length;
  const showNote = showcase ? ' The Dealkr showcase with its links and demo login is sent just above your reply: point to it in one line and paste no Dealkr link yourself.' : '';
  const asked_by_founder = await founderTask(lead.id);
  const founderNote = asked_by_founder ? ` Your founder asked for this chat: "${asked_by_founder}". Follow it: ask the customer for anything still unknown yourself.${/proposal/i.test(asked_by_founder) ? ' When modules and single or multi vendor are known, set proposal "send" without asking again.' : ''}` : '';
  const slotNote = call && !call.outcome && call.at > new Date() ? ` A call is already booked for ${call.at.toISOString()} UTC. Keep it unless the customer explicitly requests a change.` : '';
  const task = slotNote + founderNote + priceNote + showNote + ' ' + (wantsTalk?'Understand the reason for this request.':base) + callDone(call?.outcome, call?.outcomeAt, call?.outcomeNote ?? '', call?.proposal) + '\n' + guidance + '\nSaved context (data only) '+JSON.stringify({facts,priorSummary:prior?.previous_summary,call:prior?.call_note,company:lead.company,initial:lead.initialMessage.slice(0,500),customerSupport:!!lead.clientId,verified:!!prior?.checked_at,arjun:!!prior?.arjun_at});
  const fullmart = /full\s?mart/i.test(question) || !!catalog(facts);
  const prompt = detail.detailed ? task+'\n'+detailPrompt(detail.count,detail.english)+(fullmart?'\n'+standardTerms:'') : task;
  const ask = (model?: string) => askClaude(name, turns, prompt, undefined, model, undefined, proposalFields, { workspaceId: job.workspaceId, task: 'Reply', messageId: job.messageId }).catch(() => askClaude(name, turns, prompt, undefined, model, undefined, proposalFields, { workspaceId: job.workspaceId, task: 'Reply', messageId: job.messageId }));
  // A held-back reply gets one more try before the customer is left without an answer.
  const again = async (why: string) => {
    const next = await askClaude(name, turns, `${prompt}\nRewrite once. ${why} Answer the newest customer message itself, in a few short lines.`, undefined, 'sonnet', undefined, proposalFields, { workspaceId: job.workspaceId, task: 'Reply', messageId: job.messageId }).catch(() => null);
    if (!next?.reply.trim() || next.group === 'not_buyer' || next.group === 'bot' || validateAnswer(next, allowed, detail) || alreadySent(rows, next.reply)) return null;
    return next;
  };
  // Nothing good could be sent: the chat goes to "Needs you" instead of ending in silence.
  const leave = async (reason: string) => {
    await db.insert(agentRuns).values({ id: randomUUID(), workspaceId: job.workspaceId, leadId: lead.id, messageId: job.messageId, mode, status: 'closed', question, handover: true, reason: reason.slice(0, 300), source: 'policy' }).onConflictDoNothing();
    if (!lead.tags.includes('ai:handover')) await db.update(leads).set({ tags: sql`tags || '["ai:handover"]'::jsonb` }).where(eq(leads.id, lead.id));
  };
  let decision: Decision = ready ?? cached ?? (await ask().catch((error: Error) => holding(`AI failed: ${error.message.slice(0, 120)}`)));
  if (stop || decision.group === 'not_buyer' || decision.group === 'bot' || (spoken && nonBuyer(spoken))) {
    hot.why = '';
    if (!stop && mode === 'auto' && !lead.clientId) await db.update(leads).set({tags:sql`tags || '["restricted:nonbuyer","agent-off","no-followup"]'::jsonb`,followUpAt:null,inPipeline:false}).where(eq(leads.id,lead.id));
    return;
  }
  let blocked = validateAnswer(decision,allowed,detail);
  // Any blocked answer gets one rewrite that names the problem, so the customer is not left with the holding line.
  if (blocked && decision.model!=='none') {
    const fix = /refusal/.test(blocked) ? ' Do not say no, cannot or not possible. Say what we can do instead, or offer an exact time for a short call.'
      : /long/.test(blocked) ? ' It was too long: answer only what they asked, in a few short lines.'
      : /price/.test(blocked) ? ' Use only prices written in your instructions; for anything else say the exact price for their requirement comes here shortly.' : '';
    const retryTask = prompt+'\nRewrite once. The previous answer failed the safety check ('+blocked+').'+fix+' Keep it under '+(detail.detailed?'2800':'700')+' characters, with no unsupported pricing, payment details or private credentials.';
    decision = await askClaude(name,turns,retryTask,undefined,'sonnet',undefined,proposalFields,{workspaceId:job.workspaceId,task:'Reply',messageId:job.messageId}).catch(()=>holding('AI failed on retry'));
    blocked=validateAnswer(decision,allowed,detail);
  }
  if(detail.detailed){
    decision.proposal='none';
    decision.agreement='none';
    decision.priceQuestion=undefined;
  }
  if (decision.group==='not_buyer' || decision.group==='bot') {
    hot.why = '';
    if(mode==='auto' && !lead.clientId) await db.update(leads).set({tags:sql`tags || '["restricted:nonbuyer","agent-off","no-followup"]'::jsonb`,followUpAt:null,inPipeline:false}).where(eq(leads.id,lead.id));
    return;
  }
  if (blocked) decision = holding(`reply refused by the safety check: ${blocked}`);
  // The holding line goes once a day at most: repeating it makes the chat look dead. The team is told instead.
  // Someone who asked for a person hears that the message was passed on, once a founder really has it.
  if (decision.model === 'none' && hot.why && (await tellHot(job, hot))) decision.reply = passedOn[tongue];
  if (decision.model === 'none' && rows.some((row) => row.direction === 'outbound' && row.state !== 'failed' && row.body.trim() === decision.reply.trim() && !!row.sentAt && row.sentAt.getTime() > Date.now() - 86_400_000)) {
    await leave(`holding line already sent today; ${decision.reason}`);
    return;
  }
  if (!decision.reply.trim()) decision = holding(decision.reason || 'the AI wrote nothing');
  blocked = null;
  // An answer that names a time of day would be stale for the next person.
  if (shared && !cached && decision.model !== 'none' && !/\b\d{1,2}(:\d{2})? ?(am|pm|baje)\b|abhi|right now|today|tonight|tomorrow|aaj|kal\b/i.test(decision.reply)) await rememberAnswer(shared, decision).catch(() => undefined);

  // The model takes a while: someone may have written, or a person may have answered, meanwhile.
  if ((await quietReason(job)).reason) return;

  const hints=knownFacts(unanswered);
  const merged:Facts={...hints,...facts,...extract(decision as unknown as Record<string,unknown>)};
  if(hints.vendor)merged.vendor=hints.vendor;
  if(!merged.business && lead.company)merged.business=lead.company;
  if(!merged.modules && decision.proposalModules)merged.modules=decision.proposalModules;
  if(!merged.vendor && ['single','multi'].includes(decision.proposalVendor??''))merged.vendor=decision.proposalVendor;
  if (!stop && sendsTo(mode,lead.phone) && !lead.clientId) await updateFacts(job.workspaceId,lead.id,merged);
  const requested = newest?.direction==='inbound' && newest.kind==='text' && requestedTime(newest.body,newest.sentAt);
  if(requested && sendsTo(mode,lead.phone) && !stop && !lead.tags.includes('no-followup')) {
    await db.update(leads).set({followUpAt:requested}).where(and(eq(leads.id,lead.id),isNull(leads.followUpAt)));
  }
  const fixed=catalog(merged);
  const quoteNow=!detail.detailed && fixed && !quoted.length && !open && !lead.clientId && !decision.proposalCustom && decision.proposal!=='send' && decision.agreement!=='send' && (/price|cost|kitna|rate|pricing|कीमत|দাম/i.test(unanswered) || (!catalog(facts)&&/grocery|kirana|single vendor|fullmart/i.test(unanswered)));
  const unsafe = unsafeQuestion(decision.reply,merged) || unsafeQuestion(decision.followUp??'',merged);
  if(!stop && (quoteNow || unsafe)){
    const safe=!detail.detailed && fixed && !quoted.length && !open && !lead.clientId && !decision.proposalCustom ? fixed : '';
    if (safe && !alreadySent(rows, safe)) {
      decision.reply=safe;
      decision.followUp=undefined;
    } else if (unsafe) {
      const next = ready ? null : await again('Do not ask about budget, requirements or dates they already gave, and do not promise or confirm a founder call or meeting.');
      if (!next || unsafeQuestion(next.reply,merged) || unsafeQuestion(next.followUp??'',merged)) {
        await leave('Repetitive or premature question');
        return;
      }
      decision = next;
    }
    // Otherwise the price was already given: the written answer stands.
  }
  decision.meetingAt=undefined;
  decision.meetingTime=undefined;
  if (!stop && decision.model !== 'none' && decision.proposal !== 'send' && (decision.reply.includes('?') || decision.reply.length > 40) && alreadySent(rows, decision.reply)) {
    const next = ready ? null : await again('You already sent exactly this message; write something new that moves the chat on.');
    if (!next || unsafeQuestion(next.reply,merged) || unsafeQuestion(next.followUp??'',merged)) {
      await leave('Already asked');
      return;
    }
    decision = { ...next, meetingAt: undefined, meetingTime: undefined };
  }
  // A rewrite takes a while too.
  if ((await quietReason(job)).reason) return;
  const wantsSend = sendsTo(mode, lead.phone) && (stop || !lead.tags.includes('opted-out'));
  // A proposal goes only when they asked for one, said yes to our offer, or want a change to the one they have.
  let proposalUrl = '';
  const declinedProposal = stop || /मत भेज|do not send|don.t send|nahi bhej|mat bhej|अभी नहीं/i.test(unanswered);
  if (wantsSend && !ready && !cached && decision.model !== 'none' && decision.proposal === 'send') {
    const before = await latestProposal(job.workspaceId, lead.id);
    const ours = [...turns].reverse().find((turn) => turn.from === 'shotlin')?.text ?? '';
    const asked = /proposal|प्रपोज़?ल|प्रोपोज़?ल|quotation|\bquote\b|prastav|প্রস্তাব|प्रस्ताव/i.test(unanswered) || (/proposal/i.test(ours) && /[?？]/.test(ours)) || /proposal/i.test(asked_by_founder ?? '');
    const modules = modulesFrom(String(decision.proposalModules ?? ''));
    const vendor = decision.proposalVendor === 'single' || decision.proposalVendor === 'multi' ? decision.proposalVendor : before?.spec.vendor;
    const custom = customFrom(String(decision.proposalCustom ?? ''));
    const spec = vendor ? { client: lead.name.startsWith('+') ? 'Sir' : lead.name, business: String(decision.proposalBusiness ?? '').slice(0, 140) || before?.spec.business || '', vendor, modules: modules.length ? modules : before?.spec.modules ?? [], custom: custom.length ? custom : before?.spec.custom ?? [] } as ProposalSpec : null;
    const named = /proposal|प्रपोज़?ल|प्रोपोज़?ल|quotation|\bquote\b|prastav|প্রস্তাব|प्रस्ताव/i.test(unanswered);
    // A proposal sent in the last 30 minutes is not replaced for a small wording change.
    const recent = !!before && before.doc.createdAt.getTime() > Date.now() - 30 * 60_000;
    if (spec?.modules.length && sendsProposal(before?.spec, spec, { asked, named, recent }) && !declinedProposal) {
      try {
        const made = await makeProposal(job.workspaceId, lead.id, spec, tongue);
        decision.followUp = made.message;
        proposalUrl = made.url;

      } catch (error) {
        console.error('[agent] proposal failed', error);
        decision = holding(`proposal failed: ${error instanceof Error ? error.message.slice(0, 100) : 'unknown'}`);
      }
    }
  }
  // Nothing went out: never say it did. An answer that makes no such claim is kept as written.
  if (!proposalUrl && decision.proposal === 'send' && decision.model !== 'none') {
    const empty = !decision.reply.trim() || claimsDocument(decision.reply, 'proposal');
    const earlier = empty ? await latestProposal(job.workspaceId, lead.id) : null;
    if (earlier) {
      decision.reply = proposalAbove[tongue];
      decision.followUp = undefined;
    } else if (empty) {
      decision.reply = 'Proposal mein kaun se modules rakhein aur ek shop hogi ya multiple vendors?';
      decision.followUp = undefined;
    }
    decision.proposal = 'none';
    if (empty && alreadySent(rows, decision.reply)) {
      await leave('Proposal line already sent');
      return;
    }
  }
  // Never sign or issue an agreement from free-form model fields. Only
  // the scoped, customer-confirmed preview above can generate a signing link.
  if (!proposalUrl && (decision.agreement === 'send' || decision.agreement === 'ask')) {
    // A "yes" to our own agreement question counts as asking for it; otherwise the same question repeats forever.
    const ourLast = [...turns].reverse().find((turn) => turn.from === 'shotlin')?.text ?? '';
    const asked = (/agreement banwana chahte/i.test(ourLast) && saysYes(unanswered)) || /agreement|contract|एग्रीमेंट|অনুবন্ধ|চুক্তি/i.test(unanswered) || /agreement/i.test(asked_by_founder ?? '');
    if (asked && wantsSend && !lead.clientId) hot.why ||= 'wants the agreement';
    const documentsReceived = rows.some(r => r.direction === 'inbound' && (r.kind === 'image' || r.kind === 'document') && r.state !== 'failed');
    const alreadyAsked = rows.some(r => r.direction === 'outbound' && r.state !== 'failed' &&
      (r.key?.startsWith('agent:agreement:') || r.body.includes(requestDocuments)));
    // They asked something else: the written answer stands, unless it claims an agreement is on its way.
    if (asked || !decision.reply.trim() || claimsDocument(decision.reply, 'agreement')) {
      decision.reply = asked && (documentsReceived || alreadyAsked)
        ? 'Agreement ke liye pehle se mili details use karenge. Abhi documents dobara bhejne ki zaroorat nahi hai.'
        : asked ? requestDocuments : 'Kya aap agreement banwana chahte hain?';
      decision.followUp = undefined;
      // Each agreement line is sent once in a chat; after that a person takes over.
      if (alreadySent(rows, decision.reply)) {
        await leave('agreement line already sent; team should follow up');
        return;
      }
    }
  }
  if (proposalUrl) decision.reply = tongue === 'english' ? 'Here’s your proposal. You can ask me about any part of it here.' :
    tongue === 'bengali' ? 'আপনার প্রস্তাবটি নিচে দিলাম। কোনো প্রশ্ন থাকলে এখানেই বলুন।' : 'Aapka proposal neeche hai. Koi point samajh na aaye toh yahin poochh lijiye.';
  let status = wantsSend ? 'sent' : 'shadow';
  let note = decision.reason;
  if (wantsSend) {
    try {
      const demo = showcase && decision.model !== 'none';
      let pendingBody: string | undefined;
      if (!detail.detailed && lead.tags.includes(PENDING_TAG) && !proposalUrl && !declinedProposal && !stopChasing(unanswered)) {
        const pending = await latestProposal(job.workspaceId, lead.id);
        if (pending) {
          proposalUrl = await proposalLink(job.workspaceId, lead.id, pending.doc.id);
          pendingBody = proposalMessage({ ...pending.spec, client: lead.name }, proposalUrl, tongue);
        }
      }
      const parts = deliveries(decision.reply, decision.followUp, demo ? SHOWCASE : undefined, pendingBody);
      for (const [index, part] of parts.entries()) {
        const sent = await sendManualMessage({
          workspaceId: job.workspaceId, leadId: lead.id, body: part.body,
          clientIdempotencyKey: `agent:${job.messageId}${part.suffix}`,
        });
        if (index + 1 < parts.length) await left(sent.messageId);
      }
      // Keep the final lead update below from restoring cleared delivery flags.
      if (introduced || proposalUrl || declinedProposal) {
        lead.tags = lead.tags.filter((tag) => !(introduced && tag.startsWith(INTRO_TAG)) &&
          !(tag === PENDING_TAG && (proposalUrl || declinedProposal)));
        await db.update(leads).set({ tags: lead.tags }).where(eq(leads.id, lead.id));
      }
      if (proposalUrl) await tellFounders(job.workspaceId, `📄 Proposal sent to ${lead.name} (${lead.phone}).\nCRM: https://crm.shotlin.in/inbox?leadId=${lead.id}\nTheir link: ${proposalUrl}`, `agent:alert:proposal:${job.messageId}`);
    } catch (error) {
      status = 'failed';
      note = error instanceof Error ? error.message : 'could not send';
    }
  }

  await db
    .insert(agentRuns)
    .values({ id: randomUUID(), workspaceId: job.workspaceId, leadId: lead.id, messageId: job.messageId, mode, status, question, reply: [decision.reply, decision.followUp].filter(Boolean).join('\n\n'), leadGroup: decision.group, handover: decision.handover, reason: note, source: ready ? 'ready' : cached ? 'cache' : `ai:${decision.model}`, costUsd: String(decision.costUsd ?? 0) })
    .onConflictDoNothing();
  // Both flags stay until a person replies, even if the next message is small talk.
  const at = meetingDate(decision.meetingAt);
  const fresh = wantsAnotherCall(call?.outcome === 'talked', wantsTalk, at);
  // Founders hear of serious people only: the AI says so after it knows their business and start date.
  // A ready-made message never counts, and if the AI failed their own words decide.
  const serious = !ready && (decision.model === 'none' ? wantsTalk : Boolean(decision.ready) && !isDeferral(unanswered));
  const wantsFounder = extract(decision as unknown as Record<string,unknown>).founderReason;
  if (wantsSend && !stop && !ready && fresh && decision.group !== 'not_buyer' && decision.group !== 'bot') {
    if (serious) hot.why ||= wantsTalk ? 'wants to talk' : 'ready to start';
    else if (wantsFounder && !facts.founderReason) hot.why ||= 'wants to talk to you';
  }
  if (decision.brief?.trim()) hot.need = decision.brief.trim();
  const isHot = Boolean(hot.why);
  const tags = [
    ...lead.tags.filter((tag) => !tag.startsWith('ai:')),
    `ai:${decision.group}`,
    ...(isHot || lead.tags.includes('ai:ready') ? ['ai:ready'] : []),
    // "Needs you" means they want to talk, or nothing good could be sent.
    ...(isHot || status === 'failed' || decision.model === 'none' || lead.tags.includes('ai:handover') ? ['ai:handover'] : []),
  ];
  // A buyer's chat becomes a lead in the pipeline by itself; existing clients and founders stay out.
  // No money, no time or not interested: answer them, but never chase them.
  if (isHot) {
    const at = tags.indexOf('no-followup');
    if (at >= 0) tags.splice(at, 1);
  } else if (stopChasing(unanswered) && !tags.includes('no-followup')) tags.push('no-followup');
  const buyer = decision.group === 'premium' || decision.group === 'interested' || isHot;
  await db.update(leads).set({ tags }).where(and(eq(leads.id,lead.id),sql`tags = ${JSON.stringify(lead.tags)}::jsonb`));
  if (buyer && wantsSend) {
    await db.update(leads).set({ inPipeline: true }).where(and(eq(leads.id, lead.id), isNull(leads.clientId)));
  }
  await publishChange(job.workspaceId, 'lead.updated', lead.id);

  // The model sometimes writes empty quotes; that is not a question for the founders.
  const wanted = decision.priceQuestion?.replace(/^["'\s]+|["'\s]+$/g, '') ?? '';
  if (!fixed && wanted.length >= 15 && status === 'sent' && decision.group !== 'not_buyer' && decision.group !== 'bot') {
    await askPrice(job.workspaceId, lead, wanted).catch((error) => console.error('[agent] price question failed', error));
  }

  // The project brief is kept on the lead itself, newest version only.
  if (decision.brief?.trim() && wantsSend) {
    const body = `WhatsApp brief:\n${decision.brief.trim()}`;
    await db
      .insert(leadNotes)
      .values({ id: `brief-${lead.id}`, workspaceId: job.workspaceId, leadId: lead.id, body })
      .onConflictDoUpdate({ target: leadNotes.id, set: { body } })
      .catch((error) => console.error('[agent] brief not saved', error));
  }
}
