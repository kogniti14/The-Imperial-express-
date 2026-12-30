'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PublicLayout } from '@/components/PublicLayout';
import { BrandLogo } from '@/components/BrandCrest';
import { PassportPhotoUploader } from '@/components/PassportPhotoUploader';
import { SchoolLogoUploader } from '@/components/SchoolLogoUploader';
import { PolicyAcceptanceCheckbox } from '@/components/PolicyAcceptanceCheckbox';
import {
  GUARDIAN_CONSENT_ERROR,
  GUARDIAN_CONSENT_TEXT,
  GUARDIAN_RELATIONSHIPS,
  OPTIONAL_PROMO_TEXT,
  POLICY_VALIDATION_ERROR,
} from '@/lib/policy-constants';
import {
  SCHOOL_CATEGORIES,
  SCHOOL_DOC_SLOTS,
  SCHOOL_MANAGEMENT_TYPES,
  SCHOOL_PHOTO_SLOTS,
} from '@/lib/school-validation';
import {
  AlertCircle, Building2, CheckCircle2, Clock, GraduationCap, Lock, LogOut, ShieldCheck, Upload,
} from 'lucide-react';

function readFileAsDataUri(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export default function CompleteProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [user, setUser] = useState<any>(null);
  const [accountType, setAccountType] = useState<'STUDENT' | 'SCHOOL'>('STUDENT');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [attempted, setAttempted] = useState(false);

  // Student form state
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

  // School search
  const [schoolResults, setSchoolResults] = useState<any[]>([]);
  // School form state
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
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [documents, setDocuments] = useState<Record<string, { fileName: string; dataUri: string }>>({});

  useEffect(() => {
    fetch('/api/profile/complete')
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
        setUser(u);
        if (u.profileStatus === 'COMPLETED' && (u.dashboardAccessStatus || 'ACTIVE') === 'ACTIVE') {
          if (['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(u.role)) {
            window.location.assign('/admin');
          } else if (u.role === 'SCHOOL_COORDINATOR') {
            window.location.assign('/school');
          } else {
            window.location.assign('/student');
          }
          return;
        }
        const preferred = u.selectedAccountType === 'SCHOOL' || u.role === 'SCHOOL_COORDINATOR' ? 'SCHOOL' : 'STUDENT';
        setAccountType(preferred);
        setSt((prev) => ({
          ...prev,
          fullName: u.studentProfile?.fullName || u.name || '',
          dateOfBirth: u.studentProfile?.dateOfBirth ? new Date(u.studentProfile.dateOfBirth).toISOString().slice(0, 10) : '',
          gender: u.studentProfile?.gender || '',
          currentClass: u.studentProfile?.currentClass || '',
          section: u.studentProfile?.section || 'A',
          parentName: u.studentProfile?.parentName || '',
          parentMobile: u.studentProfile?.parentMobile || u.mobile || '',
          schoolId: u.studentProfile?.schoolId || '',
          schoolName: u.studentProfile?.schoolName || '',
          board: u.studentProfile?.board || 'CBSE',
          city: u.studentProfile?.city || '',
          district: u.studentProfile?.district || '',
          state: u.studentProfile?.state || '',
          pinCode: u.studentProfile?.pinCode || '',
          photoDataUri: u.studentProfile?.photoUrl || '',
          guardianConsent: Boolean(u.studentProfile?.parentConsentGiven),
        }));
        setSc((prev) => ({
          ...prev,
          schoolName: u.school?.schoolName || '',
          udiseCode: u.school?.udiseCode || '',
          registrationCode: u.school?.registrationCode || '',
          schoolCategory: u.school?.schoolCategory || '',
          managementType: u.school?.managementType || '',
          schoolBoard: u.school?.schoolBoard || 'CBSE',
          affiliationNumber: u.school?.affiliationNumber || '',
          yearEstablished: u.school?.yearEstablished ? String(u.school.yearEstablished) : '',
          schoolAddress: u.school?.schoolAddress || '',
          state: u.school?.state || '',
          district: u.school?.district || '',
          block: u.school?.block || '',
          city: u.school?.city || '',
          pinCode: u.school?.pinCode || '',
          schoolEmail: u.school?.schoolEmail || u.email || '',
          schoolContactNumber: u.school?.schoolContactNumber || '',
          principalName: u.school?.principalName || '',
          principalContact: u.school?.principalContact || '',
          coordinatorName: u.school?.coordinatorName || u.name || '',
          coordinatorEmail: u.school?.coordinatorEmail || u.email || '',
          coordinatorContact: u.school?.coordinatorContact || u.mobile || '',
        }));
      })
      .finally(() => setLoading(false));
  }, [router]);

  useEffect(() => {
    if (accountType !== 'STUDENT' || st.schoolName.trim().length < 2) {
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
  }, [st.schoolName, accountType]);

  async function switchAccountType(next: 'STUDENT' | 'SCHOOL') {
    setAccountType(next);
    setAttempted(false);
    setError(null);
    await fetch('/api/profile/complete', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountType: next }),
    }).catch(() => {});
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login/student');
    router.refresh();
  }

  async function handleSubmitStudent(e: React.FormEvent) {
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
        setError(data.error || 'Could not complete your profile.');
      } else {
        setSuccessMsg(
          data.message ||
            'Your Student Profile Has Been Successfully Completed! Welcome to THE IMPERIAL EXPRESS Student Portal.'
        );
        // Full browser navigation ensures the refreshed HttpOnly ie_session cookie is sent immediately with zero stale RSC redirect!
        setTimeout(() => {
          window.location.assign(data.redirectTo || '/student');
        }, 900);
      }
    } catch {
      setError('Network error while saving your profile. Your entered information is preserved.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmitSchool(e: React.FormEvent) {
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
        <div className="py-24 text-center text-sm text-imperial-600">Loading your account profile…</div>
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
              <h1 className="font-serif text-2xl font-bold text-imperial-950">School Profile Pending Verification</h1>
              <p className="text-sm text-imperial-700">
                Thank you! Your institutional profile{user?.school?.schoolCode ? ` (School ID: ${user.school.schoolCode})` : ''} has been submitted successfully.
                Access to the School Dashboard will unlock automatically after Super Admin document &amp; UDISE verification.
              </p>
              <div className="inline-flex flex-wrap justify-center gap-2 text-[11px] font-bold">
                <span className="badge-emerald">Profile: Completed</span>
                <span className="badge-amber">Verification: {user?.verificationStatus || 'Pending'}</span>
                <span className="badge-navy">Dashboard Access: Pending Approval</span>
              </div>
              <div>
                <button onClick={handleLogout} className="btn-outline inline-flex items-center gap-2 mx-auto mt-2">
                  <LogOut className="h-4 w-4" /> Sign Out
                </button>
              </div>
            </div>
          </div>
        </section>
      </PublicLayout>
    );
  }

  if (user?.dashboardAccessStatus && ['RESTRICTED', 'SUSPENDED', 'DISABLED'].includes(user.dashboardAccessStatus) && user?.profileStatus !== 'REQUIRES_CORRECTION') {
    return (
      <PublicLayout>
        <section className="py-16 bg-ivory-100">
          <div className="container-page max-w-xl">
            <div className="card p-8 text-center space-y-4 border-rose-300 bg-rose-50/40">
              <Lock className="h-12 w-12 text-rose-600 mx-auto" />
              <h1 className="font-serif text-2xl font-bold text-imperial-950">Dashboard Access {user.dashboardAccessStatus}</h1>
              <p className="text-sm text-imperial-700">
                {user.accessStatusReason || 'Your dashboard access has been restricted by the Super Admin. Contact info@theimperialexpress.com for assistance.'}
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

  const studentCompletedChecks = [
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
  const stDone = studentCompletedChecks.filter(Boolean).length;

  const schoolChecks = [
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
    Boolean(sc.logoDataUri),
    SCHOOL_PHOTO_SLOTS.filter((s) => s.required).every((s) => Boolean(photos[s.key])),
    SCHOOL_DOC_SLOTS.filter((s) => s.required).every((s) => Boolean(documents[s.key]?.dataUri)),
    sc.policyAccepted,
  ];
  const scDone = schoolChecks.filter(Boolean).length;
  const pct = accountType === 'STUDENT'
    ? Math.round((stDone / studentCompletedChecks.length) * 100)
    : Math.round((scDone / schoolChecks.length) * 100);

  return (
    <PublicLayout>
      <section className="py-10 bg-gradient-to-b from-ivory-200/70 to-ivory-100">
        <div className="container-page max-w-4xl space-y-6">
          <div className="card p-6 sm:p-8 border-gold-300 shadow-imperial-lg space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-ivory-200 pb-4">
              <div className="flex items-center gap-3">
                <BrandLogo className="h-12 w-auto" />
                <div>
                  <span className="badge-gold">Mandatory Step</span>
                  <h1 className="font-serif text-2xl sm:text-3xl font-bold text-imperial-950">Complete Your Profile</h1>
                </div>
              </div>
              <button onClick={handleLogout} className="btn-outline text-xs inline-flex items-center gap-1.5 self-start">
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </button>
            </div>

            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-900 flex items-start gap-2.5">
              <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5 text-emerald-700" />
              <div>
                <strong>Your account has been created successfully.</strong> Please complete your profile to continue using THE IMPERIAL EXPRESS.
              </div>
            </div>

            {/* Verified Email (Read-only) */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ivory-100 border border-ivory-300 px-4 py-3 text-xs">
              <div className="flex items-center gap-2 text-imperial-800">
                <Lock className="h-4 w-4 text-emerald-700" />
                <span>Verified Email Address:</span>
                <strong className="font-mono text-imperial-950">{user?.email}</strong>
                <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 font-semibold text-[10px]">Verified &amp; Locked</span>
              </div>
              <div className="font-semibold text-imperial-700">
                Progress: {accountType === 'STUDENT' ? `${stDone}/${studentCompletedChecks.length}` : `${scDone}/${schoolChecks.length}`} ({pct}%)
              </div>
            </div>

            <div className="w-full h-2 rounded-full bg-ivory-200 overflow-hidden">
              <div className="h-full bg-emerald-600 transition-all" style={{ width: `${pct}%` }} />
            </div>

            {/* Role / Account Type Selector */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => switchAccountType('STUDENT')}
                className={`p-3.5 rounded-xl border-2 text-left flex items-center gap-3 transition ${
                  accountType === 'STUDENT' ? 'border-imperial-950 bg-imperial-950 text-white' : 'border-ivory-300 bg-white text-imperial-800 hover:border-gold-400'
                }`}
              >
                <GraduationCap className="h-6 w-6 shrink-0" />
                <div>
                  <div className="font-bold text-sm">Student Account</div>
                  <div className={`text-[11px] ${accountType === 'STUDENT' ? 'text-ivory-200' : 'text-imperial-500'}`}>Individual participant profile</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => switchAccountType('SCHOOL')}
                className={`p-3.5 rounded-xl border-2 text-left flex items-center gap-3 transition ${
                  accountType === 'SCHOOL' ? 'border-imperial-950 bg-imperial-950 text-white' : 'border-ivory-300 bg-white text-imperial-800 hover:border-gold-400'
                }`}
              >
                <Building2 className="h-6 w-6 shrink-0" />
                <div>
                  <div className="font-bold text-sm">School Account</div>
                  <div className={`text-[11px] ${accountType === 'SCHOOL' ? 'text-ivory-200' : 'text-imperial-500'}`}>Institutional verification profile</div>
                </div>
              </button>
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

            {accountType === 'STUDENT' ? (
              <form onSubmit={handleSubmitStudent} className="space-y-5 pt-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label">Student Full Name *</label>
                    <input className={`input ${attempted && st.fullName.trim().length < 2 ? 'border-rose-400 bg-rose-50/40' : ''}`} value={st.fullName} onChange={(e) => setSt({ ...st, fullName: e.target.value })} />
                  </div>
                  <div>
                    <label className="label">Class *</label>
                    <select className={`input ${attempted && !st.currentClass ? 'border-rose-400 bg-rose-50/40' : ''}`} value={st.currentClass} onChange={(e) => setSt({ ...st, currentClass: e.target.value })}>
                      <option value="">Select Class</option>
                      {['3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].map((c) => <option key={c} value={c}>Class {c}</option>)}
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
                    <label className="label">Parent / Guardian Full Name *</label>
                    <input className={`input ${attempted && st.parentName.trim().length < 2 ? 'border-rose-400 bg-rose-50/40' : ''}`} value={st.parentName} onChange={(e) => setSt({ ...st, parentName: e.target.value })} />
                  </div>
                  <div>
                    <label className="label">Parent / Guardian Relationship *</label>
                    <select className="input" value={st.guardianRelationship} onChange={(e) => setSt({ ...st, guardianRelationship: e.target.value })}>
                      {GUARDIAN_RELATIONSHIPS.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="label">Parent / Guardian Mobile Number *</label>
                    <input className={`input ${attempted && !/^[6-9]\d{9}$/.test(st.parentMobile.replace(/\D/g, '').slice(-10)) ? 'border-rose-400 bg-rose-50/40' : ''}`} value={st.parentMobile} onChange={(e) => setSt({ ...st, parentMobile: e.target.value })} placeholder="10-digit mobile number" />
                  </div>
                  <div className="relative">
                    <label className="label">School Name / Association *</label>
                    <input
                      className={`input ${attempted && st.schoolName.trim().length < 2 ? 'border-rose-400 bg-rose-50/40' : ''}`}
                      value={st.schoolName}
                      onChange={(e) => setSt({ ...st, schoolName: e.target.value, schoolId: '' })}
                      placeholder="Type to search registered school"
                    />
                    {schoolResults.length > 0 && !st.schoolId && (
                      <div className="absolute z-20 left-0 right-0 mt-1 bg-white border rounded-xl shadow-lg divide-y text-xs">
                        {schoolResults.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              setSt({ ...st, schoolId: s.id, schoolName: s.schoolName, board: s.schoolBoard || st.board });
                              setSchoolResults([]);
                            }}
                            className="w-full text-left px-3 py-2 hover:bg-ivory-100"
                          >
                            <div className="font-semibold">{s.schoolName}</div>
                            <div className="text-[10px] text-imperial-500">{s.schoolCode} &bull; {s.city}, {s.state}</div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="label">Board</label>
                    <select className="input" value={st.board} onChange={(e) => setSt({ ...st, board: e.target.value })}>
                      {['CBSE', 'ICSE', 'State Board', 'Other'].map((b) => <option key={b} value={b}>{b}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="label">City *</label>
                    <input className={`input ${attempted && st.city.trim().length < 2 ? 'border-rose-400 bg-rose-50/40' : ''}`} value={st.city} onChange={(e) => setSt({ ...st, city: e.target.value })} />
                  </div>
                  <div>
                    <label className="label">State *</label>
                    <input className={`input ${attempted && st.state.trim().length < 2 ? 'border-rose-400 bg-rose-50/40' : ''}`} value={st.state} onChange={(e) => setSt({ ...st, state: e.target.value })} />
                  </div>
                  <div>
                    <label className="label">6-Digit PIN Code *</label>
                    <input maxLength={6} className={`input ${attempted && !/^[1-9]\d{5}$/.test(st.pinCode.trim()) ? 'border-rose-400 bg-rose-50/40' : ''}`} value={st.pinCode} onChange={(e) => setSt({ ...st, pinCode: e.target.value.replace(/\D/g, '') })} />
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

                <button type="submit" disabled={saving} className="btn-gold w-full py-3 font-bold">
                  {saving ? 'Saving Profile…' : 'Complete Student Profile & Go to Dashboard'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleSubmitSchool} className="space-y-5 pt-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div><label className="label">School Name *</label><input className="input" required value={sc.schoolName} onChange={(e) => setSc({ ...sc, schoolName: e.target.value })} /></div>
                  <div><label className="label">11-Digit UDISE Code *</label><input className="input font-mono" maxLength={11} required value={sc.udiseCode} onChange={(e) => setSc({ ...sc, udiseCode: e.target.value.replace(/\D/g, '') })} /></div>
                  <div><label className="label">School Registration / Recognition Code *</label><input className="input" required value={sc.registrationCode} onChange={(e) => setSc({ ...sc, registrationCode: e.target.value })} /></div>
                  <div><label className="label">School Category *</label><select className="input" required value={sc.schoolCategory} onChange={(e) => setSc({ ...sc, schoolCategory: e.target.value })}><option value="">Select</option>{SCHOOL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
                  <div><label className="label">Management Type *</label><select className="input" required value={sc.managementType} onChange={(e) => setSc({ ...sc, managementType: e.target.value })}><option value="">Select</option>{SCHOOL_MANAGEMENT_TYPES.map((m) => <option key={m} value={m}>{m}</option>)}</select></div>
                  <div><label className="label">Board *</label><select className="input" required value={sc.schoolBoard} onChange={(e) => setSc({ ...sc, schoolBoard: e.target.value })}>{['CBSE', 'ICSE', 'State Board', 'Other'].map((b) => <option key={b} value={b}>{b}</option>)}</select></div>
                  <div><label className="label">Year of Establishment *</label><input type="number" className="input" required value={sc.yearEstablished} onChange={(e) => setSc({ ...sc, yearEstablished: e.target.value })} /></div>
                  <div><label className="label">Official School Contact Number *</label><input className="input" required value={sc.schoolContactNumber} onChange={(e) => setSc({ ...sc, schoolContactNumber: e.target.value })} /></div>
                  <div className="sm:col-span-2"><label className="label">Complete School Address *</label><input className="input" required value={sc.schoolAddress} onChange={(e) => setSc({ ...sc, schoolAddress: e.target.value })} /></div>
                  <div><label className="label">State *</label><input className="input" required value={sc.state} onChange={(e) => setSc({ ...sc, state: e.target.value })} /></div>
                  <div><label className="label">District *</label><input className="input" required value={sc.district} onChange={(e) => setSc({ ...sc, district: e.target.value })} /></div>
                  <div><label className="label">Block *</label><input className="input" required value={sc.block} onChange={(e) => setSc({ ...sc, block: e.target.value })} /></div>
                  <div><label className="label">PIN Code *</label><input className="input" maxLength={6} required value={sc.pinCode} onChange={(e) => setSc({ ...sc, pinCode: e.target.value.replace(/\D/g, '') })} /></div>
                  <div><label className="label">Principal Name *</label><input className="input" required value={sc.principalName} onChange={(e) => setSc({ ...sc, principalName: e.target.value })} /></div>
                  <div><label className="label">Principal Contact Number *</label><input className="input" required value={sc.principalContact} onChange={(e) => setSc({ ...sc, principalContact: e.target.value })} /></div>
                  <div><label className="label">Coordinator Name *</label><input className="input" required value={sc.coordinatorName} onChange={(e) => setSc({ ...sc, coordinatorName: e.target.value })} /></div>
                  <div><label className="label">Coordinator Contact Number *</label><input className="input" required value={sc.coordinatorContact} onChange={(e) => setSc({ ...sc, coordinatorContact: e.target.value })} /></div>
                </div>

                <SchoolLogoUploader value={sc.logoDataUri} onChange={(v) => setSc({ ...sc, logoDataUri: v })} required />

                <div className="space-y-2">
                  <h3 className="font-bold text-sm text-imperial-950">Mandatory School Infrastructure Photographs (4 Required)</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {SCHOOL_PHOTO_SLOTS.filter((s) => s.required).map((slot) => (
                      <label key={slot.key} className={`rounded-xl border p-3 text-xs cursor-pointer flex items-center justify-between gap-2 ${photos[slot.key] ? 'border-emerald-400 bg-emerald-50/40' : 'border-ivory-300 bg-white'}`}>
                        <div>
                          <div className="font-semibold">{slot.label} *</div>
                          <div className="text-[10px] text-imperial-500">{photos[slot.key] ? 'Uploaded ✓' : slot.description}</div>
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
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="font-bold text-sm text-imperial-950">Mandatory Verification Documents (2 Required)</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {SCHOOL_DOC_SLOTS.filter((s) => s.required).map((slot) => (
                      <label key={slot.key} className={`rounded-xl border p-3 text-xs cursor-pointer flex items-center justify-between gap-2 ${documents[slot.key]?.dataUri ? 'border-emerald-400 bg-emerald-50/40' : 'border-ivory-300 bg-white'}`}>
                        <div>
                          <div className="font-semibold">{slot.label} *</div>
                          <div className="text-[10px] text-imperial-500">{documents[slot.key]?.fileName || slot.description}</div>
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
                    ))}
                  </div>
                </div>

                <PolicyAcceptanceCheckbox checked={sc.policyAccepted} onChange={(c) => setSc({ ...sc, policyAccepted: c })} showError={attempted} />

                <button type="submit" disabled={saving} className="btn-gold w-full py-3 font-bold">
                  {saving ? 'Submitting School Profile…' : 'Submit School Profile for Verification'}
                </button>
              </form>
            )}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
