import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { getAuthContext } from '@/server/auth/config';
import { db } from '@/server/db/client';
import { messageMedia } from '@/server/db/schema';
import { rateLimit } from '@/server/http/rate-limit';
import { verifySameOrigin } from '@/server/http/security';
import { sendManualMessage } from '@/server/services/messages/send';
import { mediaKindFor, putPrivateMedia } from '@/server/storage';
import { convertToMp3 } from '@/server/storage/voice';

// What WhatsApp accepts as a photo, video, audio file, or document.
const allowedMimeTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/3gpp',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp4',
  'audio/aac',
  'audio/amr',
  'application/pdf',
  'application/msword',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
]);
// Recordings made in the browser; they are converted to Ogg/Opus before sending.
const recordedAudio = new Set(['audio/webm', 'audio/mp4', 'audio/ogg']);
const aliases: Record<string, string> = { 'audio/mp3': 'audio/mpeg', 'audio/x-mpeg': 'audio/mpeg', 'audio/x-aac': 'audio/aac', 'image/jpg': 'image/jpeg' };

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  const context = await getAuthContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!(await rateLimit(`media-send:${context.workspaceId}`, 10, 60))) {
    return NextResponse.json({ error: 'Too many uploads. Wait a moment.' }, { status: 429 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Invalid upload' }, { status: 400 });
  }
  const file = form.get('file');
  const leadId = String(form.get('leadId') ?? '');
  const body = String(form.get('body') ?? '');
  const templateId = String(form.get('templateId') ?? '') || undefined;
  const clientIdempotencyKey = String(form.get('clientIdempotencyKey') ?? '');
  if (!(file instanceof File)) return NextResponse.json({ error: 'Choose a file' }, { status: 400 });
  const rawType = file.type.split(';')[0].trim().toLowerCase();
  const baseType = aliases[rawType] ?? rawType;
  const isVoice = form.get('voice') === '1';
  const convert = baseType.startsWith('audio/') && baseType !== 'audio/mpeg';
  if (isVoice ? !recordedAudio.has(baseType) : !allowedMimeTypes.has(baseType) && !convert) {
    return NextResponse.json(
      { error: 'WhatsApp accepts photos, videos, audio, PDF, Word, Excel, PowerPoint and text files. Convert other files to PDF first.' },
      { status: 415 },
    );
  }
  if (!leadId || !clientIdempotencyKey) {
    return NextResponse.json({ error: 'Missing message context' }, { status: 400 });
  }

  let buffer: Buffer<ArrayBufferLike> = Buffer.from(await file.arrayBuffer());
  let mimeType = baseType;
  let filename = file.name;
  if (isVoice || convert) {
    try {
      buffer = await convertToMp3(buffer);
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'The voice note could not be prepared' }, { status: 422 });
    }
    mimeType = 'audio/mpeg';
    filename = isVoice ? 'voice-note.mp3' : `${file.name.replace(/\.[^.]+$/, '') || 'audio'}.mp3`;
  }
  const stored = await putPrivateMedia({
    workspaceId: context.workspaceId,
    buffer,
    mimeType,
    filename,
    optimize: 'outgoing',
  });
  const mediaId = crypto.randomUUID();
  await db.insert(messageMedia).values({
    id: mediaId,
    workspaceId: context.workspaceId,
    objectKey: stored.objectKey,
    mimeType: stored.mimeType,
    mediaKind: mediaKindFor(stored.mimeType),
    filename: filename.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-100),
    sizeBytes: stored.sizeBytes,
    checksum: stored.checksum,
  });

  try {
    const result = await sendManualMessage({
      workspaceId: context.workspaceId,
      leadId,
      body,
      templateId,
      mediaId,
      clientIdempotencyKey,
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Media message could not be sent' },
      { status: 409 },
    );
  }
}
