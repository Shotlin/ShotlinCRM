import { timingSafeEqual } from 'node:crypto';
import { and, eq, gte } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { db } from '@/server/db/client';
import { leadAttributions, leads } from '@/server/db/schema';
import { rateLimit } from '@/server/http/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const same = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

// Read-only counts for the Instagram DM agent (opsMedia): which "[IG-XXXX]" codes arrived on WhatsApp.
// Needs IG_STATS_SECRET as a Bearer token; without the secret set, the route is closed.
export async function GET(request: NextRequest) {
  const secret = process.env.IG_STATS_SECRET;
  const given = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!(await rateLimit('ig-stats', 60, 60))) return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  if (!secret || secret.length < 24 || !same(given, secret)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const days = Math.min(90, Math.max(1, Number(request.nextUrl.searchParams.get('days') ?? 30) || 30));
  const since = new Date(Date.now() - days * 86_400_000);
  const rows = await db
    .select({ code: leadAttributions.clickId, at: leadAttributions.createdAt, status: leads.status, clientId: leads.clientId })
    .from(leadAttributions)
    .innerJoin(leads, eq(leads.id, leadAttributions.leadId))
    .where(and(eq(leadAttributions.campaignName, 'Instagram DM agent'), gte(leadAttributions.createdAt, since)));
  const perDay = new Map<string, number>();
  for (const row of rows) {
    const day = row.at.toISOString().slice(0, 10);
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
  }
  return NextResponse.json({
    days,
    arrivedOnWhatsapp: rows.length,
    becameClients: rows.filter((row) => row.clientId).length,
    // Codes only: no names, phones or messages leave the CRM.
    codes: rows.map((row) => ({ code: row.code, arrivedAt: row.at.toISOString(), status: row.status })),
    perDay: [...perDay].sort().map(([day, count]) => ({ day, count })),
  });
}
