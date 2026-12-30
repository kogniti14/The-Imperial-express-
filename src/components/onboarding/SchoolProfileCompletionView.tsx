'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PublicLayout } from '@/components/PublicLayout';
import { BrandLogo } from '@/components/BrandCrest';
import { SchoolLogoUploader } from '@/components/SchoolLogoUploader';
import { PolicyAcceptanceCheckbox } from '@/components/PolicyAcceptanceCheckbox';
import { POLICY_VALIDATION_ERROR } from '@/lib/policy-constants';
import {
  SCHOOL_CATEGORIES,
  SCHOOL_DOC_SLOTS,
  SCHOOL_MANAGEMENT_TYPES,
  SCHOOL_PHOTO_SLOTS,
} from '@/lib/school-validation';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';

function readFileAsDataUri(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function SchoolProfileCompletionView() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [user, setUser] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [attempted, setAttempted] = useState(false);

  const [sc, setSc] = useState({
    schoolName: '',
    udiseCode: '',
    registrationCode: '',
    schoolCategory: '',
    managementType: '',
    schoolBoard: 'CBSE',
    affiliationNumber: '',
    yearEstablished: '',
    schoolAddress: '',
    state: '',
    district: '',
    block: '',
    city: '',
    pinCode: '',
    schoolEmail: '',
    schoolContactNumber: '',
    principalName: '',
    principalContact: '',
    coordinatorName: '',
    coordinatorEmail: '',
    coordinatorContact: '',
    logoDataUri: '',
    policyAccepted: false,
  });

  const [existingLogo, setExistingLogo] = useState(false);
  const [existingPhotos, setExistingPhotos] = useState<Record<string, boolean>>({});
  const [existingDocs, setExistingDocs] = useState<Record<string, string>>({});
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [documents, setDocuments] = useState<Record<string, { fileName: string; dataUri: string }>>({});

  async function fetchProfile() {
    const r = await fetch('/api/profile/complete', { cache: 'no-store' });
    if (r.status === 401) {
      router.replace('/login/school');
      return;
    }
    const d = await r.json();
    if (!d?.user) return;
    const u = d.user;

    // Hard role redirect (backed by middleware + API enforcement)
    if (['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(u.role)) {
      window.location.assign('/admin');
      return;
    }
    if (u.role !== 'SCHOOL_COORDINATOR') {
      window.location.assign(
        u.profileStatus === 'COMPLETED' && (u.dashboardAccessStatus || 'ACTIVE') === 'ACTIVE'
          ? '/student'
          : '/student/complete-profile'
      );
      return;
    }
    if (u.profileStatus === 'COMPLETED' && (u.dashboardAccessStatus || 'ACTIVE') === 'ACTIVE') {
      window.location.assign('/school');
      return;
    }

    setUser(u);
    const s = u.school;
    setExistingLogo(Boolean(s?.hasLogo));
    const pMap: Record<string, boolean> = {};
    if (Array.isArray(s?.photos)) {
      for (const p of s.photos) pMap[p.category] = true;
    }
    setExistingPhotos(pMap);
    const dMap: Record<string, string> = {};
    if (Array.isArray(s?.documents)) {
      for (const doc of s.documents) dMap[doc.docType] = doc.fileName || 'Uploaded';
    }
    setExistingDocs(dMap);

    setSc((prev) => ({
      ...prev,
      schoolName: s?.schoolName || '',
      udiseCode: s?.udiseCode || '',
      registrationCode: s?.registrationCode || '',
      schoolCategory: s?.schoolCategory || '',
      managementType: s?.managementType || '',
      schoolBoard: s?.schoolBoard || 'CBSE',
      affiliationNumber: s?.affiliationNumber || '',
      yearEstablished: s?.yearEstablished ? String(s.yearEstablished) : '',
      schoolAddress: s?.schoolAddress || '',
      state: s?.state || '',
      district: s?.district || '',
      block: s?.block || '',
      city: s?.city || '',
      pinCode: s?.pinCode || '',
      schoolEmail: s?.schoolEmail || u.email || '',
      schoolContactNumber: s?.schoolContactNumber || '',
      principalName: s?.principalName || '',
      principalContact: s?.principalContact || '',
      coordinatorName: s?.coordinatorName || u.name || '',
      coordinatorEmail: s?.coordinatorEmail || u.email || '',
      coordinatorContact: s?.coordinatorContact || u.mobile || '',
    }));
  }

  useEffect(() => {
    fetchProfile().finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login/school');
    router.refresh();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAttempted(true);
    setError(null);
    if (!sc.policyAccepted) {
      setError(POLICY_VALIDATION_ERROR);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/profile/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountType: 'SCHOOL',
          ...sc,
          photos,
          documents,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not submit school profile.');
      } else {
        setSuccessMsg(`School profile submitted (${data.schoolCode}). Pending Super Admin verification.`);
        setUser((prev: any) => ({
          ...prev,
          profileStatus: 'COMPLETED',
          dashboardAccessStatus: 'PENDING',
          verificationStatus: 'PENDING',
          school: { ...prev?.school, schoolCode: data.schoolCode },
        }));
      }
    } catch {
      setError('Network error while submitting school profile. Your entered information is preserved.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <PublicLayout>
        <div className="py-24 text-center text-sm text-imperial-600">Loading your School Profile…</div>
      </PublicLayout>
    );
  }

  if (
    user?.profileStatus === 'PENDING_VERIFICATION' ||
    (user?.profileStatus === 'COMPLETED' && user?.dashboardAccessStatus === 'PENDING')
  ) {
    return (
      <PublicLayout>
        <section className="py-16 bg-ivory-100">
          <div className="container-page max-w-xl">
            <div className="card p-8 text-center space-y-4 border-amber-300 bg-amber-50/40">
              <Clock className="h-12 w-12 text-amber-600 mx-auto" />
              <span className="inline-flex items-center gap-1 rounded-full bg-imperial-950 text-gold-300 px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider mx-auto">
                <Building2 className="h-3 w-3" /> School Account
              </span>
              <h1 className="font-serif text-2xl font-bold text-imperial-950">School Verification Pending</h1>
              <p className="text-sm text-imperial-700">
                Thank you! Your institutional profile
                {user?.school?.schoolCode ? ` (School ID: ${user.school.schoolCode})` : ''} has been submitted successfully.
                Access to the School Dashboard will unlock automatically after Super Admin document &amp; UDISE verification.
              </p>
              <div className="inline-flex flex-wrap justify-center gap-2 text-[11px] font-bold">
                <span className="badge-emerald">Profile: Completed</span>
                <span className="badge-amber">Verification: {user?.verificationStatus || 'Pending'}</span>
                <span className="badge-navy">Dashboard Access: Pending Approval</span>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={checkingStatus}
                  onClick={async () => {
                    setCheckingStatus(true);
                    try {
                      await fetchProfile();
                    } finally {
                      setCheckingStatus(false);
                    }
                  }}
                  className="btn-gold inline-flex items-center gap-1.5 text-xs px-4 py-2"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${checkingStatus ? 'animate-spin' : ''}`} /> Check Approval Status
                </button>
                <button onClick={handleLogout} className="btn-outline inline-flex items-center gap-1.5 text-xs px-4 py-2">
                  <LogOut className="h-3.5 w-3.5" /> Sign Out
                </button>
              </div>
            </div>
          </div>
        </section>
      </PublicLayout>
    );
  }

  if (
    user?.dashboardAccessStatus &&
    ['RESTRICTED', 'SUSPENDED', 'DISABLED'].includes(user.dashboardAccessStatus) &&
    user?.profileStatus !== 'REQUIRES_CORRECTION'
  ) {
    return (
      <PublicLayout>
        <section className="py-16 bg-ivory-100">
          <div className="container-page max-w-xl">
            <div className="card p-8 text-center space-y-4 border-rose-300 bg-rose-50/40">
              <Lock className="h-12 w-12 text-rose-600 mx-auto" />
              <h1 className="font-serif text-2xl font-bold text-imperial-950">School Dashboard Access {user.dashboardAccessStatus}</h1>
              <p className="text-sm text-imperial-700">
                {user.accessStatusReason || 'Your school dashboard access has been restricted by the Super Admin. Contact info@theimperialexpress.com for assistance.'}
              </p>
              <button onClick={handleLogout} className="btn-outline inline-flex items-center gap-2 mx-auto">
                <LogOut className="h-4 w-4" /> Sign Out
              </button>
            </div>
          </div>
        </section>
      </PublicLayout>
    );
  }

  const requiredPhotosOk = SCHOOL_PHOTO_SLOTS.filter((s) => s.required).every((s) => Boolean(photos[s.key] || existingPhotos[s.key]));
  const requiredDocsOk = SCHOOL_DOC_SLOTS.filter((s) => s.required).every((s) => Boolean(documents[s.key]?.dataUri || existingDocs[s.key]));
  const checks = [
    sc.schoolName.trim().length >= 3,
    /^\d{11}$/.test(sc.udiseCode.trim()),
    Boolean(sc.registrationCode.trim()),
    Boolean(sc.schoolCategory),
    Boolean(sc.managementType),
    Boolean(sc.schoolBoard),
    Boolean(sc.yearEstablished),
    sc.schoolAddress.trim().length >= 5,
    Boolean(sc.state && sc.district && sc.block),
    /^[1-9]\d{5}$/.test(sc.pinCode.trim()),
    Boolean(sc.principalName && sc.principalContact),
    Boolean(sc.coordinatorName && sc.coordinatorContact),
    Boolean(sc.logoDataUri || existingLogo),
    requiredPhotosOk,
    requiredDocsOk,
    sc.policyAccepted,
  ];
  const doneCount = checks.filter(Boolean).length;
  const pct = Math.round((doneCount / checks.length) * 100);

  return (
    <PublicLayout>
      <section className="py-10 bg-gradient-to-b from-ivory-200/70 to-ivory-100">
        <div className="container-page max-w-4xl space-y-6">
          <div className="card p-6 sm:p-8 border-gold-300 shadow-imperial-lg space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-ivory-200 pb-4">
              <div className="flex items-center gap-3">
                <BrandLogo className="h-12 w-auto" />
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-imperial-950 text-gold-300 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                    <Building2 className="h-3 w-3" /> School Account
                  </span>
                  <h1 className="font-serif text-2xl sm:text-3xl font-bold text-imperial-950 mt-1">
                    Complete Your School Profile
                  </h1>
                </div>
              </div>
              <button onClick={handleLogout} className="btn-outline text-xs inline-flex items-center gap-1.5 self-start">
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </button>
            </div>

            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-900 flex items-start gap-2.5">
              <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5 text-emerald-700" />
              <div>
                <strong>Existing institutional records have been prefilled automatically.</strong> Please complete only the missing fields and verification documents to submit your school for Super Admin approval.
                {user?.school?.schoolCode && (
                  <div className="font-mono text-xs font-bold text-emerald-800 mt-1">
                    School ID: {user.school.schoolCode}
                  </div>
                )}
              </div>
            </div>

            {user?.profileStatus === 'REQUIRES_CORRECTION' && user?.accessStatusReason && (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-3.5 text-xs text-amber-900 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                <div><strong>Correction Requested:</strong> {user.accessStatusReason}</div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ivory-100 border border-ivory-300 px-4 py-3 text-xs">
              <div className="flex items-center gap-2 text-imperial-800 flex-wrap">
                <Lock className="h-4 w-4 text-emerald-700" />
                <span>Verified Email:</span>
                <strong className="font-mono text-imperial-950">{user?.email}</strong>
                <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 font-semibold text-[10px]">Verified &amp; Locked</span>
              </div>
              <div className="font-semibold text-imperial-700">
                Progress: {doneCount}/{checks.length} ({pct}%)
              </div>
            </div>

            <div className="w-full h-2 rounded-full bg-ivory-200 overflow-hidden">
              <div className="h-full bg-emerald-600 transition-all" style={{ width: `${pct}%` }} />
            </div>

            {error && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" /> <span>{error}</span>
              </div>
            )}
            {successMsg && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-start gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" /> <span>{successMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div><label className="label">Official School Name *</label><input className="input" required value={sc.schoolName} onChange={(e) => setSc({ ...sc, schoolName: e.target.value })} /></div>
                <div><label className="label">11-Digit UDISE Code *</label><input className="input font-mono" maxLength={11} required value={sc.udiseCode} onChange={(e) => setSc({ ...sc, udiseCode: e.target.value.replace(/\D/g, '') })} /></div>
                <div><label className="label">School Registration / Recognition Code *</label><input className="input" required value={sc.registrationCode} onChange={(e) => setSc({ ...sc, registrationCode: e.target.value })} /></div>
                <div><label className="label">School Category *</label><select className="input" required value={sc.schoolCategory} onChange={(e) => setSc({ ...sc, schoolCategory: e.target.value })}><option value="">Select</option>{SCHOOL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
                <div><label className="label">Management Type *</label><select className="input" required value={sc.managementType} onChange={(e) => setSc({ ...sc, managementType: e.target.value })}><option value="">Select</option>{SCHOOL_MANAGEMENT_TYPES.map((m) => <option key={m} value={m}>{m}</option>)}</select></div>
                <div><label className="label">School Board *</label><select className="input" required value={sc.schoolBoard} onChange={(e) => setSc({ ...sc, schoolBoard: e.target.value })}>{['CBSE', 'ICSE', 'State Board', 'Other'].map((b) => <option key={b} value={b}>{b}</option>)}</select></div>
                <div><label className="label">Affiliation Number (if applicable)</label><input className="input" value={sc.affiliationNumber} onChange={(e) => setSc({ ...sc, affiliationNumber: e.target.value })} /></div>
                <div><label className="label">Year of Establishment *</label><input type="number" className="input" required value={sc.yearEstablished} onChange={(e) => setSc({ ...sc, yearEstablished: e.target.value })} /></div>
                <div className="sm:col-span-2"><label className="label">Complete School Address *</label><input className="input" required value={sc.schoolAddress} onChange={(e) => setSc({ ...sc, schoolAddress: e.target.value })} /></div>
                <div><label className="label">State *</label><input className="input" required value={sc.state} onChange={(e) => setSc({ ...sc, state: e.target.value })} /></div>
                <div><label className="label">District *</label><input className="input" required value={sc.district} onChange={(e) => setSc({ ...sc, district: e.target.value })} /></div>
                <div><label className="label">Block *</label><input className="input" required value={sc.block} onChange={(e) => setSc({ ...sc, block: e.target.value })} /></div>
                <div><label className="label">City</label><input className="input" value={sc.city} onChange={(e) => setSc({ ...sc, city: e.target.value })} /></div>
                <div><label className="label">PIN Code *</label><input className="input" maxLength={6} required value={sc.pinCode} onChange={(e) => setSc({ ...sc, pinCode: e.target.value.replace(/\D/g, '') })} /></div>
                <div><label className="label">Official School Contact Number *</label><input className="input" required value={sc.schoolContactNumber} onChange={(e) => setSc({ ...sc, schoolContactNumber: e.target.value })} /></div>
                <div><label className="label">Principal / Headmaster Name *</label><input className="input" required value={sc.principalName} onChange={(e) => setSc({ ...sc, principalName: e.target.value })} /></div>
                <div><label className="label">Principal Contact Number *</label><input className="input" required value={sc.principalContact} onChange={(e) => setSc({ ...sc, principalContact: e.target.value })} /></div>
                <div><label className="label">Authorised Coordinator Name *</label><input className="input" required value={sc.coordinatorName} onChange={(e) => setSc({ ...sc, coordinatorName: e.target.value })} /></div>
                <div><label className="label">Coordinator Contact Number *</label><input className="input" required value={sc.coordinatorContact} onChange={(e) => setSc({ ...sc, coordinatorContact: e.target.value })} /></div>
                <div><label className="label">Official School Email *</label><input type="email" className="input" required value={sc.schoolEmail} onChange={(e) => setSc({ ...sc, schoolEmail: e.target.value })} /></div>
                <div><label className="label">Coordinator Email *</label><input type="email" className="input" required value={sc.coordinatorEmail} onChange={(e) => setSc({ ...sc, coordinatorEmail: e.target.value })} /></div>
              </div>

              <div className="space-y-2">
                {existingLogo && !sc.logoDataUri && (
                  <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>Official School Logo is already uploaded and linked to your School ID. Upload below only if you wish to replace it.</span>
                  </div>
                )}
                <SchoolLogoUploader value={sc.logoDataUri} onChange={(v) => setSc({ ...sc, logoDataUri: v })} required={!existingLogo} />
              </div>

              <div className="space-y-2">
                <h3 className="font-bold text-sm text-imperial-950">Mandatory School Infrastructure Photographs (4 Required)</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {SCHOOL_PHOTO_SLOTS.filter((s) => s.required).map((slot) => {
                    const hasOne = Boolean(photos[slot.key] || existingPhotos[slot.key]);
                    return (
                      <label key={slot.key} className={`rounded-xl border p-3 text-xs cursor-pointer flex items-center justify-between gap-2 ${hasOne ? 'border-emerald-400 bg-emerald-50/40' : 'border-ivory-300 bg-white'}`}>
                        <div>
                          <div className="font-semibold">{slot.label} *</div>
                          <div className="text-[10px] text-imperial-500">
                            {photos[slot.key] ? 'New image selected ✓' : existingPhotos[slot.key] ? 'Already uploaded ✓ (click to replace)' : slot.description}
                          </div>
                        </div>
                        <Upload className="h-4 w-4 shrink-0 text-imperial-500" />
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const uri = await readFileAsDataUri(f);
                            setPhotos((prev) => ({ ...prev, [slot.key]: uri }));
                          }}
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="font-bold text-sm text-imperial-950">Mandatory Verification Documents (2 Required)</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {SCHOOL_DOC_SLOTS.filter((s) => s.required).map((slot) => {
                    const hasOne = Boolean(documents[slot.key]?.dataUri || existingDocs[slot.key]);
                    return (
                      <label key={slot.key} className={`rounded-xl border p-3 text-xs cursor-pointer flex items-center justify-between gap-2 ${hasOne ? 'border-emerald-400 bg-emerald-50/40' : 'border-ivory-300 bg-white'}`}>
                        <div>
                          <div className="font-semibold">{slot.label} *</div>
                          <div className="text-[10px] text-imperial-500">
                            {documents[slot.key]?.fileName || (existingDocs[slot.key] ? `Saved: ${existingDocs[slot.key]} ✓ (click to replace)` : slot.description)}
                          </div>
                        </div>
                        <Upload className="h-4 w-4 shrink-0 text-imperial-500" />
                        <input
                          type="file"
                          accept="application/pdf,image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const uri = await readFileAsDataUri(f);
                            setDocuments((prev) => ({ ...prev, [slot.key]: { fileName: f.name, dataUri: uri } }));
                          }}
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              <PolicyAcceptanceCheckbox checked={sc.policyAccepted} onChange={(c) => setSc({ ...sc, policyAccepted: c })} showError={attempted} />

              <button type="submit" disabled={saving} className="btn-gold w-full py-3 font-bold">
                {saving ? 'Submitting School Profile…' : 'Submit School Profile for Verification'}
              </button>
            </form>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
