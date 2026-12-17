import { NextResponse } from 'next/server';
import { getAuthContext } from '@/server/auth/config';

export const runtime = 'nodejs';

// The public key the browser needs to subscribe for notifications.
export async function GET() {
  const context = await getAuthContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const key = process.env.VAPID_PUBLIC_KEY;
  if (!key) return NextResponse.json({ error: 'Notifications are not set up on the server' }, { status: 503 });
  return NextResponse.json({ key });
}
