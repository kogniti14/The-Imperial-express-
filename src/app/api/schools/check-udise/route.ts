import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { isValidUdiseCode } from '@/lib/school-validation';

export const dynamic = 'force-dynamic';

/**
 * Checks 11-digit UDISE format and uniqueness against existing database records.
 * Returns boolean status only (zero PII leaked).
 * Does NOT claim official government API verification.
 */
export async function GET(req: Request) {
  const code = (new URL(req.url).searchParams.get('code') || '').trim();
  if (!isValidUdiseCode(code)) {
    return NextResponse.json({
      validFormat: false,
      exists: false,
      message: 'UDISE Code must be exactly 11 numeric digits.',
    });
  }
  const existing = await prisma.school.findFirst({
    where: { udiseCode: code },
    select: { id: true },
  });
  return NextResponse.json({
    validFormat: true,
    exists: Boolean(existing),
    message: existing
      ? 'This UDISE Code is already registered with another school account. Contact the council administrator if authorisation is required.'
      : '11-digit format valid & available (final institutional verification by council).',
  });
}
