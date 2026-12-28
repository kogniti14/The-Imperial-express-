import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { isValidIndianMobile } from '@/lib/utils';
import { ENQUIRY_CATEGORIES, generateEnquiryNumber } from '@/lib/contact-constants';
import { dispatchContactEnquiryEmails } from '@/lib/contact-emails';

const rateMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string, max = 6, windowMs = 10 * 60_000): boolean {
  const now = Date.now();
  const entry = rateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    rateMap.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= max) return false;
  entry.count += 1;
  return true;
}

const VALID_CATEGORY_KEYS = new Set<string>(ENQUIRY_CATEGORIES.map((c) => c.key));

const schema = z.object({
  name: z.string().min(2, 'Full Name is required').max(120),
  email: z.string().email('Please enter a valid email address').max(180),
  phone: z.string().refine(isValidIndianMobile, 'Please enter a valid 10-digit Indian mobile number'),
  school: z.string().max(180).optional(),
  category: z.string().min(1, 'Please select an Enquiry Category'),
  subject: z.string().min(3, 'Subject is required').max(200),
  message: z.string().min(10, 'Please provide more details in your message (min 10 characters)').max(4000),
  /** Invisible honeypot spam trap */
  website: z.string().optional(),
});

function cleanStr(val: string): string {
  return val.replace(/\u0000/g, '').trim();
}

export async function POST(req: Request) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'anon';
    if (!checkRateLimit(ip)) {
      return NextResponse.json(
        { error: 'Too many enquiries submitted from your connection. Please wait a few minutes and try again.' },
        { status: 429 }
      );
    }

    const body = await req.json();

    // Silently ignore automated spam bots filling the hidden honeypot field
    if (body?.website && String(body.website).trim().length > 0) {
      return NextResponse.json({
        success: true,
        enquiryNumber: 'IE-ENQ-RECEIVED',
        visitorEmailSent: false,
        message: 'Thank you for contacting THE IMPERIAL EXPRESS! Your enquiry has been received.',
      });
    }

    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Please complete all mandatory fields accurately.' },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const category = VALID_CATEGORY_KEYS.has(d.category) ? d.category : 'GENERAL';
    const name = cleanStr(d.name);
    const email = cleanStr(d.email).toLowerCase();
    const digits = d.phone.replace(/\D/g, '').slice(-10);
    const phone = `+91 ${digits}`;
    const subject = cleanStr(d.subject);
    const message = cleanStr(d.message);

    // Duplicate prevention within 10 minutes
    const dedupeKey = crypto
      .createHash('sha256')
      .update(`${email}|${category}|${subject.toLowerCase()}|${message.toLowerCase().slice(0, 200)}`)
      .digest('hex')
      .slice(0, 24);

    const existingDup = await prisma.contactEnquiry.findFirst({
      where: { dedupeKey, createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } },
      select: { enquiryNumber: true, id: true, visitorEmailStatus: true, adminEmailStatus: true },
    });

    if (existingDup) {
      const ref = existingDup.enquiryNumber || existingDup.id;
      return NextResponse.json({
        success: true,
        duplicatePrevented: true,
        enquiryNumber: ref,
        visitorEmailSent: existingDup.visitorEmailStatus === 'SENT',
        adminEmailStatus: existingDup.adminEmailStatus,
        visitorEmailStatus: existingDup.visitorEmailStatus,
        message: `Thank you for contacting THE IMPERIAL EXPRESS!\nYour enquiry is already registered.\nYour Enquiry ID: ${ref}`,
      });
    }

    // Generate collision-safe Enquiry ID
    let enquiryNumber = generateEnquiryNumber();
    for (let i = 0; i < 6; i++) {
      const exists = await prisma.contactEnquiry.findUnique({ where: { enquiryNumber } });
      if (!exists) break;
      enquiryNumber = generateEnquiryNumber();
    }

    // 1. SAVE TO DATABASE FIRST (never lose an enquiry if emails fail!)
    const enquiry = await prisma.contactEnquiry.create({
      data: {
        enquiryNumber,
        name,
        email,
        phone,
        school: d.school ? cleanStr(d.school) : null,
        category,
        subject,
        message,
        status: 'NEW',
        dedupeKey,
      },
    });

    // 2. DISPATCH TWO SEPARATE EMAILS (Admin info@ + Visitor Acknowledgement)
    const emailResults = await dispatchContactEnquiryEmails(enquiry.id);
    const visitorSent = emailResults?.visitor?.status === 'SENT';
    const adminSent = emailResults?.admin?.status === 'SENT';

    // 3. HONEST SUCCESS MESSAGE — only claim email was sent when provider confirms SENT!
    const confirmationText = [
      'Thank you for contacting THE IMPERIAL EXPRESS!',
      'Your enquiry has been successfully registered. Our team will review your message and contact you shortly.',
      `Your Enquiry ID: ${enquiryNumber}`,
      visitorSent
        ? 'A confirmation email has been sent to your registered email address.'
        : 'Your enquiry is safely saved in our system. Automated confirmation email delivery is currently pending mail-server confirmation.',
    ].join('\n');

    return NextResponse.json({
      success: true,
      id: enquiry.id,
      enquiryNumber,
      visitorEmailSent: visitorSent,
      adminEmailSent: adminSent,
      emailDelivery: {
        admin: emailResults?.admin?.status || 'PENDING',
        visitor: emailResults?.visitor?.status || 'PENDING',
      },
      message: confirmationText,
    });
  } catch (err) {
    console.error('[api/contact] Error:', err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: 'Unable to submit your enquiry right now. Please try again shortly.' },
      { status: 500 }
    );
  }
}
