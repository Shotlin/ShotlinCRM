import { NextResponse } from 'next/server';
import { workspaces, dealDocuments, messages, ownerUpdates, automationCosts } from '@/server/db/schema';
import { db } from '@/server/db/client';
import { getPublisher } from '@/server/realtime';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    // A ping alone cannot detect a deployment with unapplied CRM migrations.
    await Promise.all([
      db.select().from(workspaces).limit(0),
      db.select().from(dealDocuments).limit(0),
      db.select().from(messages).limit(0),
      db.select().from(ownerUpdates).limit(0),
      db.select().from(automationCosts).limit(0),
      getPublisher().ping(),
    ]);
    return NextResponse.json({ ok: true, database: 'ready', redis: 'ready' });
  } catch {
    return NextResponse.json({ ok: false, database: 'unavailable', redis: 'unavailable' }, { status: 503 });
  }
}
