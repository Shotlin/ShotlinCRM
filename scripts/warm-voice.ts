// Explicit maintenance command. Run as the voice service user with its exact
// environment. No caller data, and no automatic synthesis on service startup.
import { commonPhrases, spokenFrames } from '../src/server/voice/voice-cache';
import { VoiceUsage } from '../src/server/voice/usage';

async function warm() {
  if (!process.env.CALL_AUDIO_CACHE_DIR || process.env.CALL_AUDIO_CACHE === 'off')
    throw new Error('Configure a persistent audio cache first');
  const usage = new VoiceUsage();
  try {
    for (const line of commonPhrases) {
      let frames = 0;
      for await (const batch of spokenFrames(line, AbortSignal.timeout(12000), usage)) frames += batch.length;
      if (!frames || usage.cacheErrors || usage.cacheBypasses) throw new Error('Failed to store an approved clip');
    }
  } finally {
    if (usage.ttsCharacters && process.env.DATABASE_URL) {
      const { pool } = await import('../src/server/db/client');
      const { saveFact } = await import('../src/server/costing/meter');
      try {
        const { rows } = await pool.query('select workspace_id from whatsapp_connections limit 2');
        if (rows.length === 1)
          await saveFact(rows[0].workspace_id, 'warm', crypto.randomUUID(), usage.estimate(0, 'inbound'));
      } finally {
        await pool.end();
      }
    }
  }
  console.log(JSON.stringify({ phrases: commonPhrases.size, ...usage.estimate(0, 'inbound') }));
}

warm().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
