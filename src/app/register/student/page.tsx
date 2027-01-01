'use client';

import React, { useEffect, useMemo, useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import {
  CheckCircle2, AlertCircle, ArrowRight, ArrowLeft, ShieldCheck,
  Download, CreditCard, Tag,
} from 'lucide-react';
import { INDIAN_STATES, SCHOOL_BOARDS, formatCurrency, formatDate, safeJsonParse } from '@/lib/utils';
import { PassportPhotoUploader } from '@/components/PassportPhotoUploader';
import { PolicyAcceptanceCheckbox } from '@/components/PolicyAcceptanceCheckbox';
import { OnlinePaymentComingSoon } from '@/components/OnlinePaymentComingSoon';
import {
  FormCompletionBar,
  PendingRequirementsBanner,
  getSmartInputClass,
} from '@/components/SmartValidation';
import {
  getFieldState,
  isValidEmail,
  isValidIndianMobile,
  isValidPinCode,
  isValidText,
  scrollToFieldById,
  scrollToFirstMissing,
  type RequirementItem,
} from '@/lib/smart-validation';
import {
  CURRENT_POLICY_VERSION,
  GUARDIAN_CONSENT_ERROR,
  GUARDIAN_CONSENT_TEXT,
  GUARDIAN_RELATIONSHIPS,
  OPTIONAL_PROMO_TEXT,
  POLICY_VALIDATION_ERROR,
} from '@/lib/policy-constants';

interface ExamItem {
  id: string;
  code: string;
  shortTitle: string;
  title: string;
  subject: string;
  eligibleClasses: string;
  fee: number;
  registrationCloseAt: string;
  examDate: string;
  academicSession: string;
  guidelinesText: string | null;
}

const STEPS = [
  'Personal Info',
  'Academic Info',
  'Select Exam',
  'Review & Pay',
  'Confirmation',
];

function StudentRegisterInner() {
  const searchParams = useSearchParams();
  const initialExamId = searchParams.get('exam') || '';

  const [step, setStep] = useState(0);
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [loadingExams, setLoadingExams] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [policyError, setPolicyError] = useState(false);
  const [guardianRelationship, setGuardianRelationship] = useState('Father');
  const [promotionalPermission, setPromotionalPermission] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [stepAttempted, setStepAttempted] = useState<Record<number, boolean>>({});
  const touch = (k: string) => setTouched((t) => ({ ...t, [k]: true }));

  const [form, setForm] = useState({
    fullName: '',
    photoDataUri: '',
    dateOfBirth: '',
    gender: '',
    parentName: '',
    parentMobile: '',
    email: '',
    password: '',
    parentConsent: false,
    currentClass: '8',
    section: 'A',
    academicSession: '2026-27',
    schoolId: '',
    schoolCode: '',
    schoolName: '',
    board: 'CBSE',
    schoolAddress: '',
    city: '',
    district: '',
    state: 'Delhi (NCT)',
    pinCode: '',
    examinationId: initialExamId,
    couponCode: '',
  });
  const [prefillInfo, setPrefillInfo] = useState<{
    authenticated: boolean;
    studentUid: string | null;
    prefilledCount: number;
    schoolLocked: boolean;
    hasExistingPassword: boolean;
    existingRegNumber: string | null;
  } | null>(null);
  const [prefillLoading, setPrefillLoading] = useState(true);

  const [couponState, setCouponState] = useState<{ valid?: boolean; code?: string; discountAmount: number; message?: string } | null>(null);
  const [schoolQuery, setSchoolQuery] = useState('');
  const [schoolResults, setSchoolResults] = useState<Array<{ id: string; schoolId?: string; schoolCode: string; schoolName: string; schoolBoard: string; schoolAddress: string; city: string; district: string; state: string; pinCode: string; source?: string; canLinkStudent?: boolean }>>([]);
  const [schoolTotalMatched, setSchoolTotalMatched] = useState(0);
  const [schoolHasMore, setSchoolHasMore] = useState(false);
  const [loadingMoreSchools, setLoadingMoreSchools] = useState(false);
  const [searchingSchools, setSearchingSchools] = useState(false);
  const [showSchoolDropdown, setShowSchoolDropdown] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'CARD' | 'NETBANKING'>('UPI');
  const [onlinePaymentEnabled, setOnlinePaymentEnabled] = useState(false);

  useEffect(() => {
    fetch('/api/public/payment-config', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => setOnlinePaymentEnabled(d?.enabled === true))
      .catch(() => setOnlinePaymentEnabled(false));
  }, []);
  const [schoolIdCardDataUri, setSchoolIdCardDataUri] = useState('');
  const [schoolIdCardFileName, setSchoolIdCardFileName] = useState('');
  const [schoolIdCardMimeType, setSchoolIdCardMimeType] = useState('');
  const [schoolIdCardSizeBytes, setSchoolIdCardSizeBytes] = useState(0);
  const [schoolIdCardError, setSchoolIdCardError] = useState<string | null>(null);
  const [pendingOrder, setPendingOrder] = useState<any>(null);
  const [confirmed, setConfirmed] = useState<any>(null);

  function handleSchoolIdCardFile(file: File | undefined) {
    setSchoolIdCardError(null);
    if (!file) return;
    const allowed = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];
    if (!allowed.includes(file.type)) {
      setSchoolIdCardError('Invalid format. Only PDF, JPG, JPEG, and PNG files are accepted.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setSchoolIdCardError('File exceeds the 4 MB maximum limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setSchoolIdCardDataUri(String(reader.result || ''));
      setSchoolIdCardFileName(file.name);
      setSchoolIdCardMimeType(file.type);
      setSchoolIdCardSizeBytes(file.size);
    };
    reader.onerror = () => setSchoolIdCardError('Unable to read the selected file.');
    reader.readAsDataURL(file);
  }

  useEffect(() => {
    fetch('/api/examinations')
      .then((r) => r.json())
      .then((d) => {
        const list = d.examinations || [];
        setExams(list);
        if (!initialExamId && list[0]) {
          setForm((f) => (f.examinationId ? f : { ...f, examinationId: list[0].id }));
        }
      })
      .finally(() => setLoadingExams(false));
  }, [initialExamId]);

  // Automatic DB prefill for logged-in students (never asks for already-saved data!)
  useEffect(() => {
    fetch('/api/student/registration-prefill', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { authenticated: false }))
      .then((json) => {
        if (!json?.authenticated || !json?.data) return;
        const p = json.data;
        setPrefillInfo({
          authenticated: true,
          studentUid: p.studentUid || null,
          prefilledCount: Number(json.prefilledCount || 0),
          schoolLocked: Boolean(p.schoolLocked),
          hasExistingPassword: Boolean(p.hasExistingPassword),
          existingRegNumber: p.existingRegistration?.regNumber || null,
        });
        setForm((prev) => ({
          ...prev,
          fullName: p.fullName || prev.fullName,
          photoDataUri: p.photoDataUri || prev.photoDataUri,
          dateOfBirth: p.dateOfBirth || prev.dateOfBirth,
          gender: p.gender || prev.gender,
          parentName: p.parentName || prev.parentName,
          parentMobile: p.parentMobile || prev.parentMobile,
          email: p.email || prev.email,
          parentConsent: Boolean(p.parentConsent),
          currentClass: p.currentClass || prev.currentClass,
          section: p.section || prev.section,
          academicSession: p.academicSession || prev.academicSession,
          schoolId: p.schoolId || prev.schoolId,
          schoolCode: p.schoolCode || prev.schoolCode,
          schoolName: p.schoolName || prev.schoolName,
          board: p.board || prev.board,
          schoolAddress: p.schoolAddress || prev.schoolAddress,
          city: p.city || prev.city,
          district: p.district || prev.district,
          state: p.state || prev.state,
          pinCode: p.pinCode || prev.pinCode,
          examinationId: initialExamId || p.examinationId || prev.examinationId,
        }));
        if (p.guardianRelationship) setGuardianRelationship(p.guardianRelationship);
        if (p.promotionalPermission) setPromotionalPermission(Boolean(p.promotionalPermission));
        if (p.policyAccepted) setPolicyAccepted(true);
        if (p.schoolName) {
          setSchoolQuery(p.schoolCode ? `${p.schoolName} (${p.schoolCode})` : p.schoolName);
        }
      })
      .catch(() => {})
      .finally(() => setPrefillLoading(false));
  }, [initialExamId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchingSchools(true);
      fetch(`/api/schools/search?q=${encodeURIComponent(schoolQuery.trim())}&limit=50`)
        .then((r) => r.json())
        .then((d) => {
          setSchoolResults(d.schools || []);
          setSchoolTotalMatched(Number(d.totalMatched || (d.schools || []).length));
          setSchoolHasMore(Boolean(d.hasMore));
        })
        .catch(() => {
          setSchoolResults([]);
          setSchoolTotalMatched(0);
          setSchoolHasMore(false);
        })
        .finally(() => setSearchingSchools(false));
    }, 220);
    return () => clearTimeout(timer);
  }, [schoolQuery]);

  async function loadAllMatchingSchools() {
    setLoadingMoreSchools(true);
    try {
      const r = await fetch(`/api/schools/search?q=${encodeURIComponent(schoolQuery.trim())}&limit=2000`);
      const d = await r.json();
      setSchoolResults(d.schools || []);
      setSchoolTotalMatched(Number(d.totalMatched || (d.schools || []).length));
      setSchoolHasMore(Boolean(d.hasMore));
    } finally {
      setLoadingMoreSchools(false);
    }
  }

  const selectedExam = exams.find((e) => e.id === form.examinationId);
  const baseFee = selectedExam?.fee || 0;
  const discount = couponState?.valid ? couponState.discountAmount : 0;
  const finalFee = Math.max(0, baseFee - discount);

  // Live smart mandatory requirements across all steps
  const allRequirements: RequirementItem[] = useMemo(() => {
    const elig = selectedExam ? safeJsonParse<string[]>(selectedExam.eligibleClasses, []) : [];
    const examValid = Boolean(selectedExam && (!elig.length || elig.includes(form.currentClass)));
    return [
      { id: 'stu-photo', label: 'Passport Photo', valid: Boolean(form.photoDataUri), error: "Please upload the student's passport-size photograph.", step: 0 },
      { id: 'stu-fullName', label: 'Student Name', valid: isValidText(form.fullName, 2), error: 'Student Name is required.', step: 0 },
      { id: 'stu-dob', label: 'Date of Birth', valid: Boolean(form.dateOfBirth), error: 'Student Date of Birth is required.', step: 0 },
      { id: 'stu-parentName', label: 'Parent Name', valid: isValidText(form.parentName, 2), error: 'Parent / Guardian Name is required.', step: 0 },
      { id: 'stu-parentMobile', label: 'Mobile Number', valid: isValidIndianMobile(form.parentMobile), error: 'Please enter a valid 10-digit Indian mobile number.', step: 0 },
      { id: 'stu-email', label: 'Email Address', valid: isValidEmail(form.email), error: 'Please enter a valid email address.', step: 0 },
      { id: 'stu-guardianConsent', label: 'Guardian Consent', valid: Boolean(form.parentConsent), error: GUARDIAN_CONSENT_ERROR, step: 0 },
      { id: 'stu-schoolName', label: 'School Name', valid: isValidText(form.schoolName, 2), error: 'School Name is required.', step: 1 },
      { id: 'stu-schoolIdCard', label: 'School ID Card', valid: Boolean(schoolIdCardDataUri), error: 'School ID Card upload is mandatory (PDF, JPG, JPEG, or PNG, max 4 MB).', step: 1 },
      { id: 'stu-schoolAddress', label: 'School Address', valid: isValidText(form.schoolAddress, 3), error: 'School Address is required.', step: 1 },
      { id: 'stu-city', label: 'City', valid: isValidText(form.city, 2), error: 'City is required.', step: 1 },
      { id: 'stu-pinCode', label: 'PIN Code', valid: isValidPinCode(form.pinCode), error: 'Please enter a valid 6-digit PIN code.', step: 1 },
      { id: 'stu-exam', label: 'Select Exam', valid: examValid, error: 'Please select an eligible examination.', step: 2 },
      { id: 'student-policy-acceptance', label: 'Policy Acceptance', valid: Boolean(policyAccepted), error: 'Please accept all required policies.', step: 3 },
    ];
  }, [form, selectedExam, policyAccepted, schoolIdCardDataUri]);

  const currentStepMissing = allRequirements.filter((r) => r.step === step && !r.valid);
  const jumpToRequirement = (item: RequirementItem) => {
    if (typeof item.step === 'number' && item.step !== step && step < 4) {
      setStep(item.step);
      setTimeout(() => scrollToFieldById(item.id), 120);
    } else {
      scrollToFieldById(item.id);
    }
  };

  async function applyCoupon() {
    setError(null);
    if (!form.couponCode.trim()) return;
    const res = await fetch('/api/coupons/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: form.couponCode.trim(), amount: baseFee }),
    });
    const data = await res.json();
    if (!res.ok) {
      setCouponState({ valid: false, discountAmount: 0, message: data.error });
    } else {
      setCouponState({ valid: true, code: data.code, discountAmount: data.discountAmount, message: `${data.description} (-₹${data.discountAmount})` });
    }
  }

  function validateStep(): boolean {
    setError(null);
    setStepAttempted((a) => ({ ...a, [step]: true }));
    const stepMissing = allRequirements.filter((r) => r.step === step && !r.valid);
    if (step === 0 && !form.gender) {
      setError('Please select the student gender.');
      return false;
    }
    if (step === 0 && form.password && form.password.length < 6) {
      setError('Password must be at least 6 characters.');
      scrollToFieldById('stu-password');
      return false;
    }
    if (stepMissing.length > 0) {
      setError(stepMissing[0].error);
      scrollToFirstMissing(stepMissing);
      return false;
    }
    return true;
  }

  async function initiateAndPay(outcome: 'SUCCESS' | 'FAILED') {
    setError(null);
    setStepAttempted((a) => ({ ...a, 0: true, 1: true, 2: true, 3: true }));
    const missingAll = allRequirements.filter((r) => !r.valid);
    if (missingAll.length > 0) {
      if (!policyAccepted) setPolicyError(true);
      setError(missingAll[0].error);
      jumpToRequirement(missingAll[0]);
      return;
    }
    setPolicyError(false);
    setSubmitting(true);
    try {
      let order = pendingOrder;
      if (!order) {
        const regRes = await fetch('/api/register/student', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...form,
            schoolIdCardDataUri,
            schoolIdCardFileName,
            guardianRelationship,
            promotionalPermission,
            policyAccepted: true,
            policyVersion: CURRENT_POLICY_VERSION,
            couponCode: couponState?.valid ? couponState.code : undefined,
            password: form.password || undefined,
          }),
        });
        const regData = await regRes.json();
        if (!regRes.ok) {
          setError(regData.error || 'Registration failed.');
          setSubmitting(false);
          return;
        }
        order = regData;
        setPendingOrder(regData);
      }

      // Server-side payment verification
      const payRes = await fetch('/api/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderRef: order.payment.orderRef,
          method: paymentMethod,
          outcome,
        }),
      });
      const payData = await payRes.json();
      if (!payRes.ok || !payData.success) {
        setError(payData.error || 'Payment failed. Registration has NOT been confirmed. You may retry.');
        setSubmitting(false);
        return;
      }

      setConfirmed({ ...order.registration, ...payData });
      setStep(4);
    } catch {
      setError('Network error while completing registration.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PublicLayout>
      <PageHero
        badge="5-Step Verified Enrolment"
        title="Register as a Student"
        subtitle="Register directly for national Olympiad assessments (Classes 4–9) with an instant unique Student ID, Registration Number, and QR-verified receipt."
      />
      <section className="py-12">
        <div className="container-page max-w-4xl space-y-6">
          {/* Stepper */}
          <div className="flex items-center justify-between overflow-x-auto pb-2 gap-2">
            {STEPS.map((label, i) => (
              <div key={label} className="flex items-center gap-2 shrink-0">
                <div
                  className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold border ${
                    i < step
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : i === step
                      ? 'bg-imperial-950 text-gold-300 border-gold-400'
                      : 'bg-white text-imperial-400 border-ivory-300'
                  }`}
                >
                  {i < step ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
                </div>
                <span className={`text-xs font-semibold ${i === step ? 'text-imperial-950' : 'text-imperial-500'}`}>{label}</span>
                {i < STEPS.length - 1 && <div className="hidden sm:block h-0.5 w-8 bg-ivory-300" />}
              </div>
            ))}
          </div>

          {prefillInfo?.authenticated && !prefillLoading && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-4 flex items-start gap-3 text-xs text-emerald-900">
              <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-sm text-emerald-950">
                  Welcome back{form.fullName ? `, ${form.fullName}` : ''}! Your existing details have been automatically loaded.
                </div>
                <p className="mt-0.5">
                  {prefillInfo.studentUid && <>Student ID: <b className="font-mono">{prefillInfo.studentUid}</b> • </>}
                  <b>{prefillInfo.prefilledCount}/13</b> saved requirements were automatically prefilled from your account. Please complete only any missing or unchecked fields.
                </p>
              </div>
            </div>
          )}

          {step < 4 && (
            <FormCompletionBar
              title="Student Registration Completion"
              items={allRequirements}
              onJump={jumpToRequirement}
              isItemErrorVisible={(item) => Boolean(stepAttempted[item.step ?? 0])}
            />
          )}

          {step < 4 && stepAttempted[step] && currentStepMissing.length > 0 && (
            <PendingRequirementsBanner
              missing={currentStepMissing}
              heading={`Step ${step + 1} incomplete — please fix the highlighted field(s):`}
              onJump={jumpToRequirement}
            />
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 flex items-center gap-3 text-sm text-rose-800">
              <AlertCircle className="h-5 w-5 shrink-0" /> {error}
            </div>
          )}

          <div className="card p-6 sm:p-8 shadow-imperial">
            {/* Step 1: Personal */}
            {step === 0 && (
              <div className="space-y-5">
                <h2 className="font-serif text-2xl font-bold text-imperial-950">Step 1: Personal Information</h2>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="stu-fullName" className="label">Student Full Name *</label>
                    <input
                      id="stu-fullName"
                      className={getSmartInputClass(getFieldState(isValidText(form.fullName, 2), false, Boolean(stepAttempted[0])))}
                      value={form.fullName}
                      onBlur={() => touch('fullName')}
                      onChange={(e) => { touch('fullName'); setForm({ ...form, fullName: e.target.value }); }}
                      placeholder="e.g. Aarav Sharma"
                    />
                    {getFieldState(isValidText(form.fullName, 2), false, Boolean(stepAttempted[0])) === 'invalid' && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-700">Student Name is required.</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="stu-dob" className="label">Date of Birth *</label>
                    <input
                      id="stu-dob"
                      type="date"
                      className={getSmartInputClass(getFieldState(Boolean(form.dateOfBirth), false, Boolean(stepAttempted[0])))}
                      value={form.dateOfBirth}
                      onBlur={() => touch('dateOfBirth')}
                      onChange={(e) => { touch('dateOfBirth'); setForm({ ...form, dateOfBirth: e.target.value }); }}
                    />
                    {getFieldState(Boolean(form.dateOfBirth), false, Boolean(stepAttempted[0])) === 'invalid' && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-700">Date of Birth is required.</p>
                    )}
                  </div>
                  <div><label className="label">Gender *</label><select className="input" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}><option value="">Select Gender</option><option value="Male">Male</option><option value="Female">Female</option><option value="Other">Other</option><option value="Prefer not to say">Prefer not to say</option></select></div>
                  <div>
                    <label htmlFor="stu-parentName" className="label">Parent / Guardian Name *</label>
                    <input
                      id="stu-parentName"
                      className={getSmartInputClass(getFieldState(isValidText(form.parentName, 2), false, Boolean(stepAttempted[0])))}
                      value={form.parentName}
                      onBlur={() => touch('parentName')}
                      onChange={(e) => { touch('parentName'); setForm({ ...form, parentName: e.target.value }); }}
                    />
                    {getFieldState(isValidText(form.parentName, 2), false, Boolean(stepAttempted[0])) === 'invalid' && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-700">Parent / Guardian Name is required.</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="stu-parentMobile" className="label">Parent Mobile Number *</label>
                    <input
                      id="stu-parentMobile"
                      maxLength={10}
                      inputMode="numeric"
                      placeholder="10-digit mobile"
                      className={getSmartInputClass(getFieldState(isValidIndianMobile(form.parentMobile), false, Boolean(stepAttempted[0])))}
                      value={form.parentMobile}
                      onBlur={() => touch('parentMobile')}
                      onChange={(e) => { touch('parentMobile'); setForm({ ...form, parentMobile: e.target.value.replace(/\D/g, '').slice(0, 10) }); }}
                    />
                    {getFieldState(isValidIndianMobile(form.parentMobile), false, Boolean(stepAttempted[0])) === 'invalid' && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-700">Please enter a valid 10-digit Indian mobile number.</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="stu-email" className="label">Email Address *</label>
                    <input
                      id="stu-email"
                      type="email"
                      className={getSmartInputClass(getFieldState(isValidEmail(form.email), false, Boolean(stepAttempted[0])))}
                      value={form.email}
                      onBlur={() => touch('email')}
                      onChange={(e) => { touch('email'); setForm({ ...form, email: e.target.value }); }}
                    />
                    {getFieldState(isValidEmail(form.email), false, Boolean(stepAttempted[0])) === 'invalid' && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-700">Please enter a valid email address.</p>
                    )}
                  </div>
                  <div
                    id="stu-photo"
                    className={`sm:col-span-2 rounded-xl border p-3 transition ${
                      form.photoDataUri
                        ? 'border-emerald-400 bg-emerald-50/30'
                        : stepAttempted[0]
                          ? 'border-rose-400 bg-rose-50/60'
                          : 'border-transparent p-0'
                    }`}
                  >
                    <PassportPhotoUploader
                      value={form.photoDataUri}
                      onChange={(uri) => setForm((f) => ({ ...f, photoDataUri: uri }))}
                      required
                    />
                    {!form.photoDataUri && stepAttempted[0] && (
                      <p className="mt-1.5 text-[11px] font-semibold text-rose-700">Please upload the student&apos;s passport-size photograph.</p>
                    )}
                  </div>
                  {!prefillInfo?.hasExistingPassword && (
                    <div className="sm:col-span-2">
                      <label htmlFor="stu-password" className="label">Create Student Dashboard Password (Optional)</label>
                      <input id="stu-password" type="password" className="input" placeholder="Min 6 chars (leave blank for default IE@last6digits)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                    </div>
                  )}
                </div>
                <label
                  id="stu-guardianConsent"
                  className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs cursor-pointer transition ${
                    form.parentConsent
                      ? 'border-emerald-400 bg-emerald-50/40 text-emerald-900'
                      : stepAttempted[0]
                        ? 'border-rose-400 bg-rose-50/70 text-rose-900'
                        : 'border-ivory-300 bg-ivory-100 text-imperial-700'
                  }`}
                >
                  <input type="checkbox" className="mt-0.5 accent-imperial-900 h-4 w-4 shrink-0" checked={form.parentConsent} onChange={(e) => setForm({ ...form, parentConsent: e.target.checked })} />
                  <span>I confirm that I am the parent/guardian (or registering with explicit parental consent) and agree to the <Link href="/privacy" target="_blank" rel="noopener noreferrer" className="underline font-semibold">Privacy Policy</Link> &amp; minor data safeguards.</span>
                </label>
              </div>
            )}

            {/* Step 2: Academic */}
            {step === 1 && (
              <div className="space-y-5">
                <h2 className="font-serif text-2xl font-bold text-imperial-950">Step 2: Academic Information</h2>

                {/* Live Approved School Search by Code or Name */}
                <div className="rounded-xl border border-gold-300 bg-gold-50/40 p-4 space-y-2.5 relative">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-imperial-900">
                      Search Registered School (by School Code or Name)
                    </label>
                    {form.schoolId && !prefillInfo?.schoolLocked && (
                      <button
                        type="button"
                        onClick={() => {
                          setForm({ ...form, schoolId: '', schoolCode: '' });
                          setSchoolQuery('');
                        }}
                        className="text-[11px] font-bold text-rose-700 hover:underline"
                      >
                        Unlink School
                      </button>
                    )}
                  </div>
                  <input
                    className="input bg-white"
                    placeholder="Type school code (e.g. IE-SCH-DL-1042) or school name..."
                    value={schoolQuery}
                    onFocus={() => setShowSchoolDropdown(true)}
                    onBlur={() => setTimeout(() => setShowSchoolDropdown(false), 180)}
                    onChange={(e) => {
                      setSchoolQuery(e.target.value);
                      setShowSchoolDropdown(true);
                    }}
                  />
                  {showSchoolDropdown && (
                    <div className="absolute left-4 right-4 z-20 mt-1 max-h-72 overflow-y-auto rounded-xl border border-ivory-300 bg-white shadow-imperial-lg divide-y divide-ivory-200">
                      {!searchingSchools && schoolResults.length > 0 && (
                        <div className="sticky top-0 z-10 px-4 py-2 bg-ivory-50/95 backdrop-blur border-b border-ivory-200 flex items-center justify-between text-[11px] text-imperial-600">
                          <span>Showing <b>{schoolResults.length}</b> of <b>{schoolTotalMatched}</b> schools</span>
                          {schoolHasMore && (
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                loadAllMatchingSchools();
                              }}
                              className="font-bold text-gold-700 hover:text-gold-800 underline"
                            >
                              {loadingMoreSchools ? 'Loading…' : `Show All (${schoolTotalMatched})`}
                            </button>
                          )}
                        </div>
                      )}
                      {searchingSchools ? (
                        <div className="px-4 py-3 text-xs text-imperial-500">Searching school database…</div>
                      ) : schoolResults.length === 0 ? (
                        <div className="px-4 py-3 text-xs text-imperial-500">
                          No matching school found. You can enter your school details manually below.
                        </div>
                      ) : (
                        schoolResults.map((sch) => {
                          const meta = [sch.city, sch.district, sch.state, sch.schoolBoard].filter(Boolean).join(', ');
                          return (
                            <button
                              key={sch.id}
                              type="button"
                              onMouseDown={() => {
                                setForm((f) => ({
                                  ...f,
                                  schoolId: sch.canLinkStudent === false ? '' : sch.id,
                                  schoolCode: sch.schoolCode || sch.schoolId || '',
                                  schoolName: sch.schoolName,
                                  board: sch.schoolBoard || f.board,
                                  schoolAddress: sch.schoolAddress || f.schoolAddress,
                                  city: sch.city || f.city,
                                  district: sch.district || f.district,
                                  state: sch.state || f.state,
                                  pinCode: sch.pinCode || f.pinCode,
                                }));
                                setSchoolQuery(`${sch.schoolName} (${sch.schoolCode || sch.schoolId})`);
                                setShowSchoolDropdown(false);
                              }}
                              className="w-full px-4 py-3 text-left hover:bg-gold-50/70 transition flex items-center justify-between gap-3"
                            >
                              <div>
                                <div className="text-sm font-bold text-imperial-950">{sch.schoolName}</div>
                                {meta && <div className="text-xs text-imperial-500">{meta}</div>}
                              </div>
                              <span className="badge-gold font-mono shrink-0">{sch.schoolCode || sch.schoolId}</span>
                            </button>
                          );
                        })
                      )}
                      {!searchingSchools && schoolHasMore && (
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            loadAllMatchingSchools();
                          }}
                          className="w-full px-4 py-2.5 text-center text-xs font-bold text-gold-700 hover:bg-gold-50 transition"
                        >
                          {loadingMoreSchools ? 'Loading all schools…' : `Load All ${schoolTotalMatched} Schools`}
                        </button>
                      )}
                    </div>
                  )}
                  {form.schoolId ? (
                    <div className="flex items-center gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      Linked to School Portal: <b>{form.schoolName}</b> (<span className="font-mono">{form.schoolCode}</span>). Your registration &amp; School ID Card will be sent to your school portal for verification after payment.
                    </div>
                  ) : (
                    <p className="text-[11px] text-imperial-600">
                      Select an approved school above to automatically route your verification request to your school portal. Not listed? Enter your school details manually below.
                    </p>
                  )}
                </div>

                {/* Mandatory School ID Card Upload */}
                <div
                  id="stu-schoolIdCard"
                  className={`rounded-xl border p-4 space-y-3 transition ${
                    stepAttempted[1] && !schoolIdCardDataUri
                      ? 'border-rose-400 bg-rose-50/40'
                      : schoolIdCardDataUri
                      ? 'border-emerald-300 bg-emerald-50/30'
                      : 'border-gold-300 bg-gold-50/20'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-imperial-950">
                        Upload School ID Card * <span className="text-rose-600">(Mandatory)</span>
                      </div>
                      <p className="text-[11px] text-imperial-600 mt-0.5">
                        Accepted formats: <b>PDF, JPG, JPEG, PNG</b> &bull; Maximum size: <b>4 MB</b>. Used by your selected school to verify your enrolment before activating your examination registration.
                      </p>
                    </div>
                    {schoolIdCardDataUri && (
                      <span className="badge-emerald text-[10px]">Uploaded</span>
                    )}
                  </div>

                  {!schoolIdCardDataUri ? (
                    <label className="block cursor-pointer rounded-lg border-2 border-dashed border-gold-400 bg-white p-4 text-center hover:bg-gold-50/50 transition">
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                        className="sr-only"
                        onChange={(e) => handleSchoolIdCardFile(e.target.files?.[0])}
                      />
                      <div className="text-xs font-bold text-imperial-900">Click to select School ID Card (PDF / JPG / JPEG / PNG)</div>
                      <div className="text-[10px] text-imperial-500 mt-0.5">Clear photo or scanned copy showing student name, class &amp; school name</div>
                    </label>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white border border-emerald-200 p-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {schoolIdCardMimeType.startsWith('image/') ? (
                          <img src={schoolIdCardDataUri} alt="School ID Card preview" className="h-16 w-24 object-cover rounded-lg border border-ivory-300 shrink-0" />
                        ) : (
                          <div className="h-16 w-24 rounded-lg bg-imperial-950 text-gold-300 flex items-center justify-center text-xs font-bold shrink-0">PDF</div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-imperial-950 truncate">{schoolIdCardFileName}</div>
                          <div className="text-[10px] text-imperial-500">{Math.max(1, Math.round(schoolIdCardSizeBytes / 1024))} KB &bull; Ready for verification</div>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <label className="btn-outline py-1 px-2.5 text-[11px] cursor-pointer">
                          Replace
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                            className="sr-only"
                            onChange={(e) => handleSchoolIdCardFile(e.target.files?.[0])}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setSchoolIdCardDataUri('');
                            setSchoolIdCardFileName('');
                            setSchoolIdCardMimeType('');
                            setSchoolIdCardSizeBytes(0);
                          }}
                          className="btn-outline py-1 px-2.5 text-[11px] border-rose-200 text-rose-700 hover:bg-rose-50"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  )}

                  {(schoolIdCardError || (stepAttempted[1] && !schoolIdCardDataUri)) && (
                    <p role="alert" className="text-[11px] font-semibold text-rose-700">
                      {schoolIdCardError || 'Please upload a valid School ID Card (PDF, JPG, JPEG, or PNG, max 4 MB).'}
                    </p>
                  )}
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
                  <div><label className="label">Current Class *</label><select className="input" value={form.currentClass} onChange={(e) => setForm({ ...form, currentClass: e.target.value })}>{['4', '5', '6', '7', '8', '9'].map((c) => <option key={c} value={c}>Class {c}</option>)}</select></div>
                  <div><label className="label">Section</label><input className="input" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} /></div>
                  <div><label className="label">Academic Session</label><input className="input" readOnly value={form.academicSession} /></div>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="stu-schoolName" className="label">School Name *</label>
                    <input
                      id="stu-schoolName"
                      className={getSmartInputClass(getFieldState(isValidText(form.schoolName, 2), false, Boolean(stepAttempted[1])))}
                      value={form.schoolName}
                      onBlur={() => touch('schoolName')}
                      onChange={(e) => { touch('schoolName'); setForm({ ...form, schoolName: e.target.value }); }}
                    />
                    {getFieldState(isValidText(form.schoolName, 2), false, Boolean(stepAttempted[1])) === 'invalid' && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-700">School Name is required.</p>
                    )}
                  </div>
                  <div><label className="label">Board *</label><select className="input" value={form.board} onChange={(e) => setForm({ ...form, board: e.target.value })}>{SCHOOL_BOARDS.map((b) => <option key={b}>{b}</option>)}</select></div>
                </div>
                <div>
                  <label htmlFor="stu-schoolAddress" className="label">School Address *</label>
                  <input
                    id="stu-schoolAddress"
                    className={getSmartInputClass(getFieldState(isValidText(form.schoolAddress, 3), false, Boolean(stepAttempted[1])))}
                    value={form.schoolAddress}
                    onBlur={() => touch('schoolAddress')}
                    onChange={(e) => { touch('schoolAddress'); setForm({ ...form, schoolAddress: e.target.value }); }}
                  />
                  {getFieldState(isValidText(form.schoolAddress, 3), false, Boolean(stepAttempted[1])) === 'invalid' && (
                    <p className="mt-1 text-[11px] font-semibold text-rose-700">School Address is required.</p>
                  )}
                </div>
                <div className="grid sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="stu-city" className="label">City *</label>
                    <input
                      id="stu-city"
                      className={getSmartInputClass(getFieldState(isValidText(form.city, 2), false, Boolean(stepAttempted[1])))}
                      value={form.city}
                      onBlur={() => touch('city')}
                      onChange={(e) => { touch('city'); setForm({ ...form, city: e.target.value }); }}
                    />
                    {getFieldState(isValidText(form.city, 2), false, Boolean(stepAttempted[1])) === 'invalid' && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-700">City is required.</p>
                    )}
                  </div>
                  <div><label className="label">State *</label><select className="input" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })}>{INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}</select></div>
                  <div>
                    <label htmlFor="stu-pinCode" className="label">PIN Code *</label>
                    <input
                      id="stu-pinCode"
                      maxLength={6}
                      inputMode="numeric"
                      className={getSmartInputClass(getFieldState(isValidPinCode(form.pinCode), false, Boolean(stepAttempted[1])))}
                      value={form.pinCode}
                      onBlur={() => touch('pinCode')}
                      onChange={(e) => { touch('pinCode'); setForm({ ...form, pinCode: e.target.value.replace(/\D/g, '').slice(0, 6) }); }}
                    />
                    {getFieldState(isValidPinCode(form.pinCode), false, Boolean(stepAttempted[1])) === 'invalid' && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-700">Please enter a valid 6-digit PIN code.</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Step 3: Exam Selection */}
            {step === 2 && (
              <div className="space-y-5">
                <h2 className="font-serif text-2xl font-bold text-imperial-950">Step 3: Examination Selection</h2>
                {loadingExams ? (
                  <p className="text-sm text-imperial-500">Loading available examinations…</p>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-4">
                    {exams.map((ex) => {
                      const active = form.examinationId === ex.id;
                      const elig = safeJsonParse<string[]>(ex.eligibleClasses, []);
                      const isEligible = elig.includes(form.currentClass);
                      return (
                        <button
                          key={ex.id}
                          type="button"
                          onClick={() => { setForm({ ...form, examinationId: ex.id }); setCouponState(null); setPendingOrder(null); }}
                          className={`text-left rounded-xl border p-4 transition ${
                            active ? 'border-2 border-gold-500 bg-gold-50/50 shadow-sm' : 'border-ivory-300 hover:border-imperial-300'
                          } ${!isEligible ? 'opacity-50' : ''}`}
                        >
                          <div className="flex justify-between items-center mb-1.5">
                            <span className="badge-navy">{ex.shortTitle}</span>
                            <span className="font-bold text-imperial-950">{formatCurrency(ex.fee)}</span>
                          </div>
                          <div className="font-serif text-lg font-bold text-imperial-950">{ex.title}</div>
                          <div className="text-xs text-imperial-600 mt-1">{ex.subject} • Exam: {formatDate(ex.examDate)}</div>
                          <div className="text-[11px] text-rose-700 mt-1">Deadline: {formatDate(ex.registrationCloseAt)}</div>
                          {!isEligible && <div className="text-[11px] text-rose-600 font-bold mt-1">Not eligible for Class {form.currentClass}</div>}
                        </button>
                      );
                    })}
                  </div>
                )}
                {selectedExam?.guidelinesText && (
                  <div className="rounded-xl bg-ivory-100 border border-ivory-300 p-4 text-xs text-imperial-700">
                    <div className="font-bold text-imperial-950 mb-1">Examination Guidelines ({selectedExam.shortTitle}):</div>
                    {selectedExam.guidelinesText}
                  </div>
                )}
              </div>
            )}

            {/* Step 4: Review & Pay */}
            {step === 3 && selectedExam && (
              <div className="space-y-6">
                <h2 className="font-serif text-2xl font-bold text-imperial-950">Step 4: Review Summary &amp; Payment</h2>
                <div className="grid sm:grid-cols-2 gap-4 rounded-xl bg-ivory-100 border border-ivory-300 p-4 text-sm">
                  <div><span className="text-xs text-imperial-500 block">Student</span><b>{form.fullName}</b> (Class {form.currentClass}-{form.section})</div>
                  <div><span className="text-xs text-imperial-500 block">School</span><b>{form.schoolName}</b></div>
                  <div><span className="text-xs text-imperial-500 block">Examination</span><b>{selectedExam.title}</b></div>
                  <div><span className="text-xs text-imperial-500 block">Contact</span><b>{form.email}</b> • {form.parentMobile}</div>
                </div>

                {/* Coupon */}
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Tag className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                    <input className="input pl-9 uppercase" placeholder="Coupon Code (e.g. IMPERIAL50)" value={form.couponCode} onChange={(e) => setForm({ ...form, couponCode: e.target.value })} />
                  </div>
                  <button type="button" onClick={applyCoupon} className="btn-outline">Apply Coupon</button>
                </div>
                {couponState?.message && (
                  <div className={`text-xs font-semibold ${couponState.valid ? 'text-emerald-700' : 'text-rose-700'}`}>{couponState.message}</div>
                )}

                {/* Totals */}
                <div className="rounded-xl border border-gold-300 bg-gold-50/40 p-4 space-y-2 text-sm">
                  <div className="flex justify-between"><span className="text-imperial-600">Examination Fee</span><span>{formatCurrency(baseFee)}</span></div>
                  <div className="flex justify-between"><span className="text-imperial-600">Coupon Discount</span><span className="text-emerald-700">- {formatCurrency(discount)}</span></div>
                  <div className="flex justify-between border-t border-gold-300 pt-2 text-lg font-bold text-imperial-950"><span>Total Payable</span><span>{formatCurrency(finalFee)}</span></div>
                </div>

                {/* Payment Method — STRICTLY ONLINE ONLY for individual student registrations */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="label mb-0">Select Payment Method (Online Only)</div>
                    <span className="badge-navy text-[10px]">Online Payment Only</span>
                  </div>
                  <p className="text-[11px] text-imperial-600">
                    Individual student registrations accept online payment only (UPI, Card, NetBanking). Cash payment is available exclusively for school-managed registrations through the School Portal.
                  </p>
                  <div className="grid grid-cols-3 gap-3">
                    {(['UPI', 'CARD', 'NETBANKING'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPaymentMethod(m)}
                        className={`rounded-xl border py-3 text-xs font-bold flex items-center justify-center gap-1.5 ${
                          paymentMethod === m ? 'border-2 border-imperial-950 bg-imperial-950 text-gold-300' : 'border-ivory-300 bg-white text-imperial-800'
                        }`}
                      >
                        <CreditCard className="h-4 w-4" /> {m}
                      </button>
                    ))}
                  </div>
                  <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                    <ShieldCheck className="h-3.5 w-3.5 inline mr-1" />
                    <b>Sandbox Verification Mode Active:</b> Live Razorpay credentials are not configured in <code>.env</code>. Payments are verified server-side; you may test both Confirmed Payment and Failed Payment safeguards below.
                  </div>
                </div>

                {/* B. Separate Mandatory Parent/Guardian Consent (for Students Below 18 Years) */}
                <div
                  className={`rounded-xl border p-4 space-y-3 transition ${
                    form.parentConsent
                      ? 'border-emerald-400 bg-emerald-50/30'
                      : stepAttempted[3]
                        ? 'border-rose-500 bg-rose-50/70'
                        : 'border-gold-300 bg-ivory-50/90'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-imperial-800">
                      B. Parent / Guardian Consent (Students Below 18 Years) *
                    </span>
                    <select
                      className="input py-1 px-2.5 text-xs w-40 bg-white"
                      value={guardianRelationship}
                      onChange={(e) => setGuardianRelationship(e.target.value)}
                      aria-label="Guardian relationship"
                    >
                      {GUARDIAN_RELATIONSHIPS.map((rel) => (
                        <option key={rel} value={rel}>{rel}</option>
                      ))}
                    </select>
                  </div>
                  <label className="flex items-start gap-3 cursor-pointer text-xs leading-relaxed text-imperial-900">
                    <input
                      type="checkbox"
                      checked={form.parentConsent}
                      onChange={(e) => setForm({ ...form, parentConsent: e.target.checked })}
                      className="mt-0.5 h-5 w-5 min-w-[20px] accent-imperial-950"
                      aria-required="true"
                    />
                    <span>{GUARDIAN_CONSENT_TEXT}</span>
                  </label>
                  {!form.parentConsent && stepAttempted[3] && (
                    <p role="alert" className="text-[11px] font-semibold text-rose-700">
                      Parent / Guardian consent is required for students below 18 years.
                    </p>
                  )}
                </div>

                {/* C. Separate Optional Promotional Permission (Never Required for Registration) */}
                <div className="rounded-xl border border-ivory-300 bg-white p-4">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-imperial-500 mb-2">
                    C. Optional Promotional Permission (Not Mandatory)
                  </div>
                  <label className="flex items-start gap-3 cursor-pointer text-xs leading-relaxed text-imperial-700">
                    <input
                      type="checkbox"
                      checked={promotionalPermission}
                      onChange={(e) => setPromotionalPermission(e.target.checked)}
                      className="mt-0.5 h-5 w-5 min-w-[20px] accent-imperial-950"
                    />
                    <span>{OPTIONAL_PROMO_TEXT}</span>
                  </label>
                </div>

                {/* A. Mandatory Policy Acceptance */}
                <PolicyAcceptanceCheckbox
                  id="student-policy-acceptance"
                  checked={policyAccepted}
                  onChange={(v) => {
                    setPolicyAccepted(v);
                    if (v) {
                      setPolicyError(false);
                      if (error === POLICY_VALIDATION_ERROR) setError(null);
                    }
                  }}
                  showError={policyError}
                />

                {!onlinePaymentEnabled ? (
                  <OnlinePaymentComingSoon />
                ) : (
                  <div className="flex flex-wrap gap-3 pt-2">
                    <button type="button" disabled={submitting} onClick={() => initiateAndPay('SUCCESS')} className="btn-gold flex-1 py-3">
                      {submitting ? 'Verifying Server-Side…' : `Pay ${formatCurrency(finalFee)} & Confirm`}
                    </button>
                    <button type="button" disabled={submitting} onClick={() => initiateAndPay('FAILED')} className="btn-outline text-xs border-rose-200 text-rose-700 hover:bg-rose-50">
                      Simulate Failed Payment
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Step 5: Confirmation */}
            {step === 4 && confirmed && (
              <div className="text-center py-4 space-y-5">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <CheckCircle2 className="h-9 w-9" />
                </div>
                <div>
                  <span className={confirmed.schoolVerificationRequired ? 'badge-amber mb-2' : 'badge-emerald mb-2'}>
                    {confirmed.schoolVerificationRequired ? 'PENDING SCHOOL VERIFICATION' : 'PAYMENT VERIFIED & REGISTRATION CONFIRMED'}
                  </span>
                  <h2 className="font-serif text-3xl font-bold text-imperial-950">
                    {confirmed.schoolVerificationRequired ? 'Application Submitted for School Verification!' : 'Student Registration Successfully Completed!'}
                  </h2>
                  <p className="text-sm text-imperial-600 mt-1 max-w-2xl mx-auto">
                    {confirmed.schoolVerificationRequired
                      ? "Your examination registration has been successfully submitted. Your School ID Card and registration details have been forwarded to your school's portal for verification. Your examination registration will become active after school approval."
                      : 'Your registration details have been saved successfully. Welcome to THE IMPERIAL EXPRESS Student Portal.'}
                  </p>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-left rounded-xl bg-ivory-100 border border-gold-300 p-5 text-sm">
                  <div><div className="text-xs text-imperial-500">Unique Student ID</div><div className="font-mono font-bold text-imperial-950">{confirmed.studentUid}</div></div>
                  <div><div className="text-xs text-imperial-500">Registration Number</div><div className="font-mono font-bold text-imperial-950">{confirmed.regNumber}</div></div>
                  <div><div className="text-xs text-imperial-500">Assigned Roll Number</div><div className="font-mono font-bold text-gold-700">{confirmed.rollNumber || 'Ready in Dashboard'}</div></div>
                  <div><div className="text-xs text-imperial-500">Transaction Ref</div><div className="font-mono font-bold text-emerald-700">{confirmed.transactionRef}</div></div>
                </div>

                <div className="flex flex-wrap justify-center gap-3">
                  <a href={`/api/receipts/${encodeURIComponent(confirmed.regNumber)}/pdf`} className="btn-gold">
                    <Download className="h-4 w-4" /> Download PDF Receipt
                  </a>
                  <Link href="/student" className="btn-primary">
                    Open Student Dashboard <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            )}

            {/* Footer Nav */}
            {step < 4 && (
              <div className="mt-8 pt-5 border-t border-ivory-200 flex items-center justify-between">
                <button
                  type="button"
                  disabled={step === 0}
                  onClick={() => setStep((s) => Math.max(0, s - 1))}
                  className="btn-outline py-2 px-4 text-xs disabled:opacity-40"
                >
                  <ArrowLeft className="h-4 w-4" /> Previous
                </button>
                {step < 3 && (
                  <button
                    type="button"
                    onClick={() => { if (validateStep()) setStep((s) => s + 1); }}
                    className="btn-primary py-2.5 px-6 text-xs"
                  >
                    Continue <ArrowRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}

export default function StudentRegisterPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center">Loading registration portal…</div>}>
      <StudentRegisterInner />
    </Suspense>
  );
}
