import { track } from '../costing/meter';
const graph = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? 'v23.0'}`;

// Turns a customer's voice note into text with Sarvam. Returns null without a Sarvam key.
export async function transcribeVoiceNote(mediaId: string, workspaceId?: string): Promise<string | null> {
  const key = process.env.SARVAM_API_KEY;
  const token = process.env.WHATSAPP_CLOUD_TOKEN;
  if (!key || !token) return null;
  const headers = { Authorization: `Bearer ${token}` };
  const info = await fetch(`${graph()}/${encodeURIComponent(mediaId)}`, { headers });
  if (!info.ok) return null;
  const { url, mime_type: mimeType } = (await info.json()) as { url?: string; mime_type?: string };
  if (!url) return null;
  const file = await fetch(url, { headers });
  if (!file.ok) return null;
  const audio = Buffer.from(await file.arrayBuffer());
  const form = new FormData();
  form.set('model', 'saaras:v3');
  form.set('file', new Blob([audio], { type: (mimeType ?? 'audio/ogg').split(';')[0] }), 'voice.ogg');
  const response = await fetch('https://api.sarvam.ai/speech-to-text', { method: 'POST', headers: { 'api-subscription-key': key }, body: form });
  if (!response.ok) throw new Error(`Sarvam could not read the voice note (${response.status})`);
  if (workspaceId) {
    // WhatsApp PTT uses Ogg Opus. Its granule clock always runs at 48 kHz.
    const last = audio.lastIndexOf('OggS');
    const head = audio.indexOf('OpusHead');
    const frames = head >= 0 && head + 12 <= last && last + 27 <= audio.length && (audio[last + 5] & 4)
      ? Number(audio.readBigInt64LE(last + 6)) - audio.readUInt16LE(head + 10) : 0;
    const seconds = frames > 0 && frames <= 48000 * 86400 ? Math.ceil(frames / 48000) : null;
    await track(workspaceId, 'note', { seconds, inr: seconds ? seconds * .49 / 60 : null });
  }
  const { transcript } = (await response.json()) as { transcript?: string };
  return transcript?.trim() || null;
}
