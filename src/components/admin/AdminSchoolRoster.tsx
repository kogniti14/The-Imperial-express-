'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft, Award, Building2, CheckCircle2, Download,
  FileBadge, PenSquare, Users, IdCard, AlertCircle, GraduationCap, Plus, Trash2,
} from 'lucide-react';
import { formatDate } from '@/lib/utils';
import { AdminSchoolVerification } from './AdminSchoolVerification';
import { AdminSchoolLogoPanel } from './AdminSchoolLogoPanel';
import { DualBrandHeader } from '@/components/DualBrandHeader';

async function adminPost(payload: Record<string, unknown>) {
  const res = await fetch('/api/admin/manage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export function AdminSchoolRoster({
  schoolId,
  role,
  onBack,
  notify,
}: {
  schoolId: string;
  role: string;
  onBack: () => void;
  notify: (m: string) => void;
}) {
  const isSuper = role === 'SUPER_ADMIN';
  const [innerTab, setInnerTab] = useState<'students' | 'teachers' | 'verification' | 'branding'>('students');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [school, setSchool] = useState<any>(null);
  const [students, setStudents] = useState<any[]>([]);
  const [teachers, setTeachers] = useState<any[]>([]);
  const [teacherForm, setTeacherForm] = useState({ fullName: '', email: '', mobile: '', designation: 'Olympiad Coordinator', subject: 'Mathematics', experienceYears: '5', cooperationNote: '' });
  const [editingReg, setEditingReg] = useState<any>(null);
  const [marksForm, setMarksForm] = useState({ marksObtained: '', totalMarks: '100', reason: 'Copy checked by evaluation team', published: true });
  const [certModal, setCertModal] = useState<{ student: any; reg: any } | null>(null);
  const [certCategory, setCertCategory] = useState('MERIT');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/schools/${schoolId}/students`);
      const json = await res.json();
      if (!res.ok) setError(json.error || 'Could not load school students.');
      else {
        setSchool(json.school);
        setStudents(Array.isArray(json.students) ? json.students : []);
        setTeachers(Array.isArray(json.teachers) ? json.teachers : []);
      }
    } catch {
      setError('Network error while loading school roster.');
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveMarks(e: React.FormEvent) {
    e.preventDefault();
    if (!editingReg) return;
    setSaving(true);
    try {
      const hasExisting = Boolean(editingReg.result?.id);
      const res = hasExisting
        ? await adminPost({
            entity: 'results',
            action: 'correct_marks',
            id: editingReg.result.id,
            data: {
              marksObtained: Number(marksForm.marksObtained),
              reason: marksForm.reason || 'Evaluation team marks update',
              published: marksForm.published,
            },
          })
        : await adminPost({
            entity: 'results',
            action: 'create_manual',
            data: {
              regNumber: editingReg.regNumber,
              marksObtained: Number(marksForm.marksObtained),
              totalMarks: Number(marksForm.totalMarks || editingReg.examination?.totalMarks || 100),
              published: marksForm.published,
            },
          });

      if (res.success) {
        notify(`Marks saved for ${editingReg.regNumber} and ranks recalculated!`);
        setEditingReg(null);
        await load();
      } else {
        notify(res.error || 'Could not update marks.');
      }
    } finally {
      setSaving(false);
    }
  }

  async function issueCertificate(e: React.FormEvent) {
    e.preventDefault();
    if (!certModal) return;
    setSaving(true);
    try {
      const res = await adminPost({
        entity: 'certificates',
        action: 'issue_for_registration',
        data: {
          registrationId: certModal.reg.id,
          category: certCategory,
        },
      });
      if (res.success) {
        notify(`Certificate issued (${res.item?.verificationCode}) for ${certModal.student.fullName}!`);
        setCertModal(null);
        await load();
      } else {
        notify(res.error || 'Could not issue certificate.');
      }
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="card text-center py-12 text-sm text-imperial-500">Loading school students and evaluation records…</div>;
  }

  if (error || !school) {
    return (
      <div className="card space-y-4">
        <button onClick={onBack} className="btn-outline py-1.5 px-3 text-xs"><ArrowLeft className="h-3.5 w-3.5" /> Back to Schools</button>
        <div className="text-sm text-rose-700 flex items-center gap-2"><AlertCircle className="h-4 w-4" /> {error || 'School not found.'}</div>
      </div>
    );
  }

  async function addTeacher(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/school/teachers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...teacherForm, schoolId }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        notify(`Teacher added (${json.teacher.teacherCode}).`);
        setTeacherForm({ fullName: '', email: '', mobile: '', designation: 'Olympiad Coordinator', subject: 'Mathematics', experienceYears: '5', cooperationNote: '' });
        await load();
      } else notify(json.error || 'Could not add teacher.');
    } finally {
      setSaving(false);
    }
  }

  async function issueTeacherCert(teacher: any) {
    setSaving(true);
    try {
      const res = await adminPost({
        entity: 'certificates',
        action: 'issue_for_teacher',
        data: { schoolTeacherId: teacher.id },
      });
      if (res.success) {
        notify(`Appreciation Certificate issued (${res.item?.verificationCode}) for ${teacher.fullName}!`);
        await load();
      } else notify(res.error || 'Could not issue certificate.');
    } finally {
      setSaving(false);
    }
  }

  const allRegs = students.flatMap((s) => s.registrations || []);
  const paidCount = allRegs.filter((r: any) => r.paymentStatus === 'PAID').length;
  const evaluatedCount = allRegs.filter((r: any) => Boolean(r.result)).length;
  const certCount = students.reduce((acc, s) => acc + (s.certificates?.length || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button onClick={onBack} className="btn-outline py-2 px-4 text-xs">
          <ArrowLeft className="h-4 w-4" /> Back to All Schools
        </button>
        <span className="badge-gold">Evaluation Team Workspace • Super Admin Controlled</span>
      </div>

      {/* School Overview Header */}
      <div className="card border-gold-300 bg-gradient-to-br from-imperial-950 to-imperial-900 text-ivory-50 p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <DualBrandHeader
              schoolId={school.id}
              schoolName={school.schoolName}
              schoolCode={school.schoolCode}
              schoolLogoStatus={school.logoStatus}
              schoolLogoUrl={school.logoStatus === 'APPROVED' && school.hasLogo ? `/api/schools/${encodeURIComponent(school.id)}/logo?v=${school.logoVersion || 0}` : null}
              size="md"
              theme="dark"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="font-mono text-xs font-bold bg-white/10 px-2.5 py-0.5 rounded text-gold-300">{school.schoolCode}</span>
                <span className={school.status === 'APPROVED' ? 'badge-emerald' : 'badge-amber'}>{school.status}</span>
                <span className="text-xs text-imperial-200">{school.schoolBoard}</span>
              </div>
              <h2 className="font-serif text-3xl font-bold">{school.schoolName}</h2>
              <p className="text-xs text-imperial-200 mt-1">
                Principal: {school.principalName} • {school.schoolEmail} • {school.schoolContactNumber}
              </p>
              <p className="text-xs text-imperial-300">
                {school.schoolAddress}, {school.city}, {school.district}, {school.state} – {school.pinCode}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center shrink-0">
            {[
              { label: 'Students', val: students.length },
              { label: 'Teachers', val: teachers.length },
              { label: 'Marks Entered', val: evaluatedCount },
              { label: 'Certificates', val: certCount },
            ].map((k) => (
              <div key={k.label} className="rounded-xl bg-white/10 px-3.5 py-2.5 border border-white/15">
                <div className="font-serif text-2xl font-bold text-gold-300">{k.val}</div>
                <div className="text-[10px] uppercase tracking-wider text-imperial-200">{k.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Inner Tab Switcher */}
      <div className="flex flex-wrap gap-2 border-b border-ivory-300 pb-3">
        <button
          type="button"
          onClick={() => setInnerTab('students')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
            innerTab === 'students' ? 'bg-imperial-950 text-gold-300 shadow-sm' : 'bg-white border border-ivory-300 text-imperial-800 hover:border-gold-400'
          }`}
        >
          <Users className="h-4 w-4" /> Students &amp; Evaluation ({students.length})
        </button>
        <button
          type="button"
          onClick={() => setInnerTab('teachers')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
            innerTab === 'teachers' ? 'bg-imperial-950 text-gold-300 shadow-sm' : 'bg-white border border-ivory-300 text-imperial-800 hover:border-gold-400'
          }`}
        >
          <GraduationCap className="h-4 w-4" /> Teachers &amp; Appreciation ({teachers.length})
        </button>
        <button
          type="button"
          onClick={() => setInnerTab('verification')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
            innerTab === 'verification' ? 'bg-imperial-950 text-gold-300 shadow-sm' : 'bg-white border border-ivory-300 text-imperial-800 hover:border-gold-400'
          }`}
        >
          <Building2 className="h-4 w-4" /> UDISE, Docs &amp; School Gallery
        </button>
        <button
          type="button"
          onClick={() => setInnerTab('branding')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
            innerTab === 'branding' ? 'bg-imperial-950 text-gold-300 shadow-sm' : 'bg-white border border-ivory-300 text-imperial-800 hover:border-gold-400'
          }`}
        >
          <Award className="h-4 w-4" /> Logo &amp; Dual Branding
        </button>
      </div>

      {innerTab === 'verification' && (
        <AdminSchoolVerification schoolId={schoolId} notify={notify} onStatusChanged={load} />
      )}

      {innerTab === 'branding' && (
        <AdminSchoolLogoPanel focusSchoolId={schoolId} notify={notify} onUpdated={load} />
      )}

      {/* Inline Marks Entry / Update Modal */}
      {editingReg && (
        <form onSubmit={saveMarks} className="card border-2 border-gold-400 bg-gold-50/40 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="badge-navy mb-1">Copy Evaluation &amp; Marks Update</span>
              <h3 className="font-serif text-xl font-bold text-imperial-950">
                {editingReg.studentName} — {editingReg.examination?.shortTitle} ({editingReg.regNumber})
              </h3>
            </div>
            <button type="button" onClick={() => setEditingReg(null)} className="text-xs font-bold text-imperial-600 hover:underline">Cancel</button>
          </div>
          <div className="grid sm:grid-cols-4 gap-3">
            <div>
              <label className="label">Marks Obtained *</label>
              <input required type="number" step="0.25" min="0" max={marksForm.totalMarks} className="input bg-white" value={marksForm.marksObtained} onChange={(e) => setMarksForm({ ...marksForm, marksObtained: e.target.value })} />
            </div>
            <div>
              <label className="label">Total Marks *</label>
              <input required type="number" min="1" className="input bg-white" value={marksForm.totalMarks} disabled={Boolean(editingReg.result?.id)} onChange={(e) => setMarksForm({ ...marksForm, totalMarks: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Evaluation / Audit Note</label>
              <input className="input bg-white" value={marksForm.reason} onChange={(e) => setMarksForm({ ...marksForm, reason: e.target.value })} />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-imperial-800 cursor-pointer">
              <input type="checkbox" className="accent-imperial-900" checked={marksForm.published} onChange={(e) => setMarksForm({ ...marksForm, published: e.target.checked })} />
              Publish result immediately on Student &amp; Results portal
            </label>
            <button type="submit" disabled={saving} className="btn-gold py-2 text-xs">
              <CheckCircle2 className="h-4 w-4" /> {saving ? 'Saving & Ranking…' : 'Save Marks & Recalculate Ranks'}
            </button>
          </div>
        </form>
      )}

      {/* Inline Certificate Issue Modal */}
      {certModal && (
        <form onSubmit={issueCertificate} className="card border-2 border-emerald-400 bg-emerald-50/40 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="badge-emerald mb-1">Issue Official QR Certificate</span>
              <h3 className="font-serif text-xl font-bold text-imperial-950">
                {certModal.student.fullName} ({certModal.student.studentUid}) — {certModal.reg.examination?.shortTitle}
              </h3>
            </div>
            <button type="button" onClick={() => setCertModal(null)} className="text-xs font-bold text-imperial-600 hover:underline">Cancel</button>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[260px]">
              <label className="label">Certificate Category</label>
              <select className="input bg-white" value={certCategory} onChange={(e) => setCertCategory(e.target.value)}>
                <option value="EXCELLENCE">Certificate of Excellence</option>
                <option value="MERIT">Certificate of Merit</option>
                <option value="ACHIEVEMENT">Certificate of Achievement</option>
                <option value="PARTICIPATION">Certificate of Participation</option>
              </select>
            </div>
            <button type="submit" disabled={saving} className="btn-primary py-2.5 text-xs">
              <FileBadge className="h-4 w-4" /> {saving ? 'Issuing…' : 'Issue QR-Verified Certificate'}
            </button>
          </div>
        </form>
      )}

      {/* Student Cards with All Registrations, Marks, Admit Cards & Certificates */}
      {innerTab === 'students' && (students.length === 0 ? (
        <div className="card text-center py-12 text-sm text-imperial-500">
          <Users className="h-8 w-8 text-imperial-300 mx-auto mb-2" />
          No students are linked to this school yet.
        </div>
      ) : (
        <div className="space-y-4">
          {students.map((st) => (
            <div key={st.id} className="card space-y-4 hover:border-gold-300 transition">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ivory-200 pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-serif text-xl font-bold text-imperial-950">{st.fullName}</h3>
                    <span className="badge-navy font-mono">{st.studentUid}</span>
                    <span className="badge-gold">Class {st.currentClass}-{st.section || 'A'}</span>
                    <span className={st.user?.isActive !== false ? 'badge-emerald' : 'badge-rose'}>
                      {st.user?.isActive !== false ? 'ACTIVE' : 'BLOCKED'}
                    </span>
                  </div>
                  <div className="text-xs text-imperial-600 mt-1">
                    Parent: <b>{st.parentName}</b> ({st.parentMobile}) • Email: <b>{st.user?.email}</b> • DOB: {formatDate(st.dateOfBirth)}
                  </div>
                </div>
                <div className="text-xs text-imperial-500">
                  {st.registrations?.length || 0} {(st.registrations?.length || 0) === 1 ? 'registration' : 'registrations'} • {st.certificates?.length || 0} {(st.certificates?.length || 0) === 1 ? 'certificate' : 'certificates'}
                </div>
              </div>

              {(st.registrations || []).length === 0 ? (
                <div className="text-xs text-imperial-500 italic">No examination registrations submitted yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-ivory-200 text-imperial-700 uppercase">
                      <tr>
                        <th className="px-3 py-2">Examination</th>
                        <th className="px-3 py-2">Reg. / Roll No.</th>
                        <th className="px-3 py-2">Payment</th>
                        <th className="px-3 py-2">Marks &amp; Ranks</th>
                        <th className="px-3 py-2">Certificate</th>
                        <th className="px-3 py-2 text-right">Evaluation Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ivory-200">
                      {st.registrations.map((reg: any) => {
                        const certs = reg.result?.certificates || st.certificates?.filter((c: any) => c.examinationId === reg.examinationId) || [];
                        return (
                          <tr key={reg.id} className="hover:bg-ivory-100/70">
                            <td className="px-3 py-2.5">
                              <div className="font-bold text-imperial-950">{reg.examination?.shortTitle}</div>
                              <div className="text-[11px] text-imperial-500">{reg.examination?.title}</div>
                            </td>
                            <td className="px-3 py-2.5 font-mono">
                              <div>{reg.regNumber}</div>
                              <div className="text-gold-700 font-bold">{reg.admitCard?.rollNumber || 'No Roll No.'}</div>
                            </td>
                            <td className="px-3 py-2.5">
                              <span className={reg.paymentStatus === 'PAID' ? 'badge-emerald' : 'badge-amber'}>{reg.paymentStatus}</span>
                            </td>
                            <td className="px-3 py-2.5">
                              {reg.result ? (
                                <div>
                                  <div className="font-bold text-imperial-950">
                                    {reg.result.marksObtained}/{reg.result.totalMarks} ({reg.result.percentage}%)
                                  </div>
                                  <div className="text-[11px] text-imperial-600">
                                    Nat #{reg.result.nationalRank ?? '—'} • State #{reg.result.stateRank ?? '—'} • School #{reg.result.schoolRank ?? '—'}
                                  </div>
                                  <span className={reg.result.published ? 'badge-emerald mt-0.5' : 'badge-amber mt-0.5'}>
                                    {reg.result.published ? 'PUBLISHED' : 'DRAFT'}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-imperial-400 italic">Not evaluated yet</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              {certs.length > 0 ? (
                                <div className="space-y-1">
                                  {certs.map((c: any) => (
                                    <a
                                      key={c.id}
                                      href={`/api/certificates/${c.id}/pdf`}
                                      className="inline-flex items-center gap-1 rounded bg-gold-100 px-2 py-0.5 font-semibold text-imperial-950 hover:bg-gold-200"
                                    >
                                      <Download className="h-3 w-3" /> {c.category}
                                    </a>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-imperial-400">None</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right space-x-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingReg({ ...reg, studentName: st.fullName });
                                  setMarksForm({
                                    marksObtained: reg.result ? String(reg.result.marksObtained) : '',
                                    totalMarks: String(reg.result?.totalMarks || reg.examination?.totalMarks || 100),
                                    reason: reg.result ? 'Re-evaluation update' : 'Copy checked by evaluation team',
                                    published: reg.result ? Boolean(reg.result.published) : true,
                                  });
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-imperial-900 px-2.5 py-1.5 font-semibold text-white hover:bg-imperial-800"
                              >
                                <PenSquare className="h-3 w-3" /> {reg.result ? 'Edit Marks' : 'Enter Marks'}
                              </button>
                              {isSuper && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCertModal({ student: st, reg });
                                    const pct = reg.result?.percentage ?? 0;
                                    setCertCategory(pct >= 90 ? 'EXCELLENCE' : pct >= 75 ? 'MERIT' : pct >= 60 ? 'ACHIEVEMENT' : 'PARTICIPATION');
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-gold-500 px-2.5 py-1.5 font-bold text-imperial-950 hover:bg-gold-400"
                                >
                                  <Award className="h-3 w-3" /> Issue Cert
                                </button>
                              )}
                              {reg.admitCard?.published && (
                                <a
                                  href={`/api/admit-cards/${reg.admitCard.id}/pdf`}
                                  className="inline-flex items-center gap-1 rounded-lg border border-ivory-300 bg-white px-2 py-1.5 font-semibold text-imperial-800 hover:border-gold-400"
                                  title="Download Admit Card PDF"
                                >
                                  <IdCard className="h-3 w-3" />
                                </a>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>
      ))}

      {/* TEACHERS & APPRECIATION CERTIFICATES TAB */}
      {innerTab === 'teachers' && (
        <div className="space-y-6">
          {isSuper && (
            <form onSubmit={addTeacher} className="card grid sm:grid-cols-3 gap-3">
              <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-serif text-xl font-bold text-imperial-950">Add Teacher / Coordinator (Super Admin)</h3>
                <span className="badge-gold">Certificates: Super Admin Only</span>
              </div>
              <input required className="input" placeholder="Full Name" value={teacherForm.fullName} onChange={(e) => setTeacherForm({ ...teacherForm, fullName: e.target.value })} />
              <input required type="email" className="input" placeholder="Email Address" value={teacherForm.email} onChange={(e) => setTeacherForm({ ...teacherForm, email: e.target.value })} />
              <input required maxLength={10} className="input" placeholder="10-Digit Mobile" value={teacherForm.mobile} onChange={(e) => setTeacherForm({ ...teacherForm, mobile: e.target.value })} />
              <input required className="input" placeholder="Designation" value={teacherForm.designation} onChange={(e) => setTeacherForm({ ...teacherForm, designation: e.target.value })} />
              <input required className="input" placeholder="Subject" value={teacherForm.subject} onChange={(e) => setTeacherForm({ ...teacherForm, subject: e.target.value })} />
              <input type="number" min="0" className="input" placeholder="Experience (Years)" value={teacherForm.experienceYears} onChange={(e) => setTeacherForm({ ...teacherForm, experienceYears: e.target.value })} />
              <input className="input sm:col-span-2" placeholder="Cooperation note (e.g. Coordinated IEMO & IESO mentorship)" value={teacherForm.cooperationNote} onChange={(e) => setTeacherForm({ ...teacherForm, cooperationNote: e.target.value })} />
              <button type="submit" disabled={saving} className="btn-gold text-xs"><Plus className="h-4 w-4" /> Add Teacher</button>
            </form>
          )}

          {teachers.length === 0 ? (
            <div className="card text-center py-10 text-sm text-imperial-500">
              No teachers added by this school yet.
            </div>
          ) : (
            <div className="grid gap-4">
              {teachers.map((t) => (
                <div key={t.id} className="card flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-gold-300 transition">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-serif text-xl font-bold text-imperial-950">{t.fullName}</h4>
                      <span className="badge-navy font-mono">{t.teacherCode}</span>
                      <span className="badge-gold">{t.subject}</span>
                    </div>
                    <div className="text-xs font-semibold text-imperial-700">{t.designation} {t.experienceYears ? `• ${t.experienceYears} yrs exp.` : ''}</div>
                    <div className="text-xs text-imperial-500">{t.email} • {t.mobile}</div>
                    {t.cooperationNote && <div className="text-xs text-imperial-600 italic mt-1">{t.cooperationNote}</div>}
                    {(t.certificates || []).length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-2">
                        {t.certificates.map((c: any) => (
                          <a key={c.id} href={`/api/certificates/${c.id}/pdf`} className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100">
                            <Download className="h-3.5 w-3.5" /> Appreciation PDF ({c.verificationCode})
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isSuper ? (
                      <>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => issueTeacherCert(t)}
                          className="btn-gold py-2 px-4 text-xs"
                        >
                          <Award className="h-4 w-4" /> Issue Appreciation Certificate
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch(`/api/school/teachers?id=${t.id}`, { method: 'DELETE' });
                            notify('Teacher removed.');
                            load();
                          }}
                          className="rounded-lg border border-rose-200 p-2 text-rose-600 hover:bg-rose-50"
                          title="Delete Teacher"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    ) : (
                      <span className="badge-amber">Super Admin Only for Certificates</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
