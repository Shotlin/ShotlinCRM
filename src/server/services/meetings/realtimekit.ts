import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { BucketConfig } from '../../storage';

export class MeetingError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export function meetingConfigured() {
  const { REALTIMEKIT_ACCOUNT_ID, REALTIMEKIT_APP_ID, REALTIMEKIT_API_TOKEN, REALTIMEKIT_HOST_PRESET,
    REALTIMEKIT_GUEST_PRESET, REALTIMEKIT_WEBHOOK_PUBLIC_KEY, MEET_R2_BUCKET, MEET_R2_ACCESS_KEY,
    MEET_R2_SECRET_KEY } = process.env;
  return Boolean(REALTIMEKIT_ACCOUNT_ID && REALTIMEKIT_APP_ID && REALTIMEKIT_API_TOKEN
    && REALTIMEKIT_HOST_PRESET && REALTIMEKIT_GUEST_PRESET && REALTIMEKIT_HOST_PRESET !== REALTIMEKIT_GUEST_PRESET
    && REALTIMEKIT_WEBHOOK_PUBLIC_KEY && MEET_R2_BUCKET && MEET_R2_ACCESS_KEY && MEET_R2_SECRET_KEY);
}

export function meetingBucket(): BucketConfig {
  const account = process.env.REALTIMEKIT_ACCOUNT_ID;
  const bucket = process.env.MEET_R2_BUCKET;
  const accessKeyId = process.env.MEET_R2_ACCESS_KEY;
  const secretAccessKey = process.env.MEET_R2_SECRET_KEY;
  if (!account || !bucket || !accessKeyId || !secretAccessKey) {
    throw new MeetingError('Meeting recording storage is not configured.', 503);
  }
  return {
    provider: 'r2', endpoint: `https://${account}.r2.cloudflarestorage.com`,
    region: 'auto', bucket, accessKeyId, secretAccessKey, forcePathStyle: true,
  };
}

async function call<T>(
  path: string,
  data: z.ZodType<T>,
  options: { method?: string; body?: unknown; allowMissing?: boolean } = {},
) {
  if (!meetingConfigured()) throw new MeetingError('Shotlin Meet is not configured.', 503);
  const { REALTIMEKIT_ACCOUNT_ID, REALTIMEKIT_APP_ID, REALTIMEKIT_API_TOKEN } = process.env;
  const base = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(REALTIMEKIT_ACCOUNT_ID!)}/realtime/kit/${encodeURIComponent(REALTIMEKIT_APP_ID!)}`;
  let response: Response;
  try {
    response = await fetch(base + path, {
      method: options.method ?? 'GET',
      headers: { Authorization: `Bearer ${REALTIMEKIT_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    });
  } catch {
    throw new MeetingError('The meeting service could not be reached. Try again.', 502);
  }
  if (response.status === 404 && options.allowMissing) return null;
  if (!response.ok) throw new MeetingError('The meeting service rejected the request. Try again.', 502);
  if (response.status === 204) return null;
  const result = z.object({ success: z.literal(true), data: data.nullish() })
    .safeParse(await response.json().catch(() => null));
  if (!result.success) throw new MeetingError('The meeting service returned an unexpected response.', 502);
  return result.data.data ?? null;
}

const idResponse = z.object({ id: z.uuid() });
const recordingResponse = idResponse.extend({ status: z.string() });

export async function createRoom(title: string) {
  const room = await call('/meetings', idResponse, {
    method: 'POST',
    body: { title, record_on_start: false, persist_chat: false, transcribe_on_end: false, summarize_on_end: false },
  });
  if (!room) throw new MeetingError('The call room could not be created.', 502);
  return room.id;
}

export async function participantToken(roomId: string, name: string, role: 'host' | 'guest', expiresAt: Date) {
  const participant = await call(`/meetings/${roomId}/participants`, z.object({ token: z.string().min(1) }), {
    method: 'POST',
    body: {
      name,
      preset_name: role === 'host' ? process.env.REALTIMEKIT_HOST_PRESET : process.env.REALTIMEKIT_GUEST_PRESET,
      custom_participant_id: randomUUID(),
      token: { expires_on: expiresAt.toISOString() },
    },
  });
  if (!participant) throw new MeetingError('The call access token could not be created.', 502);
  return participant.token;
}

export function activeRecording(roomId: string) {
  return call(`/recordings/active-recording/${roomId}`, recordingResponse, { allowMissing: true });
}

export async function startRecording(roomId: string, prefix: string) {
  const active = await activeRecording(roomId);
  if (active) return active;
  const recording = await call('/recordings', recordingResponse, {
    method: 'POST',
    body: {
      meeting_id: roomId,
      file_name_prefix: prefix,
      realtimekit_bucket_config: { enabled: false },
      video_config: { width: 1920, height: 1080, codec: 'H264' },
      audio_config: { codec: 'AAC', export_file: false },
    },
  });
  if (!recording) throw new MeetingError('The recording could not be started.', 502);
  return recording;
}

export async function deactivateRoom(roomId: string) {
  await call(`/meetings/${roomId}`, z.unknown(), { method: 'PATCH', body: { status: 'INACTIVE' } });
}

export async function endRoom(roomId: string) {
  await deactivateRoom(roomId);
  await call(`/meetings/${roomId}/active-session/kick-all`, z.unknown(), { method: 'POST', allowMissing: true });
}
