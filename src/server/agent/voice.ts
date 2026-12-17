const graph = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? 'v23.0'}`;

// Turns a customer's voice note into text with Sarvam. Returns null without a Sarvam key.
export async function transcribeVoiceNote(mediaId: string): Promise<string | null> {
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
  const form = new FormData();
  form.set('model', 'saaras:v3');
  form.set('file', new Blob([await file.arrayBuffer()], { type: (mimeType ?? 'audio/ogg').split(';')[0] }), 'voice.ogg');
  const response = await fetch('https://api.sarvam.ai/speech-to-text', { method: 'POST', headers: { 'api-subscription-key': key }, body: form });
  if (!response.ok) throw new Error(`Sarvam could not read the voice note (${response.status})`);
  const { transcript } = (await response.json()) as { transcript?: string };
  return transcript?.trim() || null;
}
