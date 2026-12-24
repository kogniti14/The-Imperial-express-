import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { hashPassword, writeAuditLog } from '@/lib/auth';
import { generateSchoolCode, isValidIndianMobile } from '@/lib/utils';
import { sendEmailNotification } from '@/lib/notifications';

const schema = z.object({
  schoolName: z.string().min(3, 'School name is required'),
  schoolCode: z.string().optional(),
  principalName: z.string().min(2, 'Principal name is required'),
  coordinatorName: z.string().min(2, 'Coordinator name is required'),
  schoolEmail: z.string().email('Enter a valid school email address'),
  schoolContactNumber: z.string().refine(isValidIndianMobile, 'Enter a valid 10-digit contact number'),
  schoolAddress: z.string().min(5, 'Full school address is required'),
  city: z.string().min(2, 'City is required'),
  district: z.string().min(2, 'District is required'),
  state: z.string().min(2, 'State is required'),
  pinCode: z.string().regex(/^\d{6}$/, 'Enter a valid 6-digit PIN code'),
  schoolWebsite: z.string().optional(),
  schoolBoard: z.string().min(2, 'Select school board'),
  totalStudentStrength: z.coerce.number().int().min(10, 'Enter valid total student strength'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Validation failed' }, { status: 400 });
    }
    const d = parsed.data;
    const email = d.schoolEmail.trim().toLowerCase();

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return NextResponse.json({ error: 'An account with this school email already exists.' }, { status: 409 });
    }

    // Always auto-generate a guaranteed-unique School Code
    let finalCode = generateSchoolCode(d.state);
    for (let attempt = 0; attempt < 10; attempt++) {
      const exists = await prisma.school.findUnique({ where: { schoolCode: finalCode } });
      if (!exists) break;
      finalCode = generateSchoolCode(d.state);
    }

    const user = await prisma.user.create({
      data: {
        email,
        mobile: d.schoolContactNumber.replace(/\D/g, '').slice(-10),
        passwordHash: await hashPassword(d.password),
        name: d.coordinatorName.trim(),
        role: 'SCHOOL_COORDINATOR',
      },
    });

    const school = await prisma.school.create({
      data: {
        userId: user.id,
        schoolCode: finalCode,
        schoolName: d.schoolName.trim(),
        principalName: d.principalName.trim(),
        schoolEmail: email,
        schoolContactNumber: d.schoolContactNumber.replace(/\D/g, '').slice(-10),
        schoolAddress: d.schoolAddress.trim(),
        city: d.city.trim(),
        district: d.district.trim(),
        state: d.state,
        pinCode: d.pinCode,
        schoolWebsite: d.schoolWebsite?.trim() || null,
        schoolBoard: d.schoolBoard,
        totalStudentStrength: d.totalStudentStrength,
        status: 'PENDING',
      },
    });

    await writeAuditLog({
      userId: user.id,
      action: 'SCHOOL_REGISTRATION_SUBMITTED',
      entity: 'School',
      entityId: school.id,
      details: { schoolCode: finalCode, schoolName: school.schoolName },
    });

    const appUrl = process.env.APP_URL || new URL(req.url).origin;
    const emailResult = await sendEmailNotification({
      to: email,
      subject: `School Registration Received – ${finalCode} | THE IMPERIAL EXPRESS`,
      message: [
        `Dear ${d.coordinatorName} / ${d.principalName},`,
        '',
        `Thank you for registering your institution with THE IMPERIAL EXPRESS. Below is a complete summary of your submitted application:`,
        '',
        `--------------------------------------------------`,
        `Unique School Code    : ${finalCode}`,
        `School Name           : ${school.schoolName}`,
        `Principal Name        : ${school.principalName}`,
        `Coordinator Name      : ${d.coordinatorName}`,
        `Official School Email : ${school.schoolEmail}`,
        `Contact Number        : ${school.schoolContactNumber}`,
        `Board / Affiliation   : ${school.schoolBoard}`,
        `Total Student Strength: ${school.totalStudentStrength}`,
        `Full Address          : ${school.schoolAddress}, ${school.city}, ${school.district}, ${school.state} - ${school.pinCode}`,
        `Website               : ${school.schoolWebsite || 'N/A'}`,
        `Account Status        : PENDING SUPER ADMIN APPROVAL`,
        `--------------------------------------------------`,
        '',
        `IMPORTANT: Your School Portal login will remain locked until the Super Admin verifies and approves your application. You will receive a separate confirmation email as soon as your account is approved.`,
        '',
        `Portal Login (after approval): ${appUrl}/login/school`,
        `For queries, reply or write to info@theimperialexpress.com.`,
        '',
        `Warm regards,`,
        `THE IMPERIAL EXPRESS – Assessment Council`,
      ].join('\n'),
    });

    return NextResponse.json({
      success: true,
      emailStatus: emailResult.status,
      school: {
        id: school.id,
        schoolCode: school.schoolCode,
        schoolName: school.schoolName,
        schoolEmail: school.schoolEmail,
        status: school.status,
      },
    });
  } catch (err) {
    console.error('School register error:', err);
    return NextResponse.json({ error: 'Unable to complete school registration.' }, { status: 500 });
  }
}
