import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q') || '').trim();

    if (q.length < 2) {
      const top = await prisma.school.findMany({
        where: { status: 'APPROVED' },
        select: {
          id: true,
          schoolCode: true,
          schoolName: true,
          schoolBoard: true,
          schoolAddress: true,
          city: true,
          district: true,
          state: true,
          pinCode: true,
        },
        orderBy: { schoolName: 'asc' },
        take: 15,
      });
      return NextResponse.json({ schools: top });
    }

    const schools = await prisma.school.findMany({
      where: {
        status: 'APPROVED',
        OR: [
          { schoolCode: { contains: q } },
          { schoolName: { contains: q } },
          { city: { contains: q } },
        ],
      },
      select: {
        id: true,
        schoolCode: true,
        schoolName: true,
        schoolBoard: true,
        schoolAddress: true,
        city: true,
        district: true,
        state: true,
        pinCode: true,
      },
      orderBy: { schoolName: 'asc' },
      take: 20,
    });

    return NextResponse.json({ schools });
  } catch {
    return NextResponse.json({ error: 'Unable to search schools.' }, { status: 500 });
  }
}
