import { loadEnvFile } from 'node:process';

try {
  loadEnvFile('.env.local');
} catch {
  // Deployment environments provide variables directly.
}

// libsignal prints whole session objects (including private keys) to the log when it rotates a
// session. Drop those lines so key material never reaches the journal.
for (const level of ['info', 'warn', 'log'] as const) {
  const original = console[level].bind(console);
  console[level] = (...args: unknown[]) => {
    if (typeof args[0] === 'string' && /^(Closing (open )?session|Opening session|Removing old closed session|Session already)/.test(args[0])) return;
    original(...args);
  };
}

const start = async () => {
  const [
    { Worker },
    IORedis,
    { and, eq },
    { db },
    { conversations, messages, outboundJobs, replyDrafts, workspaces, leads },
    { loadOutboundPayload },
    { whatsappManager },
    { publishChange },
    { ingestMetaLead, markMetaEventFailed },
    { analyzeMessageFromRun },
    { enqueueAnalysisForMessage, markAnalysisRunFailed, reconcileQueuedRuns },
    { pool },
    { sweepDriveSync },
    { driveConfigured },
    { getStorageHealth },
    { sweepStorageMigrations },
    { runNightlyBackup },
  ] = await Promise.all([
    import('bullmq'),
    import('ioredis'),
    import('drizzle-orm'),
    import('../server/db/client'),
    import('../server/db/schema'),
    import('../server/services/messages/send'),
    import('./whatsapp/manager'),
    import('../server/realtime'),
    import('../server/services/leads/ingestMetaLead'),
    import('../server/services/ai/analysis'),
    import('../server/services/ai/runs'),
    import('../server/db/client'),
    import('../server/services/invoicing/driveSync'),
    import('../server/services/invoicing/driveState'),
    import('../server/services/system/storageHealth'),
    import('../server/storage/connection'),
    import('../server/storage/backup'),
  ]);

  const redisUrl = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';
  const connection = new IORedis.default(redisUrl, { maxRetriesPerRequest: null });

  const outboundWorker = new Worker(
    'shotlin-outbound',
    async (job) => {
      const { workspaceId, messageId } = job.data as { workspaceId: string; messageId: string };
      const payload = await loadOutboundPayload(workspaceId, messageId);
      if (payload.message.providerMessageId || payload.message.state !== 'queued') return;
      const { canDispatch, WindowClosed } = await import('../server/services/messages/window-policy');
      const preflight = async () => {
        const [latest]=await db.select().from(leads).where(and(eq(leads.id,payload.lead.id),eq(leads.workspaceId,workspaceId))).limit(1);
        if (!latest || latest.phone!==payload.lead.phone || !await canDispatch(workspaceId,latest,payload.message)) throw new WindowClosed();
      };
      const { cloudRequestCallPermission, cloudSendMedia, cloudSendTemplate, cloudSendText, usesCloudTransport, CloudSendError } = await import('../server/integrations/whatsapp/send');
      const { UnrecoverableError } = await import('bullmq');
      // Through Meta's official API when WHATSAPP_TRANSPORT_MODE=cloud, otherwise through the linked phone.
      let providerMessageId: string;
      try {
        await preflight();
        if (payload.message.clientIdempotencyKey?.startsWith('agent:permission:')) {
          providerMessageId = await cloudRequestCallPermission(payload.lead.phone, payload.message.body);
        } else providerMessageId = usesCloudTransport()
          ? payload.message.waTemplate
            ? await cloudSendTemplate(payload.lead.phone, payload.message.waTemplate.name, payload.message.waTemplate.language, payload.message.waTemplate.variables)
            : payload.media
              ? await cloudSendMedia(payload.lead.phone, payload.media, preflight)
              : await cloudSendText(payload.lead.phone, payload.message.body)
          : payload.media
            ? await whatsappManager.sendMedia(workspaceId, payload.lead.phone, payload.media)
            : await whatsappManager.sendText(workspaceId, payload.lead.phone, payload.message.body);
      } catch (error) {
        // Meta's refusals (window closed, bad number, ...) will not change on a retry.
        if (error instanceof WindowClosed || error instanceof CloudSendError) throw new UnrecoverableError(error.message);
        throw error;
      }

      await db
        .update(messages)
        .set({ providerMessageId, state: 'sent' })
        .where(eq(messages.id, messageId));
      await db
        .update(outboundJobs)
        .set({ state: 'completed', attempts: job.attemptsMade + 1, updatedAt: new Date() })
        .where(eq(outboundJobs.messageId, messageId));
      await db
        .update(conversations)
        .set({ lastOutboundAt: new Date(), lastMessageAt: new Date(), updatedAt: new Date() })
        .where(
          and(
            eq(conversations.workspaceId, workspaceId),
            eq(conversations.leadId, payload.lead.id),
          ),
        );
      await publishChange(workspaceId, 'message.sent', payload.lead.id);
      const [sentDraft] = await db
        .update(replyDrafts)
        .set({ state: 'sent', updatedAt: new Date() })
        .where(
          and(
            eq(replyDrafts.workspaceId, workspaceId),
            eq(replyDrafts.sentMessageId, messageId),
            eq(replyDrafts.state, 'queued'),
          ),
        )
        .returning({ id: replyDrafts.id });
      if (sentDraft) await publishChange(workspaceId, 'ai.draft.sent', sentDraft.id);
      await enqueueAnalysisForMessage(workspaceId, messageId, 'outbound_sent').catch(
        () => undefined,
      );
    },
    { connection, concurrency: 2 },
  );

  outboundWorker.on('failed', (job, error) => {
    if (!job) return;
    const { workspaceId, messageId } = job.data as { workspaceId: string; messageId: string };
    const final = error.name === 'UnrecoverableError' || (job.attemptsMade ?? 0) >= (job.opts.attempts ?? 1);
    if (!final) return;
    void Promise.all([
      db
        .update(messages)
        .set({ state: 'failed', failureReason: (error.message || 'The message could not be sent.').slice(0, 400) })
        .where(eq(messages.id, messageId)),
      db
        .update(outboundJobs)
        .set({ state: 'failed', lastErrorCode: error.name.slice(0, 80), updatedAt: new Date() })
        .where(eq(outboundJobs.messageId, messageId)),
      db
        .update(replyDrafts)
        .set({ state: 'approved', sentMessageId: null, updatedAt: new Date() })
        .where(
          and(
            eq(replyDrafts.workspaceId, workspaceId),
            eq(replyDrafts.sentMessageId, messageId),
            eq(replyDrafts.state, 'queued'),
          ),
        ),
      publishChange(workspaceId, 'message.failed', messageId),
    ]).catch((failure) => console.error('Failed to record outbound job failure', failure));
  });

  const metaWorker = new Worker(
    'shotlin-meta',
    async (job) => {
      const { workspaceId, leadgenId } = job.data as { workspaceId: string; leadgenId: string };
      await ingestMetaLead(workspaceId, leadgenId);
    },
    { connection, concurrency: 2 },
  );

  metaWorker.on('failed', (job, error) => {
    if (!job) return;
    const { workspaceId, leadgenId } = job.data as { workspaceId: string; leadgenId: string };
    void markMetaEventFailed(workspaceId, leadgenId, error).catch((failure) =>
      console.error('Failed to record Meta lead failure', failure),
    );
  });

  const aiWorker = new Worker(
    'shotlin-ai',
    async (job) => {
      const { runId, workspaceId } = job.data as { runId: string; workspaceId: string };
      await analyzeMessageFromRun(runId, workspaceId);
    },
    { connection, concurrency: 2 },
  );

  aiWorker.on('failed', (job, error) => {
    if (!job) return;
    if ((job.attemptsMade ?? 0) < (job.opts.attempts ?? 1)) return;
    const { runId } = job.data as { runId: string };
    void markAnalysisRunFailed(runId, error).catch((failure) =>
      console.error('Failed to record AI analysis failure', failure),
    );
  });

  // Answers WhatsApp chats with the Claude CLI. AGENT_MODE decides whether anything is sent.
  const { runAgent } = await import('../server/agent/run');
  const agentWorker = new Worker('shotlin-agent', async (job) => runAgent(job.data), { connection, concurrency: 1, lockDuration: 180_000 });
  const { track } = await import('../server/costing/meter');
  agentWorker.on('failed', (job, error) => {
    if (job?.data?.workspaceId) void track(job.data.workspaceId, 'issue', { code: 'Agent job failed' });
    console.error('[agent] reply failed', job?.data?.leadId, error.message);
  });
  const { syncCosts } = await import('../server/costing/schedule');
  const refreshCosts = () => void syncCosts(connection).catch(() => console.warn('[costing] sync unavailable'));
  refreshCosts();
  const costsTimer = setInterval(refreshCosts, 5 * 60_000);
  // Catches anything the queue missed: a pause that ended, a restart, a lost webhook job.
  const { sweepUnanswered } = await import('../server/agent/sweep');
  const {followUpSilent}=await import('../server/agent/followup');
  const { remindLinks } = await import('../server/agent/link-reminder');
  const { remindMeetings, callMeetingsNow } = await import('../server/agent/meetings');
  // One quiet follow-up runs through the sweep. Never send a second two-minute nudge.
  let dialling = false;
  const meetingTimer = setInterval(() => {
    if (dialling) return;
    dialling = true;
    void callMeetingsNow().catch((error) => console.error('[agent] meeting call failed', error))
      .finally(() => { dialling = false; });
  }, 5000);
  let reminding = false;
  const reminderTimer = setInterval(() => {
    if (reminding) return;
    reminding = true;
    void remindMeetings()
      .catch((error) => console.error('[agent] meeting reminder failed', error))
      .finally(() => { reminding = false; });
  }, 30_000);
  let sweeping = false;
  const sweepTimer = setInterval(() => {
    if (sweeping) return;
    sweeping = true;
    void sweepUnanswered()
      .then(()=>followUpSilent()).then(() => remindLinks())
      .catch((error) => console.error('[agent] sweep failed', error))
      .finally(() => { sweeping = false; });
  }, 120_000);

  await reconcileQueuedRuns().catch(() => 0);
  const reconcileTimer = setInterval(() => {
    void reconcileQueuedRuns().catch(() => 0);
  }, 30_000);

  // Keeps invoice PDFs and the master workbook in Drive up to date, one invoice at a time.
  const driveTimer = driveConfigured()
    ? setInterval(() => {
        void sweepDriveSync().catch((error) => console.error('Drive sweep failed', error));
      }, 15_000)
    : undefined;

  // Writes a line to the server log when storage is getting full, so it also shows up outside the CRM.
  const checkStorage = async () => {
    try {
      const rows = await db.select({ id: workspaces.id }).from(workspaces);
      for (const row of rows) {
        const health = await getStorageHealth(row.id, { force: true });
        if (health.level !== 'ok') console.warn(`[storage ${health.level}] ${health.headline}`);
      }
    } catch (error) {
      console.error('Storage check failed', error);
    }
  };
  void checkStorage();
  const storageTimer = setInterval(() => void checkStorage(), 30 * 60_000);
  // Copies existing files into a newly connected bucket in the background.
  const migrationTimer = setInterval(() => {
    void sweepStorageMigrations().catch((error) => console.error('Storage move failed', error));
  }, 5_000);

  // One database backup a night into R2, keeping the newest seven. Checked every 30 minutes.
  const backupTimer = setInterval(() => {
    void (async () => {
      const rows = await db.select({ id: workspaces.id }).from(workspaces);
      for (const row of rows) {
        const outcome = await runNightlyBackup(row.id);
        if (outcome === 'done') console.log('[backup] database backup saved to R2');
      }
    })().catch((error) => console.error('[backup] failed', error instanceof Error ? error.message : error));
  }, 30 * 60_000);

  const control = new IORedis.default(redisUrl, { maxRetriesPerRequest: null });
  await control.subscribe('shotlin:whatsapp:control');
  control.on('message', (_channel, raw) => {
    void (async () => {
      let event: { workspaceId: string; action: 'start' | 'disconnect' | 'logout' };
      try {
        event = JSON.parse(raw);
      } catch {
        return;
      }
      if (event.action === 'start') await whatsappManager.start(event.workspaceId);
      if (event.action === 'disconnect') await whatsappManager.disconnect(event.workspaceId);
      if (event.action === 'logout') await whatsappManager.logout(event.workspaceId);
    })().catch((error) => console.error('WhatsApp control action failed', error));
  });

  const heartbeat = new IORedis.default(redisUrl);
  const beat = () =>
    heartbeat
      .set(
        'shotlin:worker:heartbeat',
        JSON.stringify({
          at: new Date().toISOString(),
          transport: process.env.WHATSAPP_TRANSPORT === 'mock' ? 'mock' : 'live',
        }),
        'EX',
        30,
      )
      .catch(() => undefined);
  await beat();
  const heartbeatTimer = setInterval(beat, 10_000);

  if (process.env.WHATSAPP_TRANSPORT !== 'mock') {
    await whatsappManager.startActiveConnections();
  }

  const shutdown = async () => {
    clearInterval(heartbeatTimer);
    clearInterval(costsTimer);
    clearInterval(reconcileTimer);
    clearInterval(sweepTimer);
    clearInterval(meetingTimer);
    clearInterval(reminderTimer);
    if (driveTimer) clearInterval(driveTimer);
    clearInterval(storageTimer);
    clearInterval(migrationTimer);
    clearInterval(backupTimer);
    await whatsappManager.shutdown();
    await outboundWorker.close();
    await metaWorker.close();
    await aiWorker.close();
    await agentWorker.close();
    await control.quit();
    await heartbeat.quit();
    await connection.quit();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());

  console.log('Shotlin WhatsApp worker is ready.');
};

start().catch((error) => {
  console.error('Shotlin worker failed to start', error);
  process.exit(1);
});
