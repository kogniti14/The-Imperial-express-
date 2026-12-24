import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { getSession, requireAuth } from '@/lib/auth';
import { generateTicketNumber } from '@/lib/utils';

const createSchema = z.object({
  name: z.string().min(2).optional(),
  email: z.string().email().optional(),
  category: z.string().default('GENERAL'),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  subject: z.string().min(3, 'Subject is required'),
  message: z.string().min(5, 'Describe your question or issue'),
});

export async function GET() {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const isAdmin = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'].includes(session.role);
  const tickets = await prisma.supportTicket.findMany({
    where: isAdmin ? {} : { userId: session.userId },
    include: { replies: { orderBy: { createdAt: 'asc' } } },
    orderBy: { updatedAt: 'desc' },
  });
  return NextResponse.json({ tickets });
}

export async function POST(req: Request) {
  try {
    const session = await getSession();
    const body = await req.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid ticket details' }, { status: 400 });
    }

    const name = session?.name || parsed.data.name;
    const email = session?.email || parsed.data.email;
    if (!name || !email) {
      return NextResponse.json({ error: 'Name and email are required to create a support ticket.' }, { status: 400 });
    }

    const ticket = await prisma.supportTicket.create({
      data: {
        ticketNumber: generateTicketNumber(),
        userId: session?.userId || null,
        role: session?.role || 'PUBLIC',
        name,
        email,
        category: parsed.data.category,
        priority: parsed.data.priority,
        subject: parsed.data.subject.trim(),
        message: parsed.data.message.trim(),
        status: 'OPEN',
      },
    });
    return NextResponse.json({ success: true, ticket });
  } catch {
    return NextResponse.json({ error: 'Unable to create support ticket.' }, { status: 500 });
  }
}
