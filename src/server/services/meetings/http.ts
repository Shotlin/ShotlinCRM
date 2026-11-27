import { NextResponse } from 'next/server';
import { getAuthContext } from '../../auth/config';
import { MeetingError } from './realtimekit';

export function meetJson(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function requireHost() {
  const auth = await getAuthContext();
  if (!auth) throw new MeetingError('Sign in to Shotlin CRM to host meetings.', 401);
  if (auth.role !== 'owner') throw new MeetingError('Only workspace owners can manage meetings.', 403);
  return auth;
}

export function meetingFailure(error: unknown) {
  if (error instanceof MeetingError) return meetJson({ error: error.message }, error.status);
  console.error('Shotlin Meet operation failed', error instanceof Error ? error.name : 'Unknown error');
  return meetJson({ error: 'Shotlin Meet could not complete the request.' }, 500);
}
