'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PublicLayout } from '@/components/PublicLayout';
import { BrandLogo } from '@/components/BrandCrest';
import { PassportPhotoUploader } from '@/components/PassportPhotoUploader';
import { PolicyAcceptanceCheckbox } from '@/components/PolicyAcceptanceCheckbox';
import {
  GUARDIAN_CONSENT_ERROR,
  GUARDIAN_CONSENT_TEXT,
  GUARDIAN_RELATIONSHIPS,
  OPTIONAL_PROMO_TEXT,
  POLICY_VALIDATION_ERROR,
} from '@/lib/policy-constants';
import {
  AlertCircle,
  CheckCircle2,
  GraduationCap,
  Lock,
  LogOut,
  ShieldCheck,
} from 'lucide-react';

export function StudentProfileCompletionView() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [user, setUser] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [schoolResults, setSchoolResults] = useState<any[]>([]);

  const [st, setSt] = useState({
    fullName: '',
    dateOfBirth: '',
    gender: '',
    currentClass: '',
    section: 'A',
    parentName: '',
    guardianRelationship: 'Father',
    parentMobile: '',
    schoolId: '',
    schoolName: '',
    board: 'CBSE',
    schoolAddress: '',
    city: '',
    district: '',
    state: '',
    pinCode: '',
    photoDataUri: '',
    guardianConsent: false,
    promotionalPermission: false,
    policyAccepted: false,
  });

  useEffect(() => {
    fetch('/api/profile/complete', { cache: 'no-store' })
      .then(async (r) => {
        if (r.status === 401) {
          router.replace('/login/student');
          return null;
        }
        return r.json();
      })
      .then((d) => {
        if (!d?.user) return;
        const u = d.user;

        // Hard frontend role redirect (backed by middleware + API enforcement)
        if (['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(u.role)) {
          window.location.assign('/admin');
          return;
        }
        if (u.role === 'SCHOOL_COORDINATOR') {
          window.location.assign(
            u.profileStatus === 'COMPLETED' && (u.dashboardAccessStatus || 'ACTIVE') === 'ACTIVE'
              ? '/school'
              : '/school/complete-profile'
          );
          return;
        }
        if (u.profileStatus === 'COMPLETED' && (u.dashboardAccessStatus || 'ACTIVE') === 'ACTIVE') {
          window.location.assign('/student');
          return;
        }

        setUser(u);
        const sp = u.studentProfile;
        setSt((prev) => ({
          ...prev,
          fullName: sp?.fullName || u.name || '',
          dateOfBirth: sp?.dateOfBirth ? new Date(sp.dateOfBirth).toISOString().slice(0, 10) : '',
          gender: sp?.gender || '',
          currentClass: sp?.currentClass || '',
          section: sp?.section || 'A',
          parentName: sp?.parentName || '',
          parentMobile: sp?.parentMobile || u.mobile || '',
          schoolId: sp?.schoolId || '',
          schoolName: sp?.schoolName || '',
          board: sp?.board || 'CBSE',
          schoolAddress: sp?.schoolAddress || '',
          city: sp?.city || '',
          district: sp?.district || '',
          state: sp?.state || '',
          pinCode: sp?.pinCode || '',
          photoDataUri: sp?.photoUrl || '',
          guardianConsent: Boolean(sp?.parentConsentGiven),
        }));
      })
      .finally(() => setLoading(false));
  }, [router]);

  useEffect(() => {
    if (st.schoolName.trim().length < 2 || st.schoolId) {
      setSchoolResults([]);
      return;
    }
    const t = setTimeout(() => {
      fetch(`/api/schools/search?q=${encodeURIComponent(st.schoolName.trim())}`)
        .then((r) => (r.ok ? r.json() : { schools: [] }))
        .then((d) => setSchoolResults(Array.isArray(d?.schools) ? d.schools.slice(0, 5) : []))
        .catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [st.schoolName, st.schoolId]);

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login/student');
    router.refresh();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAttempted(true);
    setError(null);
    if (!st.policyAccepted) {
      setError(POLICY_VALIDATION_ERROR);
      return;
    }
    if (!st.guardianConsent) {
      setError(GUARDIAN_CONSENT_ERROR);
      return;
    }
    if (!st.photoDataUri) {
      setError('Passport Size Photograph is Required.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/profile/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountType: 'STUDENT', ...st }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not complete your student profile.');
      } else {
        setSuccessMsg(
          data.message ||
            'Your Student Profile Has Been Successfully Completed! Welcome to THE IMPERIAL EXPRESS Student Portal.'
        );
        setTimeout(() => {
          window.location.assign(data.redirectTo || '/student');
        }, 800);
      }
    } catch {
      setError('Network error while saving your profile. Your entered information is preserved.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <PublicLayout>
        <div className="py-24 text-center text-sm text-imperial-600">Loading your Student Profile…</div>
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
              <h1 className="font-serif text-2xl font-bold text-imperial-950">Student Dashboard Access {user.dashboardAccessStatus}</h1>
              <p className="text-sm text-imperial-700">
                {user.accessStatusReason || 'Your student dashboard access has been restricted by the Super Admin. Contact info@theimperialexpress.com for assistance.'}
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

  const checks = [
    st.fullName.trim().length >= 2,
    Boolean(st.currentClass),
    st.parentName.trim().length >= 2,
    /^[6-9]\d{9}$/.test(st.parentMobile.replace(/\D/g, '').slice(-10)),
    st.schoolName.trim().length >= 2,
    st.city.trim().length >= 2,
    st.state.trim().length >= 2,
    /^[1-9]\d{5}$/.test(st.pinCode.trim()),
    Boolean(st.photoDataUri),
    st.guardianConsent,
    st.policyAccepted,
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
                    <GraduationCap className="h-3 w-3" /> Student Account
                  </span>
                  <h1 className="font-serif text-2xl sm:text-3xl font-bold text-imperial-950 mt-1">
                    Complete Your Student Profile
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
                <strong>Existing details have been prefilled automatically.</strong> Please complete only the missing fields below to activate your Student Dashboard.
                {user?.studentProfile?.studentUid && (
                  <div className="font-mono text-xs font-bold text-emerald-800 mt-1">
                    Student ID: {user.studentProfile.studentUid}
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
                <div>
                  <label className="label">Student Full Name *</label>
                  <input
                    className={`input ${attempted && st.fullName.trim().length < 2 ? 'border-rose-400 bg-rose-50/40' : ''}`}
                    value={st.fullName}
                    onChange={(e) => setSt({ ...st, fullName: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label">Class *</label>
                  <select
                    className={`input ${attempted && !st.currentClass ? 'border-rose-400 bg-rose-50/40' : ''}`}
                    value={st.currentClass}
                    onChange={(e) => setSt({ ...st, currentClass: e.target.value })}
                  >
                    <option value="">Select Class</option>
                    {['3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].map((c) => (
                      <option key={c} value={c}>Class {c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Section</label>
                  <input className="input" value={st.section} onChange={(e) => setSt({ ...st, section: e.target.value })} placeholder="A" />
                </div>
                <div>
                  <label className="label">Date of Birth</label>
                  <input type="date" className="input" value={st.dateOfBirth} onChange={(e) => setSt({ ...st, dateOfBirth: e.target.value })} />
                </div>
                <div>
                  <label className="label">Gender</label>
                  <select className="input" value={st.gender} onChange={(e) => setSt({ ...st, gender: e.target.value })}>
                    <option value="">Select Gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                    <option value="Prefer not to say">Prefer not to say</option>
                  </select>
                </div>
                <div>
                  <label className="label">Parent / Guardian Full Name *</label>
                  <input
                    className={`input ${attempted && st.parentName.trim().length < 2 ? 'border-rose-400 bg-rose-50/40' : ''}`}
                    value={st.parentName}
                    onChange={(e) => setSt({ ...st, parentName: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label">Parent / Guardian Relationship *</label>
                  <select className="input" value={st.guardianRelationship} onChange={(e) => setSt({ ...st, guardianRelationship: e.target.value })}>
                    {GUARDIAN_RELATIONSHIPS.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Parent / Guardian Mobile Number *</label>
                  <input
                    className={`input ${attempted && !/^[6-9]\d{9}$/.test(st.parentMobile.replace(/\D/g, '').slice(-10)) ? 'border-rose-400 bg-rose-50/40' : ''}`}
                    value={st.parentMobile}
                    onChange={(e) => setSt({ ...st, parentMobile: e.target.value })}
                    placeholder="10-digit mobile number"
                  />
                </div>
                <div className="relative sm:col-span-2">
                  <label className="label">School Name / Association *</label>
                  <input
                    className={`input ${attempted && st.schoolName.trim().length < 2 ? 'border-rose-400 bg-rose-50/40' : ''}`}
                    value={st.schoolName}
                    onChange={(e) => setSt({ ...st, schoolName: e.target.value, schoolId: '' })}
                    placeholder="Type to search your registered school"
                  />
                  {schoolResults.length > 0 && !st.schoolId && (
                    <div className="absolute z-20 left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white border rounded-xl shadow-lg divide-y text-xs">
                      {schoolResults.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            setSt({
                              ...st,
                              schoolId: s.canLinkStudent === false ? '' : s.id,
                              schoolName: s.schoolName,
                              board: s.schoolBoard || st.board,
                              city: st.city || s.city || '',
                              state: st.state || s.state || '',
                            });
                            setSchoolResults([]);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-ivory-100"
                        >
                          <div className="font-semibold">{s.schoolName}</div>
                          <div className="text-[10px] text-imperial-500">
                            {[s.schoolCode || s.schoolId, s.city, s.state].filter(Boolean).join(' • ')}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label className="label">Board</label>
                  <select className="input" value={st.board} onChange={(e) => setSt({ ...st, board: e.target.value })}>
                    {['CBSE', 'ICSE', 'State Board', 'Other'].map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">School Address</label>
                  <input className="input" value={st.schoolAddress} onChange={(e) => setSt({ ...st, schoolAddress: e.target.value })} placeholder="Area / Street" />
                </div>
                <div>
                  <label className="label">City *</label>
                  <input
                    className={`input ${attempted && st.city.trim().length < 2 ? 'border-rose-400 bg-rose-50/40' : ''}`}
                    value={st.city}
                    onChange={(e) => setSt({ ...st, city: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label">District</label>
                  <input className="input" value={st.district} onChange={(e) => setSt({ ...st, district: e.target.value })} />
                </div>
                <div>
                  <label className="label">State *</label>
                  <input
                    className={`input ${attempted && st.state.trim().length < 2 ? 'border-rose-400 bg-rose-50/40' : ''}`}
                    value={st.state}
                    onChange={(e) => setSt({ ...st, state: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label">6-Digit PIN Code *</label>
                  <input
                    maxLength={6}
                    className={`input ${attempted && !/^[1-9]\d{5}$/.test(st.pinCode.trim()) ? 'border-rose-400 bg-rose-50/40' : ''}`}
                    value={st.pinCode}
                    onChange={(e) => setSt({ ...st, pinCode: e.target.value.replace(/\D/g, '') })}
                  />
                </div>
              </div>

              <PassportPhotoUploader value={st.photoDataUri} onChange={(v) => setSt({ ...st, photoDataUri: v })} required />

              <div className={`rounded-xl border p-4 space-y-2 ${attempted && !st.guardianConsent ? 'border-rose-400 bg-rose-50/70' : 'border-gold-200 bg-ivory-50'}`}>
                <label className="flex items-start gap-2.5 text-xs text-imperial-800 cursor-pointer">
                  <input type="checkbox" checked={st.guardianConsent} onChange={(e) => setSt({ ...st, guardianConsent: e.target.checked })} className="mt-0.5" />
                  <span>{GUARDIAN_CONSENT_TEXT}</span>
                </label>
                <label className="flex items-start gap-2.5 text-xs text-imperial-600 cursor-pointer pt-1 border-t border-ivory-200">
                  <input type="checkbox" checked={st.promotionalPermission} onChange={(e) => setSt({ ...st, promotionalPermission: e.target.checked })} className="mt-0.5" />
                  <span>{OPTIONAL_PROMO_TEXT} (Optional)</span>
                </label>
              </div>

              <PolicyAcceptanceCheckbox checked={st.policyAccepted} onChange={(c) => setSt({ ...st, policyAccepted: c })} showError={attempted} />

              <div className="flex flex-col sm:flex-row gap-3">
                <button type="submit" disabled={saving} className="btn-gold flex-1 py-3 font-bold">
                  {saving ? 'Saving Student Profile…' : 'Complete Student Profile & Go to Dashboard'}
                </button>
                <Link href="/register/student" className="btn-outline py-3 px-4 text-xs text-center flex items-center justify-center">
                  Select Exam &amp; Register →
                </Link>
              </div>
            </form>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
