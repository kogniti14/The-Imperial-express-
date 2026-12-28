'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { INDIAN_STATES, SCHOOL_BOARDS } from '@/lib/utils';
import {
  SCHOOL_CATEGORIES,
  SCHOOL_MANAGEMENT_TYPES,
  SCHOOL_PHOTO_SLOTS,
  SCHOOL_DOC_SLOTS,
  MAX_SCHOOL_FILE_BYTES,
} from '@/lib/school-validation';
import { Building2, CheckCircle2, AlertCircle, Camera, FileText, Upload, Trash2, ShieldCheck } from 'lucide-react';
import { SchoolLogoUploader } from '@/components/SchoolLogoUploader';
import { PolicyAcceptanceCheckbox } from '@/components/PolicyAcceptanceCheckbox';
import { FormCompletionBar, PendingRequirementsBanner, getSmartInputClass } from '@/components/SmartValidation';
import {
  getFieldState,
  isValidEmail,
  isValidIndianMobile,
  isValidPinCode,
  isValidText,
  isValidUdise,
  isValidYear,
  scrollToFirstMissing,
  type RequirementItem,
} from '@/lib/smart-validation';
import { CURRENT_POLICY_VERSION, POLICY_VALIDATION_ERROR } from '@/lib/policy-constants';

