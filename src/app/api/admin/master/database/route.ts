import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireSuperAdmin } from '@/lib/auth';

const TABLE_GROUPS = [
  { key: 'user', label: 'Users & Accounts', group: 'Identity' },
  { key: 'school', label: 'Schools (Organisations)', group: 'Identity' },
  { key: 'schoolTeacher', label: 'School Teachers', group: 'Identity' },
  { key: 'studentProfile', label: 'Student Profiles', group: 'Identity' },
  { key: 'examination', label: 'Examinations', group: 'Academic' },
  { key: 'subject', label: 'Subjects', group: 'Academic' },
  { key: 'classLevel', label: 'Class Levels', group: 'Academic' },
  { key: 'academicSession', label: 'Academic Sessions', group: 'Academic' },
  { key: 'examCentre', label: 'Exam Centres', group: 'Academic' },
  { key: 'registration', label: 'Registrations (Orders)', group: 'Commerce' },
  { key: 'payment', label: 'Payments & Transactions', group: 'Commerce' },
  { key: 'coupon', label: 'Coupons', group: 'Commerce' },
  { key: 'admitCard', label: 'Admit Cards', group: 'Documents' },
  { key: 'certificate', label: 'Certificates', group: 'Documents' },
  { key: 'resource', label: 'Syllabus & Papers', group: 'Documents' },
  { key: 'result', label: 'Results', group: 'Evaluation' },
  { key: 'resultAuditLog', label: 'Result Mark Audits', group: 'Evaluation' },
  { key: 'award', label: 'Awards & Hall of Fame', group: 'Evaluation' },
  { key: 'question', label: 'Question Bank', group: 'Evaluation' },
  { key: 'examAttempt', label: 'Online Exam Attempts', group: 'Evaluation' },
  { key: 'supportTicket', label: 'Support Tickets', group: 'Support' },
  { key: 'contactEnquiry', label: 'Contact Enquiries', group: 'Support' },
  { key: 'notificationLog', label: 'Email & SMS Logs', group: 'System' },
  { key: 'announcement', label: 'Announcements', group: 'CMS' },
  { key: 'cmsPage', label: 'CMS Pages', group: 'CMS' },
  { key: 'faq', label: 'FAQs', group: 'CMS' },
  { key: 'galleryItem', label: 'Gallery Items', group: 'CMS' },
  { key: 'systemSetting', label: 'System Settings', group: 'System' },
  { key: 'auditLog', label: 'Master Audit Logs', group: 'System' },
] as const;

type TableKey = (typeof TABLE_GROUPS)[number]['key'];

const SECRET_FIELDS = new Set(['passwordHash', 'otpCode', 'otpExpiresAt', 'mfaSecret', 'gatewayPayload']);
const SECRET_SETTING_RE = /(SECRET|PASSWORD|TOKEN|KEY|WEBHOOK|PASS|CREDENTIAL)/i;

function maskRow(table: TableKey, row: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(row)) {
    if (SECRET_FIELDS.has(k)) {
      out[k] = v ? '[PROTECTED]' : null;
      continue;
    }
    if (table === 'systemSetting' && k === 'value' && SECRET_SETTING_RE.test(String(row.key || ''))) {
      out[k] = v ? '[PROTECTED]' : '';
      continue;
    }
    out[k] = v;
  }
  return out;
}

export async function GET(req: Request) {
  const { errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const table = (searchParams.get('table') || 'user') as TableKey;
    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const pageSize = Math.min(50, Math.max(10, Number(searchParams.get('pageSize') || 25)));
    const search = (searchParams.get('search') || '').trim().toLowerCase();

    const meta = TABLE_GROUPS.find((t) => t.key === table);
    if (!meta) {
      return NextResponse.json({ error: 'Invalid table name.' }, { status: 400 });
    }

    // Gather live counts for every table
    const countsEntries = await Promise.all(
      TABLE_GROUPS.map(async (t) => {
        const delegate = (prisma as any)[t.key];
        const count = delegate?.count ? await delegate.count() : 0;
        return [t.key, count] as const;
      })
    );
    const counts = Object.fromEntries(countsEntries);

    const delegate = (prisma as any)[table];
    const orderBy = table === 'systemSetting' ? { key: 'asc' } : table === 'classLevel' ? { sortOrder: 'asc' } : { createdAt: 'desc' };

    let rows: Record<string, any>[] = [];
    let totalCount = counts[table] || 0;

    if (search) {
      // Fetch latest 500 records and safely filter string representations
      const pool: Record<string, any>[] = await delegate.findMany({ take: 500, orderBy }).catch(() => delegate.findMany({ take: 500 }));
      const maskedPool = pool.map((r) => maskRow(table, r));
      const matched = maskedPool.filter((r) => JSON.stringify(r).toLowerCase().includes(search));
      totalCount = matched.length;
      rows = matched.slice((page - 1) * pageSize, page * pageSize);
    } else {
      const raw: Record<string, any>[] = await delegate
        .findMany({ skip: (page - 1) * pageSize, take: pageSize, orderBy })
        .catch(() => delegate.findMany({ skip: (page - 1) * pageSize, take: pageSize }));
      rows = raw.map((r) => maskRow(table, r));
    }

    const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

    return NextResponse.json({
      tables: TABLE_GROUPS.map((t) => ({ ...t, count: counts[t.key] || 0 })),
      activeTable: table,
      page,
      pageSize,
      totalCount,
      columns,
      rows,
    });
  } catch (err) {
    console.error('Master database GET error:', err);
    return NextResponse.json({ error: 'Unable to query database table.' }, { status: 500 });
  }
}
