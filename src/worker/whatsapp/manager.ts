import { checkDestination } from '../../server/agent/restrictions';
import makeWASocket, {
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  type Contact,
  type WASocket,
  type WAMessage,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import { and, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import pino from 'pino';
import { db } from '../../server/db/client';
import {
  conversations,
  leadAvatars,
  leads,
  whatsappChatLabels,
  whatsappConnections,
  whatsappLabels,
} from '../../server/db/schema';
import { encryptSecret } from '../../server/security/envelope';
import {
  applyContactNames,
  attachMediaToStoredMessage,
  ingestInboundMessage,
  messageHasMedia,
} from '../../server/services/conversations/ingest';
import { publishChange } from '../../server/realtime';
import { putPrivateMedia } from '../../server/storage';
import { messages } from '../../server/db/schema';
import { createBaileysAuthState, deleteBaileysAuthState } from './authState';
import { normalizeWhatsAppMessage } from './normalize';
import { shouldUpgrade, stateFromWaStatus } from '../../server/services/conversations/status';

const logger = pino({
  level: process.env.BAILEYS_LOG_LEVEL ?? 'warn',
  redact: ['phone', 'remoteJid', 'body', '*.phone', '*.remoteJid', '*.body'],
});

// Which kinds of file are saved. Documents (proposals, agreements, PDFs) by default; set
// WHATSAPP_MEDIA_KINDS=document,image,audio,video to keep more.
const savedKinds = () =>
  (process.env.WHATSAPP_MEDIA_KINDS ?? 'document')
    .split(',')
    .map((kind) => kind.trim())
    .filter(Boolean);

const mockTransport = () =>
  process.env.NODE_ENV !== 'production' && process.env.WHATSAPP_TRANSPORT === 'mock';

type ConnectionRecord = typeof whatsappConnections.$inferSelect;

type ActiveConnection = {
  socket: WASocket;
  generation: number;
  attempts: number;
  reconnectTimer?: NodeJS.Timeout;
};

export class WhatsAppManager {
  private connections = new Map<string, ActiveConnection>();
  private stopping = false;

  async start(workspaceId: string) {
    const [connection] = await db
      .select()
      .from(whatsappConnections)
      .where(eq(whatsappConnections.workspaceId, workspaceId))
      .limit(1);
    if (!connection) throw new Error('WhatsApp connection not configured');

    // WHATSAPP_LINKED_DEVICE=off keeps the QR-linked phone connection switched off, for example while
    // the official WhatsApp Business API handles the number. The saved login is kept, so removing the
    // setting and restarting the worker brings it back without a new QR scan.
    if (process.env.WHATSAPP_LINKED_DEVICE === 'off') {
      await this.updateConnection(connection, connection.generation, {
        state: 'disconnected',
        qrCiphertext: null,
        qrExpiresAt: null,
        lastError: 'The linked-device connection is switched off. Messages use the official WhatsApp API.',
      });
      await publishChange(workspaceId, 'whatsapp.disconnected');
      return;
    }

    const existing = this.connections.get(workspaceId);
    if (existing && existing.generation === connection.generation) return;

    if (existing) {
      if (existing.reconnectTimer) clearTimeout(existing.reconnectTimer);
      existing.socket.end(undefined);
      this.connections.delete(workspaceId);
    }
    if (this.stopping) return;

    await this.updateConnection(connection, connection.generation, {
      state: 'connecting',
      lastError: null,
    });

    const auth = await createBaileysAuthState(connection.id);
    let version: [number, number, number] | undefined;
    try {
      version = (await fetchLatestBaileysVersion()).version;
    } catch {
      logger.warn('Could not fetch the latest Baileys version; using the bundled default');
    }

    const socket = makeWASocket({
      ...(version ? { version } : {}),
      auth: {
        creds: auth.state.creds,
        keys: makeCacheableSignalKeyStore(auth.state.keys, logger),
      },
      printQRInTerminal: false,
      generateHighQualityLinkPreview: false,
      // A "Desktop" companion asks the phone for older chats while pairing.
      syncFullHistory: true,
      markOnlineOnConnect: false,
      logger,
      browser: ['Shotlin CRM', 'Desktop', '1.0.0'],
    });

    const active: ActiveConnection = {
      socket,
      generation: connection.generation,
      attempts: 0,
    };
    this.connections.set(workspaceId, active);

    socket.ev.on('creds.update', () => {
      auth.saveCreds().catch((error) => logger.error({ error }, 'Failed to save WhatsApp credentials'));
    });

    socket.ev.on('connection.update', (update) => {
      void this.handleConnectionUpdate(workspaceId, active, update, connection);
    });

    socket.ev.on('messages.upsert', ({ messages: incoming, type }) => {
      if (type !== 'notify') return;
      for (const raw of incoming) {
        const ingest = () =>
          this.enqueue(() => this.handleIncomingMessage(connection, socket, raw)).catch((error) =>
            logger.error({ error }, 'Failed to ingest WhatsApp message'),
          );
        // Messages typed on the phone: give a CRM-sent message's job time to store its id first.
        if (raw.key.fromMe) setTimeout(() => void ingest(), 2_500);
        else void ingest();
      }
    });

    socket.ev.on('messaging-history.set', ({ messages: history, contacts }) => {
      void this.enqueue(async () => {
        await this.handleHistory(connection, socket, history);
        await this.handleContacts(connection, socket, contacts);
      }).catch((error) => logger.error({ error }, 'Failed to import WhatsApp history'));
    });

    const onContacts = (contacts: Partial<Contact>[]) => {
      void this.enqueue(() => this.handleContacts(connection, socket, contacts)).catch((error) =>
        logger.error({ error }, 'Failed to apply WhatsApp contact names'),
      );
    };
    socket.ev.on('contacts.upsert', onContacts);
    socket.ev.on('contacts.update', onContacts);

    socket.ev.on('messages.update', (updates) => {
      void this.handleMessageUpdates(connection, updates);
    });

    // WhatsApp Business labels ("Lead", "Proposal sent", ...) mirrored from the phone.
    socket.ev.on('labels.edit', (label) => {
      void this.enqueue(() => this.saveLabel(connection.workspaceId, label)).catch((error) =>
        logger.error({ error }, 'Failed to store a WhatsApp label'),
      );
    });
    socket.ev.on('labels.association', ({ association, type }) => {
      if (association.type !== 'label_jid') return;
      void this.enqueue(() =>
        this.saveLabelAssociation(connection.workspaceId, association.chatId, association.labelId, type),
      ).catch((error) => logger.error({ error }, 'Failed to store a WhatsApp chat label'));
    });

    // Ask WhatsApp again for chats whose recent files were saved as text only, once per worker start.
    setTimeout(
      () =>
        void this.backfillRecentMedia(connection, socket).catch((error) =>
          logger.error({ error }, 'Recent file recovery failed'),
        ),
      150_000,
    );

    // Profile photos are fetched slowly in the background, never during the history burst.
    setTimeout(() => void this.syncProfilePhotos(connection, socket), 90_000);
  }

  private async requestLabelSnapshot(workspaceId: string, socket: WASocket) {
    try {
      const stored = await db
        .select({ labelId: whatsappLabels.labelId })
        .from(whatsappLabels)
        .where(eq(whatsappLabels.workspaceId, workspaceId))
        .limit(1);
      if (stored.length || this.connections.get(workspaceId)?.socket !== socket) return;
      await socket.resyncAppState(['regular', 'regular_low', 'regular_high', 'critical_block', 'critical_unblock_low'], true);
      logger.warn('Requested the full WhatsApp label snapshot');
    } catch (error) {
      logger.warn({ error }, 'Could not request the WhatsApp label snapshot');
    }
  }

  private async backfillRecentMedia(connection: ConnectionRecord, socket: WASocket) {
    const key = connection.workspaceId;
    if (this.connections.get(key)?.socket !== socket) return;
    const days = Number(process.env.WHATSAPP_MEDIA_DAYS ?? 30);
    // Look again every 6 hours while this connection lives, so documents that reach WhatsApp late are caught.
    setTimeout(
      () =>
        void this.backfillRecentMedia(connection, socket).catch((error) =>
          logger.error({ error }, 'Recent file recovery failed'),
        ),
      6 * 3_600_000,
    );
    const rows = await db.execute<{ remote_jid: string; id: string; fromme: boolean; ts: string }>(sql`
      select c.remote_jid, m.provider_message_id as id, (m.direction = 'outbound') as fromme,
             extract(epoch from m.sent_at)::bigint::text as ts
      from conversations c
      join lateral (
        select provider_message_id, direction, sent_at from messages
        where conversation_id = c.id and provider_message_id is not null
        order by sent_at desc limit 1
      ) m on true
      where c.workspace_id = ${key} and c.remote_jid is not null
        and exists (
          select 1 from messages x
          where x.conversation_id = c.id and x.kind in (${sql.join(savedKinds().map((kind) => sql`${kind}`), sql`, `)})
            and x.sent_at > now() - (${days} || ' days')::interval
            and not exists (select 1 from message_media mm where mm.message_id = x.id)
        )
      limit 200`);
    logger.warn({ chats: rows.rows.length }, 'Asking WhatsApp for recent files in chats that are missing them');
    const startedAt = Date.now();
    const before = { ...this.mediaCounts };
    for (const row of rows.rows) {
      if (this.connections.get(key)?.socket !== socket) return;
      // Walk back through the chat, 50 messages per page, until the window ends or a page comes back short.
      const windowStart = Math.floor(Date.now() / 1000) - days * 86_400;
      let anchor = { id: row.id, fromMe: row.fromme, ts: Number(row.ts) };
      this.oldestByChat.delete(row.remote_jid);
      for (let page = 0; page < 8; page += 1) {
        try {
          await socket.fetchMessageHistory(50, { remoteJid: row.remote_jid, id: anchor.id, fromMe: anchor.fromMe }, anchor.ts);
        } catch (error) {
          logger.warn({ error }, 'Could not ask WhatsApp for older messages in a chat');
          break;
        }
        // The answer arrives as an event; give it a moment, then wait for its messages and files to be stored.
        await new Promise((resolve) => setTimeout(resolve, 7_000));
        await this.ingestQueue;
        const oldest = this.oldestByChat.get(row.remote_jid);
        if (!oldest || oldest.ts >= anchor.ts || oldest.ts <= windowStart) break;
        anchor = oldest;
      }
      await new Promise((resolve) => setTimeout(resolve, 4_000));
    }
    logger.warn(
      {
        chats: rows.rows.length,
        minutes: Math.round((Date.now() - startedAt) / 60_000),
        filesSaved: this.mediaCounts.saved - before.saved,
        filesGone: this.mediaCounts.failed - before.failed,
      },
      'Recent file recovery finished',
    );
  }

  private async saveLabel(
    workspaceId: string,
    label: { id: string; name: string; color: number; deleted: boolean },
  ) {
    await db
      .insert(whatsappLabels)
      .values({ workspaceId, labelId: label.id, name: label.name, color: label.color, deleted: label.deleted })
      .onConflictDoUpdate({
        target: [whatsappLabels.workspaceId, whatsappLabels.labelId],
        set: { name: label.name, color: label.color, deleted: label.deleted },
      });
    await publishChange(workspaceId, 'labels.updated');
  }

  private async saveLabelAssociation(
    workspaceId: string,
    chatId: string,
    labelId: string,
    type: 'add' | 'remove',
  ) {
    if (type === 'add') {
      await db.insert(whatsappChatLabels).values({ workspaceId, labelId, remoteJid: chatId }).onConflictDoNothing();
    } else {
      await db
        .delete(whatsappChatLabels)
        .where(
          and(
            eq(whatsappChatLabels.workspaceId, workspaceId),
            eq(whatsappChatLabels.labelId, labelId),
            eq(whatsappChatLabels.remoteJid, chatId),
          ),
        );
    }
    await publishChange(workspaceId, 'labels.updated');
  }

  private mediaCounts = { saved: 0, failed: 0 };
  // Oldest message WhatsApp returned per chat, so the next older page can be requested.
  private oldestByChat = new Map<string, { id: string; fromMe: boolean; ts: number }>();

  private photoRun = new Set<string>();

  // One small request every ~2 seconds keeps an unofficial linked device well under any rate limit.
  private async syncProfilePhotos(connection: ConnectionRecord, socket: WASocket) {
    const key = connection.workspaceId;
    if (this.photoRun.has(key)) return;
    this.photoRun.add(key);
    try {
      const { default: sharp } = await import('sharp');
      const retryBefore = new Date(Date.now() - 7 * 86_400_000);
      for (let round = 0; round < 40; round += 1) {
        const batch = await db
          .select({ leadId: leads.id, jid: conversations.remoteJid })
          .from(conversations)
          .innerJoin(leads, eq(leads.id, conversations.leadId))
          .leftJoin(leadAvatars, eq(leadAvatars.leadId, leads.id))
          .where(
            and(
              eq(conversations.workspaceId, key),
              or(isNull(leadAvatars.leadId), lt(leadAvatars.checkedAt, retryBefore)),
            ),
          )
          .limit(25);
        if (!batch.length) break;
        for (const row of batch) {
          if (this.connections.get(key)?.socket !== socket) return;
          let imageBase64: string | null = null;
          try {
            const url = row.jid ? await socket.profilePictureUrl(row.jid, 'preview') : undefined;
            if (url) {
              const response = await fetch(url);
              if (response.ok) {
                const small = await sharp(Buffer.from(await response.arrayBuffer()), { failOn: 'none' })
                  .resize(96, 96, { fit: 'cover' })
                  .webp({ quality: 60 })
                  .toBuffer();
                imageBase64 = small.toString('base64');
              }
            }
          } catch {
            // No photo, or the contact hides it: remember that and look again in a week.
          }
          await db
            .insert(leadAvatars)
            .values({ leadId: row.leadId, workspaceId: key, imageBase64 })
            .onConflictDoUpdate({
              target: leadAvatars.leadId,
              set: { imageBase64, checkedAt: new Date() },
            });
          await new Promise((resolve) => setTimeout(resolve, 2_000));
        }
      }
      await publishChange(key, 'avatars.updated');
    } finally {
      this.photoRun.delete(key);
    }
  }

  private async handleConnectionUpdate(
    workspaceId: string,
    active: ActiveConnection,
    update: { connection?: string; qr?: string; lastDisconnect?: { error?: Error } },
    connection: ConnectionRecord,
  ) {
    if (this.connections.get(workspaceId) !== active) return;

    if (update.qr) {
      await this.updateConnection(connection, active.generation, {
        state: 'connecting',
        qrCiphertext: encryptSecret(update.qr),
        qrExpiresAt: new Date(Date.now() + 60_000),
      });
      await publishChange(workspaceId, 'whatsapp.qr');
    }

    if (update.connection === 'open') {
      active.attempts = 0;
      await this.updateConnection(connection, active.generation, {
        state: 'connected',
        phone: active.socket.user?.id?.split(':')[0]?.split('@')[0] ?? null,
        connectedAt: new Date(),
        qrCiphertext: null,
        qrExpiresAt: null,
        lastError: null,
      });
      logger.info({ workspaceId }, 'WhatsApp linked device connected');
      // Label names only come in WhatsApp's full app-state snapshot. Ask for it when none are stored.
      setTimeout(() => void this.requestLabelSnapshot(workspaceId, active.socket), 20_000);
      await publishChange(workspaceId, 'whatsapp.connected');
    }

    if (update.connection === 'close') {
      this.connections.delete(workspaceId);
      const statusCode = new Boom(update.lastDisconnect?.error)?.output?.statusCode;
      if (statusCode === DisconnectReason.loggedOut) {
        await deleteBaileysAuthState(connection.id);
        await this.updateConnection(connection, active.generation, {
          state: 'logged_out',
          qrCiphertext: null,
          qrExpiresAt: null,
          lastError: 'The phone removed this linked device.',
        });
        await publishChange(workspaceId, 'whatsapp.logged_out');
        return;
      }

      active.attempts += 1;
      if (active.attempts <= 5 && !this.stopping) {
        const delay = Math.min(1_000 * 2 ** active.attempts, 60_000);
        await this.updateConnection(connection, active.generation, {
          state: 'connecting',
          lastError: 'Reconnecting to WhatsApp',
        });
        active.reconnectTimer = setTimeout(() => {
          void this.start(workspaceId).catch((error) =>
            logger.error({ error }, 'WhatsApp reconnect failed'),
          );
        }, delay);
      } else {
        await this.updateConnection(connection, active.generation, {
          state: 'error',
          lastError: 'WhatsApp disconnected after repeated retries.',
        });
      }
      await publishChange(workspaceId, 'whatsapp.disconnected');
    }
  }

  // One ingest at a time keeps message order and stops two messages from a new
  // contact creating two leads.
  private ingestQueue: Promise<unknown> = Promise.resolve();

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const next = this.ingestQueue.then(job, job);
    this.ingestQueue = next.catch(() => undefined);
    return next;
  }

  // Chats can be addressed by an opaque "@lid" id; the CRM needs the phone number.
  private async resolvePhoneJid(socket: WASocket, raw: WAMessage): Promise<string | undefined> {
    const jid = raw.key.remoteJid;
    if (!jid || !jid.endsWith('@lid')) return jid ?? undefined;
    const alt = raw.key.remoteJidAlt;
    if (alt?.endsWith('@s.whatsapp.net')) return alt;
    const pn = await socket.signalRepository.lidMapping.getPNForLID(jid).catch(() => null);
    return pn ? (pn.includes('@') ? pn : `${pn}@s.whatsapp.net`) : undefined;
  }

  // Saved address-book names and profile names replace the bare phone numbers.
  private async handleContacts(
    connection: ConnectionRecord,
    socket: WASocket,
    contacts: Partial<Contact>[] | undefined,
  ) {
    if (!contacts?.length) return;
    const entries: { phone: string; name: string; saved: boolean }[] = [];
    for (const contact of contacts) {
      const name = contact.name || contact.verifiedName || contact.notify;
      if (!contact.id || !name || contact.id.endsWith('@g.us') || contact.id === 'status@broadcast') continue;
      let phoneJid = contact.id.endsWith('@s.whatsapp.net') ? contact.id : contact.phoneNumber;
      if (!phoneJid && contact.id.endsWith('@lid')) {
        phoneJid =
          (await socket.signalRepository.lidMapping.getPNForLID(contact.id).catch(() => null)) ?? undefined;
      }
      const digits = phoneJid?.split('@')[0]?.split(':')[0]?.replace(/\D/g, '');
      if (digits) entries.push({ phone: digits, name, saved: Boolean(contact.name) });
    }
    const updated = await applyContactNames(connection.workspaceId, entries);
    if (updated) logger.warn({ received: contacts.length, named: updated }, 'WhatsApp contact names applied');
  }

  private async handleHistory(connection: ConnectionRecord, socket: WASocket, history: WAMessage[]) {
    const days = Number(process.env.WHATSAPP_HISTORY_DAYS ?? 365);
    const cutoff = Date.now() - days * 86_400_000;
    const seconds = (raw: WAMessage) => Number(raw.messageTimestamp ?? 0);
    const recent = history
      .filter((raw) => seconds(raw) * 1000 >= cutoff)
      .sort((a, b) => seconds(a) - seconds(b));
    const mediaBefore = { ...this.mediaCounts };
    for (const raw of history) {
      const jid = raw.key.remoteJid;
      const ts = seconds(raw);
      if (!jid || !raw.key.id || !ts) continue;
      const known = this.oldestByChat.get(jid);
      if (!known || ts < known.ts) this.oldestByChat.set(jid, { id: raw.key.id, fromMe: raw.key.fromMe === true, ts });
    }
    const outcome = { stored: 0, duplicate: 0, ignored: 0, unsupported: 0, failed: 0 };
    for (const raw of recent) {
      try {
        outcome[await this.handleIncomingMessage(connection, socket, raw, true)] += 1;
      } catch (error) {
        outcome.failed += 1;
        logger.warn({ error }, 'Skipped a history message that could not be stored');
      }
    }
    logger.warn(
      {
        received: history.length,
        inWindow: recent.length,
        ...outcome,
        filesSaved: this.mediaCounts.saved - mediaBefore.saved,
        filesFailed: this.mediaCounts.failed - mediaBefore.failed,
      },
      'WhatsApp history imported',
    );
    setTimeout(() => void this.syncProfilePhotos(connection, socket), 60_000);
    await publishChange(connection.workspaceId, 'history.synced');
  }

  private async handleIncomingMessage(
    connection: ConnectionRecord,
    socket: WASocket,
    raw: WAMessage,
    historical = false,
  ): Promise<'stored' | 'duplicate' | 'ignored' | 'unsupported'> {
    const phoneJid = await this.resolvePhoneJid(socket, raw);
    const normalized = normalizeWhatsAppMessage(raw, phoneJid);
    if (!normalized) {
      const jid = raw.key.remoteJid ?? '';
      const system = !raw.message || !jid || jid.endsWith('@g.us') || jid.endsWith('@bot') || jid.includes('broadcast') || jid.endsWith('@newsletter');
      return system ? 'ignored' : 'unsupported';
    }

    // Files are saved for live messages and for history from the last WHATSAPP_MEDIA_DAYS days
    // (WhatsApp keeps media on its servers for a limited time). Older history stays text only.
    const mediaWindowMs = Number(process.env.WHATSAPP_MEDIA_DAYS ?? 30) * 86_400_000;
    const wantsMedia =
      Boolean(normalized.mimeType) &&
      normalized.kind !== 'text' &&
      savedKinds().includes(normalized.kind) &&
      (!historical || normalized.sentAt.getTime() >= Date.now() - mediaWindowMs);
    let storedMedia;
    if (wantsMedia && !(historical && (await messageHasMedia(connection.workspaceId, normalized.providerMessageId)))) {
      try {
        const buffer = await downloadMediaMessage(raw, 'buffer', {}, {
          logger,
          reuploadRequest: socket.updateMediaMessage,
        });
        storedMedia = await putPrivateMedia({
          workspaceId: connection.workspaceId,
          buffer: Buffer.from(buffer),
          mimeType: normalized.mimeType ?? 'application/octet-stream',
          filename: normalized.filename,
        });
        this.mediaCounts.saved += 1;
      } catch (error) {
        this.mediaCounts.failed += 1;
        logger.warn({ error, kind: normalized.kind }, 'WhatsApp media download failed');
      }
      // Be gentle with WhatsApp while a whole chat history is being filled in.
      if (historical) await new Promise((resolve) => setTimeout(resolve, 400));
    }

    const result = await ingestInboundMessage({
      workspaceId: connection.workspaceId,
      providerMessageId: normalized.providerMessageId,
      remoteJid: normalized.remoteJid,
      phone: normalized.phone,
      pushName: normalized.pushName,
      sentAt: normalized.sentAt,
      kind: normalized.kind,
      // History is imported as text only; media is not re-downloaded.
      body: historical && normalized.kind !== 'text' && !normalized.body ? `[${normalized.kind}]` : normalized.body,
      media: storedMedia ? { ...storedMedia, filename: normalized.filename } : undefined,
      direction: normalized.fromMe ? 'outbound' : 'inbound',
      state: normalized.fromMe ? stateFromWaStatus(normalized.waStatus) : undefined,
      historical,
    });
    if (result.duplicate && storedMedia) {
      await attachMediaToStoredMessage(
        connection.workspaceId,
        normalized.providerMessageId,
        normalized.kind,
        { ...storedMedia, filename: normalized.filename },
      );
    }
    return result.duplicate ? 'duplicate' : 'stored';
  }

  private async handleMessageUpdates(
    connection: ConnectionRecord,
    updates: { key: { id?: string | null }; update?: { status?: number | null } }[],
  ) {
    let applied = 0;
    for (const update of updates) {
      if (!update.key.id || update.update?.status == null) continue;
      const wanted = stateFromWaStatus(update.update.status);
      const failed = update.update.status === 0;
      if (!wanted && !failed) continue;
      const [row] = await db
        .select({ id: messages.id, state: messages.state })
        .from(messages)
        .where(
          and(
            eq(messages.workspaceId, connection.workspaceId),
            eq(messages.providerMessageId, update.key.id),
            eq(messages.direction, 'outbound'),
          ),
        )
        .limit(1);
      if (!row) continue;
      // Ticks only move forward: a late "sent" never undoes "read". A failure only marks a message still waiting.
      const next = wanted ?? 'failed';
      const ok = wanted ? shouldUpgrade(row.state, wanted) : row.state === 'sent' || row.state === 'queued';
      if (!ok) continue;
      await db.update(messages).set({ state: next }).where(eq(messages.id, row.id));
      applied += 1;
    }
    if (applied) logger.info({ applied }, 'WhatsApp delivery and read ticks updated');
    await publishChange(connection.workspaceId, 'messages.status');
  }

  async sendText(workspaceId: string, phone: string, body: string) {
  checkDestination(phone);
    if (mockTransport()) return `mock-${crypto.randomUUID()}`;
    const socket = this.requireSocket(workspaceId);
    const jid = `${phone.replace(/\D/g, '')}@s.whatsapp.net`;
    const result = await socket.sendMessage(jid, { text: body });
    if (!result?.key.id) throw new Error('WhatsApp did not return a message id');
    return result.key.id;
  }

  async sendMedia(
    workspaceId: string,
    phone: string,
    media: { buffer: Buffer; mimeType: string; filename?: string; kind: string; caption?: string },
  ) {
  checkDestination(phone);
    if (mockTransport()) return `mock-${crypto.randomUUID()}`;
    const socket = this.requireSocket(workspaceId);
    const jid = `${phone.replace(/\D/g, '')}@s.whatsapp.net`;
    const caption = media.caption || undefined;
    const content =
      media.kind === 'image'
        ? { image: media.buffer, mimetype: media.mimeType, caption }
        : media.kind === 'video'
          ? { video: media.buffer, mimetype: media.mimeType, caption }
          : media.kind === 'audio'
            ? { audio: media.buffer, mimetype: media.mimeType }
            : {
                document: media.buffer,
                mimetype: media.mimeType,
                fileName: media.filename ?? 'document',
                caption,
              };
    const result = await socket.sendMessage(jid, content);
    if (!result?.key.id) throw new Error('WhatsApp did not return a message id');
    return result.key.id;
  }

  async disconnect(workspaceId: string) {
    const active = this.connections.get(workspaceId);
    if (active?.reconnectTimer) clearTimeout(active.reconnectTimer);
    active?.socket.end(undefined);
    this.connections.delete(workspaceId);
    const [connection] = await db
      .select()
      .from(whatsappConnections)
      .where(eq(whatsappConnections.workspaceId, workspaceId))
      .limit(1);
    if (connection) {
      await this.updateConnection(connection, connection.generation + 1, {
        state: 'disconnected',
        qrCiphertext: null,
        qrExpiresAt: null,
      });
      await db
        .update(whatsappConnections)
        .set({ generation: connection.generation + 1 })
        .where(eq(whatsappConnections.id, connection.id));
    }
    await publishChange(workspaceId, 'whatsapp.disconnected');
  }

  async logout(workspaceId: string) {
    const active = this.connections.get(workspaceId);
    if (active) {
      try {
        await active.socket.logout();
      } catch {
        active.socket.end(undefined);
      }
      this.connections.delete(workspaceId);
    }
    const [connection] = await db
      .select()
      .from(whatsappConnections)
      .where(eq(whatsappConnections.workspaceId, workspaceId))
      .limit(1);
    if (connection) {
      await deleteBaileysAuthState(connection.id);
      await db
        .update(whatsappConnections)
        .set({
          state: 'logged_out',
          generation: connection.generation + 1,
          qrCiphertext: null,
          qrExpiresAt: null,
          connectedAt: null,
          lastError: 'The phone removed this linked device.',
          updatedAt: new Date(),
        })
        .where(eq(whatsappConnections.id, connection.id));
    }
    await publishChange(workspaceId, 'whatsapp.logged_out');
  }

  async startActiveConnections() {
    const rows = await db
      .select({ workspaceId: whatsappConnections.workspaceId })
      .from(whatsappConnections)
      .where(inArray(whatsappConnections.state, ['connecting', 'connected', 'error']));
    for (const row of rows) {
      await this.start(row.workspaceId).catch((error) =>
        logger.error({ error, workspaceId: row.workspaceId }, 'Failed to restore WhatsApp connection'),
      );
    }
  }

  async shutdown() {
    this.stopping = true;
    for (const [workspaceId, active] of this.connections) {
      if (active.reconnectTimer) clearTimeout(active.reconnectTimer);
      active.socket.end(undefined);
      this.connections.delete(workspaceId);
    }
  }

  private requireSocket(workspaceId: string) {
    const active = this.connections.get(workspaceId);
    if (!active || !active.socket.ws.isOpen) {
      throw new Error('WhatsApp is not connected');
    }
    return active.socket;
  }

  private async updateConnection(
    connection: ConnectionRecord,
    generation: number,
    patch: Partial<typeof whatsappConnections.$inferInsert>,
  ) {
    await db
      .update(whatsappConnections)
      .set({ ...patch, updatedAt: new Date() })
      .where(
        and(
          eq(whatsappConnections.id, connection.id),
          eq(whatsappConnections.generation, generation),
        ),
      );
  }
}

export const whatsappManager = new WhatsAppManager();