/** Compress high-res camera images smoothly to clean JPEG (~1000px max edge) so uploads are fast & persistent in Cloud Vault! */
function compressImageToDataUri(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file content.'));
      img.onload = () => {
        const maxEdge = 1000;
        let { width, height } = img;
        if (width > maxEdge || height > maxEdge) {
          const ratio = Math.min(maxEdge / width, maxEdge / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function readFileAsDataUri(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}

export default function SchoolRegisterPage() {
  const [form, setForm] = useState({
    schoolName: '',
    udiseCode: '',
    registrationCode: '',
    schoolCategory: 'Private',
    managementType: 'Private Unaided',
    schoolBoard: 'CBSE',
    affiliationNumber: '',
    yearEstablished: '',
    schoolAddress: '',
    city: '',
    district: '',
    block: '',
    state: 'Delhi (NCT)',
    pinCode: '',
    schoolEmail: '',
    schoolContactNumber: '',
    principalName: '',
    principalContact: '',
    coordinatorName: '',
    coordinatorEmail: '',
    coordinatorContact: '',
    schoolWebsite: '',
    totalStudentStrength: '500',
    password: '',
  });

  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [documents, setDocuments] = useState<Record<string, { fileName: string; dataUri: string }>>({});
  const [logoDataUri, setLogoDataUri] = useState('');
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [policyError, setPolicyError] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const touch = (k: string) => setTouched((t) => ({ ...t, [k]: true }));
  const [udiseCheck, setUdiseCheck] = useState<{ checking?: boolean; ok?: boolean; msg?: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<any>(null);

  const schoolRequirements: RequirementItem[] = useMemo(() => {
    const reqPhotos = SCHOOL_PHOTO_SLOTS.filter((s) => s.required);
    const reqDocs = SCHOOL_DOC_SLOTS.filter((s) => s.required);
    return [
      { id: 'sch-name', label: 'School Name', valid: isValidText(form.schoolName, 3), error: 'School Name is required.' },
      { id: 'sch-udise', label: 'UDISE Code', valid: isValidUdise(form.udiseCode) && udiseCheck?.ok !== false, error: 'Please enter a valid unique 11-digit UDISE Code.' },
      { id: 'sch-regCode', label: 'Reg Code', valid: isValidText(form.registrationCode, 3), error: 'School Registration / Recognition Code is required.' },
      { id: 'sch-year', label: 'Year Est.', valid: isValidYear(form.yearEstablished), error: 'Please enter a valid Year of Establishment.' },
      { id: 'sch-address', label: 'Address', valid: isValidText(form.schoolAddress, 5), error: 'Full school address is required.' },
      { id: 'sch-district', label: 'District', valid: isValidText(form.district, 2), error: 'District is required.' },
      { id: 'sch-block', label: 'Block', valid: isValidText(form.block, 2), error: 'Block is required.' },
      { id: 'sch-city', label: 'City', valid: isValidText(form.city, 2), error: 'City / Town is required.' },
      { id: 'sch-pin', label: 'PIN Code', valid: isValidPinCode(form.pinCode), error: 'Please enter a valid 6-digit PIN code.' },
      { id: 'sch-email', label: 'School Email', valid: isValidEmail(form.schoolEmail), error: 'Please enter a valid official school email address.' },
      { id: 'sch-phone', label: 'School Phone', valid: isValidIndianMobile(form.schoolContactNumber), error: 'Please enter a valid 10-digit school contact number.' },
      { id: 'sch-principal', label: 'Principal', valid: isValidText(form.principalName, 2), error: 'Principal / Headmaster Name is required.' },
      { id: 'sch-principalPhone', label: 'Principal Phone', valid: isValidIndianMobile(form.principalContact), error: 'Please enter a valid 10-digit Principal contact number.' },
      { id: 'sch-coord', label: 'Coordinator', valid: isValidText(form.coordinatorName, 2), error: 'Authorised Coordinator Name is required.' },
      { id: 'sch-coordEmail', label: 'Coord Email', valid: isValidEmail(form.coordinatorEmail), error: 'Please enter a valid Coordinator email address.' },
      { id: 'sch-coordPhone', label: 'Coord Phone', valid: isValidIndianMobile(form.coordinatorContact), error: 'Please enter a valid 10-digit Coordinator contact number.' },
      { id: 'sch-password', label: 'Password', valid: form.password.length >= 6, error: 'Create a portal password (min 6 characters).' },
      { id: 'sch-logo', label: 'School Logo', valid: Boolean(logoDataUri), error: 'School Logo is mandatory.' },
      ...reqPhotos.map((slot) => ({
        id: `sch-photo-${slot.key}`,
        label: slot.label.replace(' Photograph', ''),
        valid: Boolean(photos[slot.key]),
        error: `Please upload ${slot.label}.`,
      })),
      ...reqDocs.map((slot) => ({
        id: `sch-doc-${slot.key}`,
        label: slot.label.replace('School ', '').replace(' / Recognition Certificate', ' Cert').replace(' Authorization Letter', ' Letter'),
        valid: Boolean(documents[slot.key]?.dataUri),
        error: `Please upload ${slot.label}.`,
      })),
      { id: 'school-policy-acceptance', label: 'Policy Acceptance', valid: Boolean(policyAccepted), error: 'Please accept all required policies.' },
    ];
  }, [form, udiseCheck, logoDataUri, photos, documents, policyAccepted]);

  const schoolMissing = schoolRequirements.filter((r) => !r.valid);
  const fState = (valid: boolean, key: string) => getFieldState(valid, Boolean(touched[key]), submitAttempted);

  // Live 11-digit UDISE format + duplicate check
  useEffect(() => {
    const clean = form.udiseCode.replace(/\D/g, '');
    if (!clean) { setUdiseCheck(null); return; }
    if (clean.length !== 11) {
      setUdiseCheck({ ok: false, msg: `Enter exactly 11 digits (${clean.length}/11 entered)` });
      return;
    }
    const timer = setTimeout(async () => {
      setUdiseCheck({ checking: true, msg: 'Checking format & availability…' });
      try {
        const res = await fetch(`/api/schools/check-udise?code=${encodeURIComponent(clean)}`);
        const d = await res.json();
        setUdiseCheck({ ok: Boolean(d.validFormat && !d.exists), msg: d.message });
      } catch {
        setUdiseCheck(null);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [form.udiseCode]);

  async function onPhotoSelect(key: string, file?: File) {
    setError(null);
    if (!file) return;
    if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type.toLowerCase())) {
      setError('School photographs must be JPG, JPEG, PNG, or WEBP.');
      return;
    }
    if (file.size > MAX_SCHOOL_FILE_BYTES) {
      setError('Maximum photograph size is 5 MB per image.');
      return;
    }
    try {
      const uri = await compressImageToDataUri(file);
      setPhotos((prev) => ({ ...prev, [key]: uri }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process image.');
    }
  }

  async function onDocSelect(key: string, file?: File) {
    setError(null);
    if (!file) return;
    const allowed = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type.toLowerCase())) {
      setError('Verification documents must be PDF, JPG, JPEG, PNG, or WEBP.');
      return;
    }
    if (file.size > MAX_SCHOOL_FILE_BYTES) {
      setError('Maximum document file size is 5 MB.');
      return;
    }
    try {
      const uri = file.type.startsWith('image/')
        ? await compressImageToDataUri(file)
        : await readFileAsDataUri(file);
      setDocuments((prev) => ({ ...prev, [key]: { fileName: file.name, dataUri: uri } }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process document.');
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitAttempted(true);
    if (schoolMissing.length > 0) {
      if (!policyAccepted) setPolicyError(true);
      setError(schoolMissing[0].error);
      scrollToFirstMissing(schoolMissing);
      return;
    }
    setPolicyError(false);

    setLoading(true);
    try {
      const res = await fetch('/api/register/school', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          photos,
          documents,
          logoDataUri: logoDataUri || null,
          policyAccepted: true,
          policyVersion: CURRENT_POLICY_VERSION,
        }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Submission failed.');
      else setSubmitted(data.school);
    } catch {
      setError('Unable to reach server.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicLayout>
      <PageHero
        badge="Partner School Onboarding • Institutional Verification"
        title="Register Your School"
        subtitle="Complete official institutional details, 11-digit UDISE Code, Registration Code, infrastructure photographs, and verification documents."
      />
      <section className="py-12">
        <div className="container-page max-w-5xl">
          {submitted ? (
            <div className="card text-center py-10 space-y-4 border-2 border-emerald-300">
              <CheckCircle2 className="h-14 w-14 text-emerald-600 mx-auto" />
              <span className="badge-amber">PENDING VERIFICATION</span>
              <h2 className="font-serif text-3xl font-bold text-imperial-950">{submitted.schoolName}</h2>
              <p className="text-sm text-imperial-600 max-w-xl mx-auto">
                Unique School Code: <b className="font-mono text-imperial-950 bg-gold-100 px-2 py-0.5 rounded">{submitted.schoolCode}</b><br />
                UDISE Code: <b className="font-mono text-imperial-950">{submitted.udiseCode}</b> · Reg Code: <b className="font-mono text-imperial-950">{submitted.registrationCode}</b><br />
                Uploaded: <b>{submitted.photosUploaded} Infrastructure Photos</b> &amp; <b>{submitted.docsUploaded} Verification Documents</b>.<br />
                <span className="block mt-2 text-xs text-rose-700 font-semibold">
                  School Portal login unlocks after THE IMPERIAL EXPRESS Council verifies your submitted details, photographs, and documents. Confirmation sent to {submitted.schoolEmail}.
                </span>
              </p>
              <div className="flex justify-center gap-3 pt-2">
                <Link href="/login/school" className="btn-primary">School Login</Link>
                <Link href="/" className="btn-outline">Return Home</Link>
              </div>
            </div>
          ) : (
            <form onSubmit={submit} noValidate className="space-y-6">
              <FormCompletionBar title="School Registration Completion" items={schoolRequirements} />

              {submitAttempted && schoolMissing.length > 0 && (
                <PendingRequirementsBanner
                  missing={schoolMissing}
                  heading="Please complete the following mandatory school registration requirements:"
                />
              )}

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800 flex items-center gap-2 sticky top-20 z-20 shadow">
                  <AlertCircle className="h-4 w-4 shrink-0" /> {error}
                </div>
              )}

              {/* Section 1: Official School Information */}
              <div className="card p-6 sm:p-8 shadow-imperial space-y-5">
                <div className="flex items-center gap-3 border-b border-ivory-200 pb-4">
                  <Building2 className="h-6 w-6 text-gold-600" />
                  <div>
                    <h2 className="font-serif text-2xl font-bold text-imperial-950">1. Official School Information</h2>
                    <div className="text-xs text-imperial-500">All fields marked * are mandatory for institutional verification</div>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label htmlFor="sch-name" className="label">School Name *</label>
                    <input id="sch-name" required className={getSmartInputClass(fState(isValidText(form.schoolName, 3), 'schoolName'))} value={form.schoolName} onBlur={() => touch('schoolName')} onChange={(e) => { touch('schoolName'); setForm({ ...form, schoolName: e.target.value }); }} />
                    {fState(isValidText(form.schoolName, 3), 'schoolName') === 'invalid' && <p className="mt-1 text-[11px] font-semibold text-rose-700">School Name is required.</p>}
                  </div>
                  <div>
                    <label htmlFor="sch-udise" className="label">UDISE Code (11 Digits) *</label>
                    <input
                      id="sch-udise"
                      required
                      maxLength={11}
                      inputMode="numeric"
                      className={getSmartInputClass(fState(isValidUdise(form.udiseCode) && udiseCheck?.ok !== false, 'udiseCode'), 'font-mono')}
                      placeholder="e.g. 07080102345"
                      value={form.udiseCode}
                      onBlur={() => touch('udiseCode')}
                      onChange={(e) => { touch('udiseCode'); setForm({ ...form, udiseCode: e.target.value.replace(/\D/g, '').slice(0, 11) }); }}
                    />
                    {udiseCheck && (
                      <div className={`text-[10px] mt-1 font-semibold ${udiseCheck.ok ? 'text-emerald-700' : udiseCheck.checking ? 'text-imperial-500' : 'text-rose-700'}`}>
                        {udiseCheck.msg}
                      </div>
                    )}
                    {!udiseCheck && fState(isValidUdise(form.udiseCode), 'udiseCode') === 'invalid' && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-700">Please enter a valid 11-digit UDISE Code.</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="sch-regCode" className="label">School Registration / Recognition Code *</label>
                    <input id="sch-regCode" required className={getSmartInputClass(fState(isValidText(form.registrationCode, 3), 'registrationCode'), 'font-mono')} placeholder="Official reg. number" value={form.registrationCode} onBlur={() => touch('registrationCode')} onChange={(e) => { touch('registrationCode'); setForm({ ...form, registrationCode: e.target.value }); }} />
                    {fState(isValidText(form.registrationCode, 3), 'registrationCode') === 'invalid' && <p className="mt-1 text-[11px] font-semibold text-rose-700">Registration Code is required.</p>}
                  </div>
                  <div>
                    <label htmlFor="sch-year" className="label">Year of Establishment *</label>
                    <input id="sch-year" required type="number" min={1800} max={new Date().getFullYear()} className={getSmartInputClass(fState(isValidYear(form.yearEstablished), 'yearEstablished'))} placeholder="e.g. 1998" value={form.yearEstablished} onBlur={() => touch('yearEstablished')} onChange={(e) => { touch('yearEstablished'); setForm({ ...form, yearEstablished: e.target.value }); }} />
                    {fState(isValidYear(form.yearEstablished), 'yearEstablished') === 'invalid' && <p className="mt-1 text-[11px] font-semibold text-rose-700">Enter a valid year (1800–{new Date().getFullYear()}).</p>}
                  </div>
                  <div>
                    <label className="label">School Category *</label>
                    <select className="input" value={form.schoolCategory} onChange={(e) => setForm({ ...form, schoolCategory: e.target.value })}>
                      {SCHOOL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="label">School Management Type *</label>
                    <select className="input" value={form.managementType} onChange={(e) => setForm({ ...form, managementType: e.target.value })}>
                      {SCHOOL_MANAGEMENT_TYPES.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="label">School Board *</label>
                    <select className="input" value={form.schoolBoard} onChange={(e) => setForm({ ...form, schoolBoard: e.target.value })}>
                      {SCHOOL_BOARDS.map((b) => <option key={b}>{b}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="label">Affiliation Number (if applicable)</label>
                    <input className="input font-mono" placeholder="e.g. 2730145" value={form.affiliationNumber} onChange={(e) => setForm({ ...form, affiliationNumber: e.target.value })} />
                  </div>
                  <div>
                    <label className="label">Total Student Strength *</label>
                    <input required type="number" min={10} className="input" value={form.totalStudentStrength} onChange={(e) => setForm({ ...form, totalStudentStrength: e.target.value })} />
                  </div>
                  <div>
                    <label className="label">School Website (Optional)</label>
                    <input className="input" placeholder="https://" value={form.schoolWebsite} onChange={(e) => setForm({ ...form, schoolWebsite: e.target.value })} />
                  </div>

                  <div className="sm:col-span-2 lg:col-span-3">
                    <label htmlFor="sch-address" className="label">School Address *</label>
                    <input id="sch-address" required className={getSmartInputClass(fState(isValidText(form.schoolAddress, 5), 'schoolAddress'))} value={form.schoolAddress} onBlur={() => touch('schoolAddress')} onChange={(e) => { touch('schoolAddress'); setForm({ ...form, schoolAddress: e.target.value }); }} />
                  </div>
                  <div><label className="label">State *</label><select className="input" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })}>{INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}</select></div>
                  <div><label htmlFor="sch-district" className="label">District *</label><input id="sch-district" required className={getSmartInputClass(fState(isValidText(form.district, 2), 'district'))} value={form.district} onBlur={() => touch('district')} onChange={(e) => { touch('district'); setForm({ ...form, district: e.target.value }); }} /></div>
                  <div><label htmlFor="sch-block" className="label">Block *</label><input id="sch-block" required className={getSmartInputClass(fState(isValidText(form.block, 2), 'block'))} value={form.block} onBlur={() => touch('block')} onChange={(e) => { touch('block'); setForm({ ...form, block: e.target.value }); }} /></div>
                  <div><label htmlFor="sch-city" className="label">City / Town *</label><input id="sch-city" required className={getSmartInputClass(fState(isValidText(form.city, 2), 'city'))} value={form.city} onBlur={() => touch('city')} onChange={(e) => { touch('city'); setForm({ ...form, city: e.target.value }); }} /></div>
                  <div><label htmlFor="sch-pin" className="label">PIN Code *</label><input id="sch-pin" required maxLength={6} inputMode="numeric" className={getSmartInputClass(fState(isValidPinCode(form.pinCode), 'pinCode'), 'font-mono')} value={form.pinCode} onBlur={() => touch('pinCode')} onChange={(e) => { touch('pinCode'); setForm({ ...form, pinCode: e.target.value.replace(/\D/g, '').slice(0, 6) }); }} /></div>
                  <div><label htmlFor="sch-email" className="label">Official School Email *</label><input id="sch-email" required type="email" className={getSmartInputClass(fState(isValidEmail(form.schoolEmail), 'schoolEmail'))} value={form.schoolEmail} onBlur={() => touch('schoolEmail')} onChange={(e) => { touch('schoolEmail'); setForm({ ...form, schoolEmail: e.target.value }); }} /></div>
                  <div><label htmlFor="sch-phone" className="label">School Contact Number *</label><input id="sch-phone" required maxLength={10} inputMode="numeric" className={getSmartInputClass(fState(isValidIndianMobile(form.schoolContactNumber), 'schoolContactNumber'))} value={form.schoolContactNumber} onBlur={() => touch('schoolContactNumber')} onChange={(e) => { touch('schoolContactNumber'); setForm({ ...form, schoolContactNumber: e.target.value.replace(/\D/g, '').slice(0, 10) }); }} /></div>
                  <div><label htmlFor="sch-principal" className="label">Principal / Headmaster Name *</label><input id="sch-principal" required className={getSmartInputClass(fState(isValidText(form.principalName, 2), 'principalName'))} value={form.principalName} onBlur={() => touch('principalName')} onChange={(e) => { touch('principalName'); setForm({ ...form, principalName: e.target.value }); }} /></div>
                  <div><label htmlFor="sch-principalPhone" className="label">Principal Contact Number *</label><input id="sch-principalPhone" required maxLength={10} inputMode="numeric" className={getSmartInputClass(fState(isValidIndianMobile(form.principalContact), 'principalContact'))} value={form.principalContact} onBlur={() => touch('principalContact')} onChange={(e) => { touch('principalContact'); setForm({ ...form, principalContact: e.target.value.replace(/\D/g, '').slice(0, 10) }); }} /></div>
                  <div><label htmlFor="sch-coord" className="label">Authorised Coordinator Name *</label><input id="sch-coord" required className={getSmartInputClass(fState(isValidText(form.coordinatorName, 2), 'coordinatorName'))} value={form.coordinatorName} onBlur={() => touch('coordinatorName')} onChange={(e) => { touch('coordinatorName'); setForm({ ...form, coordinatorName: e.target.value }); }} /></div>
                  <div><label htmlFor="sch-coordEmail" className="label">Coordinator Email Address *</label><input id="sch-coordEmail" required type="email" className={getSmartInputClass(fState(isValidEmail(form.coordinatorEmail), 'coordinatorEmail'))} value={form.coordinatorEmail} onBlur={() => touch('coordinatorEmail')} onChange={(e) => { touch('coordinatorEmail'); setForm({ ...form, coordinatorEmail: e.target.value }); }} /></div>
                  <div><label htmlFor="sch-coordPhone" className="label">Coordinator Contact Number *</label><input id="sch-coordPhone" required maxLength={10} inputMode="numeric" className={getSmartInputClass(fState(isValidIndianMobile(form.coordinatorContact), 'coordinatorContact'))} value={form.coordinatorContact} onBlur={() => touch('coordinatorContact')} onChange={(e) => { touch('coordinatorContact'); setForm({ ...form, coordinatorContact: e.target.value.replace(/\D/g, '').slice(0, 10) }); }} /></div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label htmlFor="sch-password" className="label">Create School Portal Password *</label>
                    <input id="sch-password" required type="password" minLength={6} className={getSmartInputClass(fState(form.password.length >= 6, 'password'))} placeholder="Minimum 6 characters" value={form.password} onBlur={() => touch('password')} onChange={(e) => { touch('password'); setForm({ ...form, password: e.target.value }); }} />
                    {fState(form.password.length >= 6, 'password') === 'invalid' && <p className="mt-1 text-[11px] font-semibold text-rose-700">Password must be at least 6 characters.</p>}
                  </div>
                </div>

                <div className="rounded-xl bg-ivory-100 border border-ivory-300 px-3.5 py-2.5 text-[11px] text-imperial-600 flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 text-gold-700 shrink-0 mt-0.5" />
                  <span>Format validation checks the 11-digit UDISE structure and prevents duplicates. Official verification is performed manually by THE IMPERIAL EXPRESS Council (not via an external government API).</span>
                </div>

                <div id="sch-logo" className={`rounded-xl border transition ${logoDataUri ? 'border-emerald-400 bg-emerald-50/20 p-2' : submitAttempted ? 'border-rose-400 bg-rose-50/40 p-2' : 'border-transparent'}`}>
                  <SchoolLogoUploader
                    value={logoDataUri}
                    onChange={setLogoDataUri}
                    required={true}
                    label="Official School Logo (Mandatory)"
                    helper="Uploading your school's official logo is mandatory. This logo will automatically appear alongside THE IMPERIAL EXPRESS branding on all applicable documents issued to your school's students."
                  />
                </div>
              </div>

              {/* Section 2: SCHOOL INFRASTRUCTURE PHOTOGRAPHS */}
              <div className="card p-6 sm:p-8 shadow-imperial space-y-5">
                <div className="flex items-center gap-3 border-b border-ivory-200 pb-4">
                  <Camera className="h-6 w-6 text-gold-600" />
                  <div>
                    <h2 className="font-serif text-2xl font-bold text-imperial-950">2. School Infrastructure Photographs</h2>
                    <div className="text-xs text-imperial-500">Front View, Entrance / Name Board &amp; 2 Classrooms are mandatory · remaining facilities optional (JPG, JPEG, PNG, WEBP · max 5 MB)</div>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {SCHOOL_PHOTO_SLOTS.map((slot) => {
                    const preview = photos[slot.key];
                    return (
                      <div
                        key={slot.key}
                        id={`sch-photo-${slot.key}`}
                        className={`rounded-xl border p-3 space-y-2 text-xs transition ${
                          preview
                            ? 'border-emerald-400 bg-emerald-50/40'
                            : slot.required && submitAttempted
                              ? 'border-rose-400 bg-rose-50/60'
                              : slot.required
                                ? 'border-gold-300 bg-gold-50/30'
                                : 'border-ivory-300 bg-ivory-50/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-bold text-imperial-950 leading-tight">{slot.label} {slot.required && <span className="text-rose-600">*</span>}</div>
                          <span className={slot.required ? 'badge-amber text-[9px]' : 'badge-navy text-[9px]'}>{slot.required ? 'Required' : 'Optional'}</span>
                        </div>
                        <p className="text-[10px] text-imperial-500 leading-snug">{slot.description}</p>
                        {preview ? (
                          <div className="space-y-2">
                            <img src={preview} alt={slot.label} className="w-full h-32 object-cover rounded-lg border border-ivory-300" />
                            <div className="flex gap-2">
                              <label className="btn-outline py-1 px-2 text-[10px] cursor-pointer flex-1 justify-center">
                                Replace
                                <input type="file" accept=".jpg,.jpeg,.png,.webp,image/*" className="hidden" onChange={(e) => onPhotoSelect(slot.key, e.target.files?.[0])} />
                              </label>
                              <button type="button" onClick={() => setPhotos((p) => { const n = { ...p }; delete n[slot.key]; return n; })} className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-rose-700">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <label className="flex flex-col items-center justify-center h-28 rounded-lg border-2 border-dashed border-ivory-400 bg-white hover:bg-ivory-50 cursor-pointer text-imperial-500 gap-1">
                            <Upload className="h-5 w-5 text-gold-700" />
                            <span className="font-semibold text-[11px]">Upload Photo</span>
                            <input type="file" accept=".jpg,.jpeg,.png,.webp,image/*" className="hidden" onChange={(e) => onPhotoSelect(slot.key, e.target.files?.[0])} />
                          </label>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Section 3: SCHOOL VERIFICATION DOCUMENTS */}
              <div className="card p-6 sm:p-8 shadow-imperial space-y-5">
                <div className="flex items-center gap-3 border-b border-ivory-200 pb-4">
                  <FileText className="h-6 w-6 text-gold-600" />
                  <div>
                    <h2 className="font-serif text-2xl font-bold text-imperial-950">3. School Verification Documents</h2>
                    <div className="text-xs text-imperial-500">Private documents accessible only to authorised council administrators (PDF, JPG, JPEG, PNG, WEBP · max 5 MB)</div>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  {SCHOOL_DOC_SLOTS.map((slot) => {
                    const doc = documents[slot.key];
                    return (
                      <div
                        key={slot.key}
                        id={`sch-doc-${slot.key}`}
                        className={`rounded-xl border p-3.5 space-y-2 text-xs transition ${
                          doc
                            ? 'border-emerald-400 bg-emerald-50/40'
                            : slot.required && submitAttempted
                              ? 'border-rose-400 bg-rose-50/60'
                              : slot.required
                                ? 'border-gold-300 bg-gold-50/30'
                                : 'border-ivory-300 bg-ivory-50/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-bold text-imperial-950">{slot.label} {slot.required && <span className="text-rose-600">*</span>}</div>
                          <span className={slot.required ? 'badge-amber text-[9px]' : 'badge-navy text-[9px]'}>{slot.required ? 'Required' : 'Optional'}</span>
                        </div>
                        <p className="text-[10px] text-imperial-500">{slot.description}</p>
                        {doc ? (
                          <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2">
                            <span className="truncate font-semibold text-emerald-900">{doc.fileName}</span>
                            <button type="button" onClick={() => setDocuments((d) => { const n = { ...d }; delete n[slot.key]; return n; })} className="text-rose-700 hover:underline shrink-0">Remove</button>
                          </div>
                        ) : (
                          <label className="btn-outline w-full py-2 text-xs cursor-pointer justify-center">
                            <Upload className="h-3.5 w-3.5" /> Select Document
                            <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*" className="hidden" onChange={(e) => onDocSelect(slot.key, e.target.files?.[0])} />
                          </label>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <PolicyAcceptanceCheckbox
                id="school-policy-acceptance"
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

              <button type="submit" disabled={loading} className="btn-gold w-full py-3.5 text-sm font-bold shadow-lg">
                {loading ? 'Submitting School Verification Package…' : 'Submit School Registration for Verification'}
              </button>
            </form>
          )}
        </div>
      </section>
    </PublicLayout>
  );
}
