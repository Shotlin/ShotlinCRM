import { putPrivateMedia, type StoredMedia } from '../../storage';
import { convertToMp3 } from '../../storage/voice';

const graph = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? 'v23.0'}`;

// Downloads a file WhatsApp holds for a webhook message and saves it (compressed) in the CRM.
// Returns null when there is no access token yet or the file is gone.
export async function saveCloudMedia(
  workspaceId: string,
  mediaId: string,
  filename?: string,
): Promise<(StoredMedia & { filename?: string }) | null> {
  const token = process.env.WHATSAPP_CLOUD_TOKEN;
  if (!token) return null;
  const headers = { Authorization: `Bearer ${token}` };
  const info = await fetch(`${graph()}/${encodeURIComponent(mediaId)}`, { headers });
  if (!info.ok) return null;
  const { url, mime_type: mimeType } = (await info.json()) as { url?: string; mime_type?: string };
  if (!url) return null;
  const file = await fetch(url, { headers });
  if (!file.ok) return null;
  let buffer: Buffer = Buffer.from(await file.arrayBuffer());
  let type = mimeType ?? 'application/octet-stream';
  // WhatsApp voice notes are Ogg/Opus, which iPhones and many players cannot play. MP3 plays everywhere.
  if (type.startsWith('audio/') && type !== 'audio/mpeg') {
    const converted = await convertToMp3(buffer).catch(() => null);
    if (converted) {
      buffer = Buffer.from(converted);
      type = 'audio/mpeg';
    }
  }
  const stored = await putPrivateMedia({ workspaceId, buffer, mimeType: type, filename });
  return { ...stored, filename };
}
