import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireSuperAdmin } from '@/lib/auth';

export async function GET(req: Request) {
  const { errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const search = (searchParams.get('search') || '').trim();
    const actionFilter = (searchParams.get('action') || 'ALL').trim();
    const statusFilter = (searchParams.get('status') || 'ALL').trim();
    const entityFilter = (searchParams.get('entity') || 'ALL').trim();
    const mode = searchParams.get('mode') || 'audit'; // 'audit' | 'activity'
    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const pageSize = Math.min(100, Math.max(15, Number(searchParams.get('pageSize') || 40)));

    const where: any = {};
    if (statusFilter !== 'ALL') where.status = statusFilter;
    if (entityFilter !== 'ALL') where.entity = entityFilter;
    if (actionFilter !== 'ALL') {
      where.action = actionFilter;
    } else if (mode === 'activity') {
      // Activity monitor highlights logins, logouts, failed logins, impersonation, password & security events
      where.action = {
        in: [
          'LOGIN', 'LOGIN_FAILED', 'LOGIN_BLOCKED', 'LOGOUT', 'MFA_FAILED',
          'MFA_ENABLED', 'MFA_DISABLED', 'MFA_DISABLED_BY_SUPER_ADMIN',
          'USER_PASSWORD_CHANGED', 'USER_PASSWORD_CHANGE_FAILED', 'PASSWORD_RESET_VIA_OTP',
          'ADMIN_PASSWORD_RESET', 'ADMIN_TEMP_PASSWORD_GENERATED', 'FORCE_PASSWORD_CHANGE_UPDATED',
          'IMPERSONATION_START', 'IMPERSONATION_END',
          'USER_BLOCKED', 'USER_SUSPENDED', 'USER_ACTIVATED', 'USER_UNLOCKED',
          'ROLE_CHANGED', 'PERMISSIONS_CHANGED',
        ],
      };
    }

    if (search) {
      where.OR = [
        { action: { contains: search } },
        { entity: { contains: search } },
        { targetEmail: { contains: search } },
        { details: { contains: search } },
        { ipAddress: { contains: search } },
        { user: { email: { contains: search } } },
        { user: { name: { contains: search } } },
      ];
    }

    const [totalCount, logs, actionsGroup, statusCounts] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        include: {
          user: { select: { id: true, name: true, email: true, role: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.auditLog.groupBy({ by: ['action'], _count: { _all: true }, orderBy: { _count: { action: 'desc' } }, take: 30 }),
      prisma.auditLog.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);

    return NextResponse.json({
      totalCount,
      page,
      pageSize,
      items: logs,
      availableActions: actionsGroup.map((a) => ({ action: a.action, count: a._count._all })),
      statusSummary: statusCounts.reduce<Record<string, number>>((acc, s) => {
        acc[s.status] = s._count._all;
        return acc;
      }, {}),
    });
  } catch (err) {
    console.error('Master audit GET error:', err);
    return NextResponse.json({ error: 'Unable to load audit logs.' }, { status: 500 });
  }
}
