import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { formatAdsTxtLine } from '@/lib/adsense';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const config = await prisma.adSenseConfig.findUnique({ where: { id: 'default' } });
    const content =
      config?.adsTxtContent?.trim() ||
      formatAdsTxtLine(config?.publisherId) ||
      '# THE IMPERIAL EXPRESS - Google AdSense ads.txt not yet configured in Super Admin > Monetization.';

    return new NextResponse(`${content}\n`, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      },
    });
  } catch {
    return new NextResponse('# ads.txt temporarily unavailable\n', {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}
