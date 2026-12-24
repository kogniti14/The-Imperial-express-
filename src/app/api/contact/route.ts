import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';

const schema = z.object({
  name: z.string().min(2, 'Name is required'),
  email: z.string().email('Valid email is required'),
  phone: z.string().optional(),
  school: z.string().optional(),
  subject: z.string().min(3, 'Subject is required'),
  message: z.string().min(8, 'Please provide more details in your message'),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid form input' }, { status: 400 });
    }
    const enquiry = await prisma.contactEnquiry.create({
      data: {
        name: parsed.data.name.trim(),
        email: parsed.data.email.trim().toLowerCase(),
        phone: parsed.data.phone?.trim() || null,
        school: parsed.data.school?.trim() || null,
        subject: parsed.data.subject.trim(),
        message: parsed.data.message.trim(),
      },
    });
    return NextResponse.json({ success: true, id: enquiry.id, message: 'Thank you! Your enquiry has been recorded. Our academic desk will respond shortly.' });
  } catch {
    return NextResponse.json({ error: 'Unable to submit enquiry.' }, { status: 500 });
  }
}
