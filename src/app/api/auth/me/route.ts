import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import prisma from '@/lib/prisma';

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ authenticated: false, user: null });
  }
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      name: true,
      email: true,
      mobile: true,
      role: true,
      studentProfile: { select: { id: true, studentUid: true, currentClass: true, schoolName: true } },
      school: { select: { id: true, schoolCode: true, schoolName: true, status: true } },
    },
  });
  if (!user) return NextResponse.json({ authenticated: false, user: null });
  return NextResponse.json({ authenticated: true, user });
}
