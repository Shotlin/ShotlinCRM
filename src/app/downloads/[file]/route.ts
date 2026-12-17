import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Public demo apps that customers install from a link. Only these names are ever served.
const files = new Set(['FullMart-demo.apk', 'ApnaDhaba-restaurant.apk']);
const folder = () => process.env.DOWNLOADS_DIR || '/opt/shotlin-crm/downloads';

export async function GET(_request: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!files.has(file)) return new NextResponse('Not found', { status: 404 });
  const location = path.join(folder(), file);
  const info = await stat(location).catch(() => null);
  if (!info) return new NextResponse('Not found', { status: 404 });
  return new NextResponse(Readable.toWeb(createReadStream(location)) as ReadableStream, {
    headers: {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Length': String(info.size),
      'Content-Disposition': `attachment; filename="${file}"`,
      'Cache-Control': 'public, max-age=300',
    },
  });
}
