import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db/client';
import { activityEvents, clients } from '@/server/db/schema';
import { publishChange } from '@/server/realtime';
import { encryptSecret } from '@/server/security/envelope';

const quoteSchema = z.object({
  quoteNumber: z.string().regex(/^FM-[A-F0-9]{12}$/),
  name: z.string().min(1).max(100),
  company: z.string().max(40),
  address: z.string().max(240).optional(),
  requirements: z.object({
    modules: z.array(z.string().max(80)).max(12),
    services: z.array(z.string().max(80)).max(50),
    extras: z.array(z.string().max(80)).max(50),
    ideas: z.array(z.string().max(300)).max(8),
    designCode: z.string().max(40),
    design: z.object({ layout: z.string(), colour: z.string(), sections: z.array(z.string()) }),
    rateCard: z.string().max(40),
    lines: z.array(z.object({
      id: z.string(), name: z.string(), monthly: z.number().int().nonnegative(), purchase: z.number().int().nonnegative(),
    })).max(100),
    totals: z.object({ monthly: z.number().int().nonnegative(), purchase: z.number().int().nonnegative() }),
    demoPrices: z.boolean(),
    config: z.record(z.string(), z.unknown()),
  }).optional(),
  pdfDocument: z.string().max(100_000).regex(/^JVBERi0[A-Za-z0-9+/]*={0,2}$/).optional(),
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/),
  plan: z.enum(['monthly', 'purchase']),
  total: z.number().int().nonnegative().max(10_000_000),
  createdAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  demo: z.string().url().max(250),
  pdf: z.string().url().max(250),
  apk: z.string().url().max(250).nullable(),
  demoPassword: z.string().regex(/^[A-Za-z0-9_-]{16}$/).optional(),
});

const hash = (value: string) => createHash('sha256').update(value).digest();

export async function POST(request: Request) {
  const token = process.env.FULLMART_CRM_TOKEN;
  const workspaceId = process.env.FULLMART_CRM_WORKSPACE_ID;
  if (!token || token.length < 32 || !workspaceId) return new NextResponse(null, { status: 503 });
  if (!timingSafeEqual(hash(request.headers.get('authorization') ?? ''), hash(`Bearer ${token}`))) {
    return new NextResponse(null, { status: 401 });
  }
  const body = await request.text();
  if (Buffer.byteLength(body) > 230_000) return new NextResponse(null, { status: 413 });
  let parsed: ReturnType<typeof quoteSchema.safeParse>;
  try { parsed = quoteSchema.safeParse(JSON.parse(body)); } catch { return new NextResponse(null, { status: 400 }); }
  if (!parsed.success) return new NextResponse(null, { status: 422 });

  const quote = parsed.data;
  const publicOrigin = new URL(process.env.FULLMART_PUBLIC_ORIGIN || 'https://shotlin.in').origin;
  const safeLink = (value: string, path: RegExp) => {
    const url = new URL(value);
    return url.origin === publicOrigin && !url.username && !url.password && !url.hash && path.test(url.pathname + url.search);
  };
  if (!safeLink(quote.demo, /^\/fullmart\/demo\/(?:[a-z0-9-]+\/|\?id=[a-f0-9]{48})$/) ||
      !safeLink(quote.pdf, /^\/api\/fullmart\/quotes\?pdf=[a-f0-9]{48}$/) ||
      (quote.apk && !safeLink(quote.apk, /^\/api\/fullmart\/quotes\?apk=[a-f0-9]{48}$/))) {
    return new NextResponse(null, { status: 422 });
  }

  const canonicalPhone = quote.phone.slice(1);
  const phoneChoices = canonicalPhone.startsWith('91') && canonicalPhone.length === 12
    ? [canonicalPhone, '00' + canonicalPhone, canonicalPhone.slice(2), '0' + canonicalPhone.slice(2)]
    : [canonicalPhone, '00' + canonicalPhone];
  const eventId = 'fullmart-' + hash(JSON.stringify([workspaceId, quote.quoteNumber])).toString('hex');
  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${workspaceId}), hashtext(${quote.phone}))`);
    const [existing] = await tx.select({ clientId: activityEvents.entityId }).from(activityEvents).where(eq(activityEvents.id, eventId));
    if (existing) return existing.clientId;
    const matches = await tx.select().from(clients).where(and(
      eq(clients.workspaceId, workspaceId),
      sql`regexp_replace(${clients.phone}, '[^0-9]', '', 'g') in (${sql.join(phoneChoices.map(phone => sql`${phone}`), sql`, `)})`,
    ));
    const matchingCompany = matches.filter((client) => client.company.trim().toLowerCase() === quote.company.toLowerCase());
    if (matches.length > 1 && matchingCompany.length !== 1) return null;
    const client = matchingCompany[0] ?? matches[0];
    const clientId = client?.id ?? randomUUID();
    if (client) {
      // The submission owns its own contact snapshot. Fill gaps in the existing CRM record.
      await tx.update(clients).set({
        name: client.name.trim() || quote.name,
        company: client.company.trim() || quote.company,
        phone: quote.phone,
      }).where(and(eq(clients.id, clientId), eq(clients.workspaceId, workspaceId)));
    } else {
      await tx.insert(clients).values({ id: clientId, workspaceId, name: quote.name, company: quote.company, phone: quote.phone });
    }
    const { demoPassword, ...metadata } = quote;
    await tx.insert(activityEvents).values({
      id: eventId, workspaceId, entityType: 'client', entityId: clientId, action: 'fullmart.estimate',
      createdAt: new Date(quote.createdAt),
      metadata: { ...metadata, encryptedPassword: demoPassword ? encryptSecret(demoPassword) : null },
    });
    return clientId;
  });
  if (!result) return NextResponse.json({ error: 'Multiple client records match this WhatsApp number' }, { status: 409 });
  void publishChange(workspaceId, 'crm.updated', result).catch(() => undefined);
  return NextResponse.json({ clientId: result });
}
