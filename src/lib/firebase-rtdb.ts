import crypto from 'crypto';
import prisma from './prisma';

export interface FirebaseConfigStatus {
  databaseUrl: string | null;
  authMode: 'SERVICE_ACCOUNT' | 'DATABASE_SECRET' | 'NONE';
  hasCredentials: boolean;
}

export function getFirebaseDatabaseUrl(): string | null {
  const raw = process.env.FIREBASE_DATABASE_URL || process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL || '';
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  if (!/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.firebaseio\.com$|^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.firebasedatabase\.app$/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function getFirebaseConfigStatus(): FirebaseConfigStatus {
  const databaseUrl = getFirebaseDatabaseUrl();
  const hasServiceAccount = Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim());
  const hasDbSecret = Boolean(process.env.FIREBASE_DATABASE_SECRET?.trim());
  return {
    databaseUrl,
    authMode: hasServiceAccount ? 'SERVICE_ACCOUNT' : hasDbSecret ? 'DATABASE_SECRET' : 'NONE',
    hasCredentials: hasServiceAccount || hasDbSecret,
  };
}

let cachedAccessToken: { token: string; expiresAt: number } | null = null;

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function getFirebaseAuthQueryOrToken(): Promise<{ query: string; authMode: string; error?: string }> {
  const saRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (saRaw) {
    if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now() + 60_000) {
      return { query: `access_token=${encodeURIComponent(cachedAccessToken.token)}`, authMode: 'SERVICE_ACCOUNT' };
    }
    try {
      const sa = JSON.parse(saRaw);
      if (!sa.client_email || !sa.private_key) {
        return { query: '', authMode: 'SERVICE_ACCOUNT', error: 'FIREBASE_SERVICE_ACCOUNT_JSON is missing client_email or private_key.' };
      }
      const now = Math.floor(Date.now() / 1000);
      const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
      const claim = base64Url(
        JSON.stringify({
          iss: sa.client_email,
          scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email',
          aud: 'https://oauth2.googleapis.com/token',
          iat: now,
          exp: now + 3600,
        })
      );
      const signer = crypto.createSign('RSA-SHA256');
      signer.update(`${header}.${claim}`);
      const sig = base64Url(signer.sign(String(sa.private_key).replace(/\\n/g, '\n')));
      const assertion = `${header}.${claim}.${sig}`;

      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
          assertion,
        }),
      });
      const tokenJson = await tokenRes.json();
      if (!tokenRes.ok || !tokenJson.access_token) {
        return { query: '', authMode: 'SERVICE_ACCOUNT', error: tokenJson.error_description || 'Google OAuth2 token exchange failed.' };
      }
      cachedAccessToken = {
        token: tokenJson.access_token,
        expiresAt: Date.now() + Number(tokenJson.expires_in || 3600) * 1000,
      };
      return { query: `access_token=${encodeURIComponent(tokenJson.access_token)}`, authMode: 'SERVICE_ACCOUNT' };
    } catch (err) {
      return {
        query: '',
        authMode: 'SERVICE_ACCOUNT',
        error: err instanceof Error ? `Invalid FIREBASE_SERVICE_ACCOUNT_JSON: ${err.message}` : 'Invalid service account JSON.',
      };
    }
  }

  const secret = process.env.FIREBASE_DATABASE_SECRET?.trim();
  if (secret) {
    return { query: `auth=${encodeURIComponent(secret)}`, authMode: 'DATABASE_SECRET' };
  }

  return { query: '', authMode: 'NONE' };
}

function cleanPath(path: string): string {
  return path.replace(/^\/+/, '').replace(/\.json$/i, '');
}

export async function firebaseRequest<T = any>(
  method: 'GET' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  extraQuery?: string
): Promise<{ ok: boolean; status: number; data: T | null; error?: string; authMode: string }> {
  const dbUrl = getFirebaseDatabaseUrl();
  if (!dbUrl) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: 'FIREBASE_DATABASE_URL is not configured or invalid in .env.',
      authMode: 'NONE',
    };
  }

  const auth = await getFirebaseAuthQueryOrToken();
  if (auth.error) {
    return { ok: false, status: 401, data: null, error: auth.error, authMode: auth.authMode };
  }

  const qsParts = [auth.query, extraQuery].filter(Boolean);
  const qs = qsParts.length ? `?${qsParts.join('&')}` : '';
  const targetUrl = `${dbUrl}/${cleanPath(path)}.json${qs}`;

  try {
    const res = await fetch(targetUrl, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    const text = await res.text();
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }
    if (!res.ok) {
      const msg =
        typeof parsed === 'object' && parsed?.error
          ? String(parsed.error)
          : `Firebase RTDB returned HTTP ${res.status} ${res.statusText}`;
      return { ok: false, status: res.status, data: null, error: msg, authMode: auth.authMode };
    }
    return { ok: true, status: res.status, data: parsed as T, authMode: auth.authMode };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : 'Unable to reach Firebase Realtime Database.',
      authMode: auth.authMode,
    };
  }
}

