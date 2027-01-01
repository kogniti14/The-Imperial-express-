import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { hashPassword, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import { CURRENT_POLICY_VERSION, POLICY_VALIDATION_ERROR } from '@/lib/policy-constants';
import { generateSchoolCode, isValidIndianMobile } from '@/lib/utils';
import { sendEmailNotification } from '@/lib/notifications';
import {
  isValidUdiseCode,
  decodeBinaryDataUri,
  SCHOOL_PHOTO_SLOTS,
  SCHOOL_DOC_SLOTS,
  REQUIRED_PHOTO_KEYS,
  REQUIRED_DOC_KEYS,
} from '@/lib/school-validation';
import { validateSchoolLogoDataUri, SCHOOL_LOGO_MANDATORY_MESSAGE } from '@/lib/school-branding';

const schema = z.object({
  // Official School Information (20 mandatory fields)
  schoolName: z.string().min(3, 'School name is required'),
  udiseCode: z.string().refine(isValidUdiseCode, 'UDISE Code must be exactly 11 numeric digits.'),
  registrationCode: z.string().min(3, 'School Registration Code / Recognition Number is required'),
  schoolCategory: z.enum(['Government', 'Private', 'Government Aided', 'Other']),
  managementType: z.string().min(2, 'Select School Management Type'),
  schoolBoard: z.string().min(2, 'Select School Board'),
  affiliationNumber: z.string().optional().default(''),
  yearEstablished: z.coerce
    .number()
    .int()
    .min(1800, 'Enter a valid year of establishment')
    .max(new Date().getFullYear(), 'Year of establishment cannot be in the future'),
  schoolAddress: z.string().min(5, 'Full school address is required'),
  city: z.string().min(2, 'City/Town is required'),
  district: z.string().min(2, 'District is required'),
  block: z.string().min(2, 'Block is required'),
  state: z.string().min(2, 'State is required'),
  pinCode: z.string().regex(/^\d{6}$/, 'Enter a valid 6-digit PIN code'),
  schoolEmail: z.string().email('Enter a valid official school email address'),
  schoolContactNumber: z.string().refine(isValidIndianMobile, 'Enter a valid 10-digit school contact number'),
  principalName: z.string().min(2, 'Principal / Headmaster name is required'),
  principalContact: z.string().refine(isValidIndianMobile, 'Enter a valid 10-digit Principal contact number'),
  coordinatorName: z.string().min(2, 'Authorised School Coordinator name is required'),
  coordinatorEmail: z.string().email('Enter a valid Coordinator email address'),
  coordinatorContact: z.string().refine(isValidIndianMobile, 'Enter a valid 10-digit Coordinator contact number'),
  schoolWebsite: z.string().optional().default(''),
  totalStudentStrength: z.coerce.number().int().min(10, 'Enter valid total student strength'),
  password: z.string().min(6, 'Password must be at least 6 characters'),

  // Official School Logo (MANDATORY — validated PNG/JPG, enters PENDING for Super Admin approval)
  logoDataUri: z.string().min(1, SCHOOL_LOGO_MANDATORY_MESSAGE),

  // Mandatory Policy Acceptance (never bypassed!)
  policyAccepted: z.literal(true, { message: POLICY_VALIDATION_ERROR }),
  policyVersion: z.string().optional(),

  // Infrastructure Photographs & Verification Documents
  photos: z.record(z.string(), z.string()).optional().default({}),
  documents: z
    .record(
      z.string(),
      z.object({
        fileName: z.string().min(1),
        dataUri: z.string().min(1),
      })
    )
    .optional()
    .default({}),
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
    const coordEmail = d.coordinatorEmail.trim().toLowerCase();
    const udise = d.udiseCode.trim();

    // 1. Prevent duplicate account email
    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return NextResponse.json({ error: 'An account with this official school email already exists.' }, { status: 409 });
    }

    // 2. Prevent duplicate UDISE Code
    const dupUdise = await prisma.school.findFirst({ where: { udiseCode: udise }, select: { id: true } });
    if (dupUdise) {
      return NextResponse.json(
        { error: 'This 11-digit UDISE Code is already registered with another school. Contact info@theimperialexpress.com if authorisation is required.' },
        { status: 409 }
      );
    }

    // 3. Validate mandatory infrastructure photographs (Front View, Entrance, Classroom 1 & 2)
    const validatedPhotos: Array<{ category: string; label: string; fileData: string; mimeType: string; sizeBytes: number }> = [];
    for (const key of REQUIRED_PHOTO_KEYS) {
      if (!d.photos?.[key]) {
        const meta = SCHOOL_PHOTO_SLOTS.find((s) => s.key === key);
        return NextResponse.json({ error: `${meta?.label || key} photograph is mandatory.` }, { status: 400 });
      }
    }
    for (const slot of SCHOOL_PHOTO_SLOTS) {
      const raw = d.photos?.[slot.key];
      if (!raw) continue;
      const dec = decodeBinaryDataUri(raw, false);
      if (!dec) {
        return NextResponse.json(
          { error: `Invalid or oversized photograph for "${slot.label}". Upload JPG, JPEG, PNG, or WEBP (max 5 MB).` },
          { status: 400 }
        );
      }
      validatedPhotos.push({
        category: slot.key,
        label: slot.label,
        fileData: raw.trim(),
        mimeType: dec.mime,
        sizeBytes: dec.buffer.length,
      });
    }

    // 4. Validate mandatory verification documents
    const validatedDocs: Array<{ docType: string; label: string; fileName: string; fileData: string; mimeType: string; sizeBytes: number }> = [];
    for (const key of REQUIRED_DOC_KEYS) {
      if (!d.documents?.[key]?.dataUri) {
        const meta = SCHOOL_DOC_SLOTS.find((s) => s.key === key);
        return NextResponse.json({ error: `${meta?.label || key} is mandatory.` }, { status: 400 });
      }
    }
    for (const slot of SCHOOL_DOC_SLOTS) {
      const doc = d.documents?.[slot.key];
      if (!doc?.dataUri) continue;
      const dec = decodeBinaryDataUri(doc.dataUri, true);
      if (!dec) {
        return NextResponse.json(
          { error: `Invalid or oversized document for "${slot.label}". Upload PDF, JPG, PNG, or WEBP (max 5 MB).` },
          { status: 400 }
        );
      }
      validatedDocs.push({
        docType: slot.key,
        label: slot.label,
        fileName: doc.fileName.slice(0, 120),
        fileData: doc.dataUri.trim(),
        mimeType: dec.mime,
        sizeBytes: dec.buffer.length,
      });
    }

    // 4b. Validate MANDATORY official school logo (PNG/JPG only, max 3 MB; enters PENDING for verification)
    if (d.policyVersion && d.policyVersion !== CURRENT_POLICY_VERSION) {
      return NextResponse.json(
        { error: `Our policies were updated to v${CURRENT_POLICY_VERSION}. Please review and accept the latest policies before submitting.` },
        { status: 400 }
      );
    }
    if (!d.logoDataUri || !d.logoDataUri.trim()) {
      return NextResponse.json({ error: SCHOOL_LOGO_MANDATORY_MESSAGE }, { status: 400 });
    }
    const logoRes = validateSchoolLogoDataUri(d.logoDataUri);
    if (!logoRes.ok) {
      return NextResponse.json({ error: logoRes.error }, { status: 400 });
    }
    const validatedLogo = {
      normalizedDataUri: logoRes.normalizedDataUri,
      mime: logoRes.mime,
      sizeBytes: logoRes.buffer.length,
      sha256: logoRes.sha256,
    };

    // 5. Generate guaranteed-unique School Code
    let finalCode = generateSchoolCode(d.state);
    for (let attempt = 0; attempt < 10; attempt++) {
      const exists = await prisma.school.findUnique({ where: { schoolCode: finalCode } });
      if (!exists) break;
      finalCode = generateSchoolCode(d.state);
    }

    const user = await prisma.user.create({
      data: {
        email,
        mobile: d.coordinatorContact.replace(/\D/g, '').slice(-10),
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
        udiseCode: udise,
        registrationCode: d.registrationCode.trim(),
        schoolCategory: d.schoolCategory,
        managementType: d.managementType.trim(),
        affiliationNumber: d.affiliationNumber?.trim() || null,
        yearEstablished: d.yearEstablished,
        principalName: d.principalName.trim(),
        principalContact: d.principalContact.replace(/\D/g, '').slice(-10),
        coordinatorName: d.coordinatorName.trim(),
        coordinatorEmail: coordEmail,
        coordinatorContact: d.coordinatorContact.replace(/\D/g, '').slice(-10),
        schoolEmail: email,
        schoolContactNumber: d.schoolContactNumber.replace(/\D/g, '').slice(-10),
        schoolAddress: d.schoolAddress.trim(),
        city: d.city.trim(),
        district: d.district.trim(),
        block: d.block.trim(),
        state: d.state,
        pinCode: d.pinCode,
        schoolWebsite: d.schoolWebsite?.trim() || null,
        schoolBoard: d.schoolBoard,
        totalStudentStrength: d.totalStudentStrength,
        status: 'PENDING',
        logoData: validatedLogo.normalizedDataUri,
        logoMimeType: validatedLogo.mime,
        logoSizeBytes: validatedLogo.sizeBytes,
        logoStatus: 'PENDING',
        logoUploadedAt: new Date(),
        logoVersion: 1,
        logoHistory: {
          create: {
            version: 1,
            logoData: validatedLogo.normalizedDataUri,
            mimeType: validatedLogo.mime,
            sizeBytes: validatedLogo.sizeBytes,
            sha256: validatedLogo.sha256,
            status: 'UPLOADED',
            reason: 'Submitted during school registration (mandatory logo)',
            actorId: user.id,
            actorName: d.coordinatorName.trim(),
          },
        },
        photos: { create: validatedPhotos },
        documents: { create: validatedDocs },
        verificationHistory: {
          create: {
            previousStatus: null,
            newStatus: 'PENDING',
            remarks: `Submitted with ${validatedPhotos.length} infrastructure photos & ${validatedDocs.length} verification documents.`,
            actorId: user.id,
            actorName: d.coordinatorName.trim(),
          },
        },
      },
    });

    await prisma.policyAcceptance.create({
      data: {
        registrationType: 'SCHOOL',
        accepted: true,
        policyVersion: CURRENT_POLICY_VERSION,
        schoolId: school.id,
        schoolCode: finalCode,
        userId: user.id,
        applicantEmail: email,
        ipAddress: getClientIp(req),
        userAgent: getUserAgent(req).slice(0, 300),
      },
    });

    await writeAuditLog({
      userId: user.id,
      action: 'SCHOOL_REGISTRATION_SUBMITTED',
      entity: 'School',
      entityId: school.id,
      details: {
        schoolCode: finalCode,
        schoolName: school.schoolName,
        udiseCode: udise,
        registrationCode: school.registrationCode,
        photosCount: validatedPhotos.length,
        docsCount: validatedDocs.length,
        policyVersion: CURRENT_POLICY_VERSION,
      },
    });

    const appUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://theimperialexpress.com').replace(/\/+$/, '');
    const emailResult = await sendEmailNotification({
      to: email,
      templateCode: 'SCHOOL_ACCOUNT_CREATED',
      eventType: 'SCHOOL_ACCOUNT_CREATED',
      userType: 'SCHOOL',
      relatedEntity: 'School',
      relatedId: finalCode,
      dedupeKey: `school-account-created:${school.id}`,
      subject: 'Your School Account Has Been Successfully Created – THE IMPERIAL EXPRESS',
      message: [
        `Dear ${d.coordinatorName} / ${d.principalName},`,
        '',
        `Thank you for registering ${school.schoolName} with THE IMPERIAL EXPRESS.`,
        `Unique School Code    : ${finalCode}`,
        `UDISE Code            : ${udise} (11-digit format validated; pending council review)`,
        `Registration Code     : ${school.registrationCode}`,
        `Category / Management : ${school.schoolCategory} / ${school.managementType}`,
        `Board / Affiliation   : ${school.schoolBoard}${school.affiliationNumber ? ` (${school.affiliationNumber})` : ''}`,
        `Address               : ${school.schoolAddress}, Block ${school.block}, ${school.city}, ${school.district}, ${school.state} - ${school.pinCode}`,
        `Photos Uploaded       : ${validatedPhotos.length}`,
        `Documents Uploaded    : ${validatedDocs.length}`,
        `Status                : PENDING VERIFICATION`,
        '',
        `Note: School Portal access unlocks after THE IMPERIAL EXPRESS Council verifies your institutional documents and photographs.`,
        `Portal Login (after approval): ${appUrl}/login/school`,
      ].join('\n'),
    });

    return NextResponse.json({
      success: true,
      emailStatus: emailResult.status,
      school: {
        id: school.id,
        schoolCode: school.schoolCode,
        schoolName: school.schoolName,
        udiseCode: school.udiseCode,
        registrationCode: school.registrationCode,
        schoolEmail: school.schoolEmail,
        status: school.status,
        photosUploaded: validatedPhotos.length,
        docsUploaded: validatedDocs.length,
      },
    });
  } catch (err) {
    console.error('School register error:', err);
    return NextResponse.json({ error: 'Unable to complete school registration.' }, { status: 500 });
  }
}