export async function testFirebaseConnection() {
  const res = await firebaseRequest('GET', '', undefined, 'shallow=true');
  return {
    connected: res.ok,
    status: res.status,
    authMode: res.authMode,
    databaseUrl: getFirebaseDatabaseUrl(),
    topLevelKeys: res.ok && res.data && typeof res.data === 'object' ? Object.keys(res.data) : [],
    error: res.ok
      ? null
      : res.status === 401
      ? 'Permission denied (401). Your Firebase RTDB security rules are locked — add FIREBASE_SERVICE_ACCOUNT_JSON (recommended) or FIREBASE_DATABASE_SECRET to .env to authorize server-side read/write.'
      : res.error || 'Connection failed.',
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Syncs ONLY safe, non-PII public catalog data and aggregate platform metrics to Firebase RTDB.
 * NEVER writes passwords, hashes, OTPs, emails, mobiles, student PII, or payment credentials.
 */
export async function syncPublicSnapshotToFirebase() {
  const [
    activeOlympiads,
    partnerSchoolsCount,
    enrolledScholars,
    verifiedCertificates,
    publishedResults,
    pendingSchools,
    pendingApprovals,
    openTickets,
    exams,
    announcements,
    schools,
    adSense,
  ] = await Promise.all([
    prisma.examination.count({ where: { status: 'PUBLISHED' } }),
    prisma.school.count({ where: { status: 'APPROVED' } }),
    prisma.studentProfile.count(),
    prisma.certificate.count({ where: { revoked: false } }),
    prisma.result.count({ where: { published: true } }),
    prisma.school.count({ where: { status: 'PENDING' } }),
    prisma.registration.count({ where: { status: { in: ['PENDING_APPROVAL', 'HOLD'] } } }),
    prisma.supportTicket.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
    prisma.examination.findMany({
      where: { status: 'PUBLISHED' },
      select: {
        id: true,
        code: true,
        slug: true,
        title: true,
        shortTitle: true,
        subject: true,
        fee: true,
        examDate: true,
        durationMinutes: true,
        totalMarks: true,
        examMode: true,
        eligibleClasses: true,
      },
      orderBy: { examDate: 'asc' },
    }),
    prisma.announcement.findMany({
      where: { published: true },
      select: {
        id: true,
        title: true,
        slug: true,
        category: true,
        summary: true,
        important: true,
        pinned: true,
        publishedAt: true,
      },
      orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }],
      take: 25,
    }),
    prisma.school.findMany({
      where: { status: 'APPROVED' },
      select: {
        schoolCode: true,
        schoolName: true,
        city: true,
        state: true,
        schoolBoard: true,
      },
      orderBy: { schoolName: 'asc' },
    }),
    prisma.adSenseConfig.findUnique({
      where: { id: 'default' },
      select: { approvalStatus: true, adsEnabled: true, updatedAt: true },
    }),
  ]);

  const nowIso = new Date().toISOString();

  const snapshot = {
    public: {
      platform_stats: {
        activeOlympiads,
        partnerSchools: partnerSchoolsCount,
        enrolledScholars,
        verifiedCertificates,
        publishedResults,
        updatedAt: nowIso,
      },
      examinations: Object.fromEntries(
        exams.map((e) => [
          e.code,
          {
            id: e.id,
            code: e.code,
            slug: e.slug,
            title: e.title,
            shortTitle: e.shortTitle,
            subject: e.subject,
            fee: e.fee,
            examDate: e.examDate.toISOString(),
            durationMinutes: e.durationMinutes,
            totalMarks: e.totalMarks,
            examMode: e.examMode,
            eligibleClasses: e.eligibleClasses,
          },
        ])
      ),
      announcements: Object.fromEntries(
        announcements.map((a) => [
          a.id,
          {
            title: a.title,
            slug: a.slug,
            category: a.category,
            summary: a.summary,
            important: a.important,
            pinned: a.pinned,
            publishedAt: a.publishedAt.toISOString(),
          },
        ])
      ),
      partner_schools: Object.fromEntries(
        schools.map((s) => [
          s.schoolCode,
          {
            schoolCode: s.schoolCode,
            schoolName: s.schoolName,
            city: s.city,
            state: s.state,
            schoolBoard: s.schoolBoard,
          },
        ])
      ),
      adsense_status: {
        approvalStatus: adSense?.approvalStatus || 'NOT_CONNECTED',
        adsEnabled: Boolean(adSense?.approvalStatus === 'APPROVED' && adSense?.adsEnabled),
        updatedAt: nowIso,
      },
    },
    admin_metrics: {
      summary: {
        activeOlympiads,
        partnerSchools: partnerSchoolsCount,
        pendingSchools,
        enrolledScholars,
        pendingApprovals,
        verifiedCertificates,
        publishedResults,
        openTickets,
        syncedAt: nowIso,
      },
    },
  };

  const res = await firebaseRequest('PATCH', '', snapshot);
  return {
    ok: res.ok,
    status: res.status,
    authMode: res.authMode,
    syncedAt: nowIso,
    counts: {
      examinations: exams.length,
      announcements: announcements.length,
      partnerSchools: schools.length,
    },
    error: res.ok
      ? null
      : res.status === 401
      ? 'Permission denied (401). Add FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_DATABASE_SECRET to .env to authorize server-side writes to your Firebase Realtime Database.'
      : res.error || 'Sync failed.',
  };
}
