'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Mail, RefreshCw, Send, ShieldCheck, AlertTriangle } from 'lucide-react';
import {
  SCHOOL_PLACEHOLDERS,
  STUDENT_PLACEHOLDERS,
  buildSchoolVars,
  buildStudentVars,
  findUnknownPlaceholders,
  renderPersonalizedTemplate,
  type CampaignAudience,
} from '@/lib/email-campaign';
import { formatDate } from '@/lib/utils';

export function AdminEmailCampaignsPanel({ notify }: { notify: (msg: string) => void }) {
  const [subTab, setSubTab] = useState<'compose' | 'history'>('compose');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Composer state
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState(
    'Dear {{student_name}},\n\nWe are pleased to share an important official update regarding {{school_name}}.\n\n[Write your message here]\n\nRegards,\nTHE IMPERIAL EXPRESS Team'
  );
  const [audience, setAudience] = useState<CampaignAudience>('STUDENTS');
  const [examId, setExamId] = useState('');
  const [previewAs, setPreviewAs] = useState<'STUDENT' | 'SCHOOL'>('STUDENT');
  const [testEmail, setTestEmail] = useState('info@theimperialexpress.com');
  const [showConfirm, setShowConfirm] = useState(false);
  const [selectedCampaign, setSelectedCampaign] = useState<any | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/email-campaigns');
      const json = await res.json();
      setData(json);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counts = data?.counts || { students: 0, schools: 0, both: 0 };
  const samples = data?.samples || {};
  const exams: any[] = data?.exams || [];
  const campaigns: any[] = data?.campaigns || [];

  const selectedCount =
    audience === 'STUDENTS' ? counts.students : audience === 'SCHOOLS' ? counts.schools : counts.both;

  const unknownPlaceholders = useMemo(
    () => findUnknownPlaceholders(`${subject} ${bodyText}`),
    [subject, bodyText]
  );

  const selectedExam = exams.find((e) => e.id === examId);

  const previewVars = useMemo(() => {
    if (previewAs === 'SCHOOL') {
      return buildSchoolVars({
        schoolName: samples.school?.schoolName,
        schoolCode: samples.school?.schoolCode,
        schoolEmail: samples.school?.schoolEmail,
        totalRegisteredStudents: samples.school?.totalRegisteredStudents,
        examinationName: selectedExam?.title,
      });
    }
    return buildStudentVars({
      fullName: samples.student?.fullName,
      studentUid: samples.student?.studentUid,
      schoolName: samples.student?.schoolName,
      schoolCode: samples.student?.schoolCode,
      examinationName: selectedExam?.title,
    });
  }, [previewAs, samples, selectedExam]);

  const previewSubject = renderPersonalizedTemplate(subject || '(Subject preview)', previewVars);
  const previewBody = renderPersonalizedTemplate(bodyText, previewVars);

  function insertPlaceholder(ph: string) {
    setBodyText((prev) => `${prev}${prev.endsWith(' ') || prev.endsWith('\n') ? '' : ' '}${ph}`);
  }

  async function sendTest() {
    if (!testEmail.trim() || !subject.trim() || !bodyText.trim()) {
      notify('Enter test email, subject, and message first.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/admin/email-campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_test', testEmail, subject, bodyText, previewAs, examinationId: examId || undefined }),
      });
      const json = await res.json();
      notify(res.ok ? `Test email status: ${json.status}` : json.error || 'Test failed.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmAndSend() {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/email-campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_campaign', title: title || subject, subject, bodyText, audience, examinationId: examId || undefined }),
      });
      const json = await res.json();
      if (res.ok) {
        notify(json.message || 'Campaign dispatched!');
        setShowConfirm(false);
        setTitle('');
        setSubject('');
        await load();
        setSubTab('history');
      } else {
        notify(json.error || 'Campaign failed.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function openCampaignDetail(id: string) {
    const res = await fetch(`/api/admin/email-campaigns?campaignId=${encodeURIComponent(id)}`);
    const json = await res.json();
    if (res.ok) setSelectedCampaign(json.campaign);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950">Custom Official Email Campaigns</h2>
          <p className="text-xs text-imperial-600 flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Every recipient receives an individual personalised email (never CC/BCC). Independent of Admit Card / Result / Certificate emails.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSubTab('compose')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${subTab === 'compose' ? 'bg-imperial-950 text-gold-300' : 'bg-ivory-200 text-imperial-700'}`}
          >
            Compose Campaign
          </button>
          <button
            type="button"
            onClick={() => { setSubTab('history'); load(); }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${subTab === 'history' ? 'bg-imperial-950 text-gold-300' : 'bg-ivory-200 text-imperial-700'}`}
          >
            Campaign History ({campaigns.length})
          </button>
        </div>
      </div>

      {/* Live DB Audience Counts */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Registered Students', val: counts.students },
          { label: 'Registered Schools', val: counts.schools },
          { label: 'Combined Total', val: counts.both },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-ivory-300 bg-white p-3.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-imperial-500">{k.label}</div>
            <div className="font-serif text-2xl font-bold text-imperial-950 mt-0.5">{k.val}</div>
          </div>
        ))}
      </div>

      {subTab === 'compose' && (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* Composer */}
          <div className="lg:col-span-7 card space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="label">Campaign Title (Internal)</label>
                <input className="input text-sm" placeholder="e.g. Important Assessment Notice" value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div>
                <label className="label">Link Examination (Optional)</label>
                <select className="input text-sm" value={examId} onChange={(e) => setExamId(e.target.value)}>
                  <option value="">General / All</option>
                  {exams.map((e) => <option key={e.id} value={e.id}>{e.shortTitle} – {e.title}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="label">Email Subject *</label>
              <input className="input text-sm" placeholder="e.g. Important Update for {{school_name}}" value={subject} onChange={(e) => setSubject(e.target.value)} />
            </div>

            {/* Placeholder Chips */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-imperial-500">Click to Insert Personalisation Placeholder</div>
              <div className="flex flex-wrap gap-1.5">
                {Array.from(new Set([...STUDENT_PLACEHOLDERS, ...SCHOOL_PLACEHOLDERS])).map((ph) => (
                  <button
                    key={ph}
                    type="button"
                    onClick={() => insertPlaceholder(ph)}
                    className="rounded-full bg-gold-100 hover:bg-gold-200 px-2.5 py-0.5 font-mono text-[10px] font-bold text-imperial-950"
                  >
                    {ph}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="label">Email Body *</label>
              <textarea
                rows={8}
                className="input text-sm font-sans"
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
              />
            </div>

            {unknownPlaceholders.length > 0 && (
              <div className="rounded-lg bg-rose-50 border border-rose-300 p-2.5 text-xs text-rose-800 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Unrecognised placeholder(s): <b>{unknownPlaceholders.join(', ')}</b>. Remove or fix before sending.
              </div>
            )}

            {/* Mandatory 3-option Audience Selection */}
            <div className="rounded-xl border border-gold-300 bg-gold-50/40 p-4 space-y-2.5">
              <div className="text-xs font-bold text-imperial-950">Who should receive this email? *</div>
              <div className="grid sm:grid-cols-3 gap-2">
                {[
                  { key: 'STUDENTS' as const, label: 'All Registered Students', count: counts.students },
                  { key: 'SCHOOLS' as const, label: 'All Registered Schools', count: counts.schools },
                  { key: 'BOTH' as const, label: 'Both Students & Schools', count: counts.both },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setAudience(opt.key)}
                    className={`rounded-xl border p-3 text-left text-xs transition ${
                      audience === opt.key ? 'border-2 border-imperial-950 bg-imperial-950 text-gold-300' : 'border-ivory-300 bg-white text-imperial-800'
                    }`}
                  >
                    <div className="font-bold">{opt.label}</div>
                    <div className="text-[11px] opacity-80 mt-0.5">{opt.count} recipient(s)</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Test Email + Send Button */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-ivory-200">
              <div className="flex items-center gap-2">
                <input type="email" className="input py-1.5 text-xs w-56" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="Test email address" />
                <button type="button" disabled={busy} onClick={sendTest} className="btn-outline py-1.5 px-3 text-xs">
                  <Mail className="h-3.5 w-3.5" /> Send Test
                </button>
              </div>
              <button
                type="button"
                disabled={busy || !subject.trim() || !bodyText.trim() || unknownPlaceholders.length > 0 || selectedCount === 0}
                onClick={() => setShowConfirm(true)}
                className="btn-gold py-2 px-5 text-xs"
              >
                <Send className="h-3.5 w-3.5" /> Send Email ({selectedCount})
              </button>
            </div>
          </div>

          {/* Live Preview */}
          <div className="lg:col-span-5 card space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-imperial-950 flex items-center gap-1.5">
                <Eye className="h-4 w-4 text-gold-700" /> Personalised Preview
              </div>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => setPreviewAs('STUDENT')} className={`px-2.5 py-1 rounded text-[10px] font-bold ${previewAs === 'STUDENT' ? 'bg-imperial-950 text-gold-300' : 'bg-ivory-200'}`}>Student</button>
                <button type="button" onClick={() => setPreviewAs('SCHOOL')} className={`px-2.5 py-1 rounded text-[10px] font-bold ${previewAs === 'SCHOOL' ? 'bg-imperial-950 text-gold-300' : 'bg-ivory-200'}`}>School</button>
              </div>
            </div>
            <div className="rounded-xl border border-ivory-300 bg-ivory-50 p-4 space-y-2 text-xs">
              <div><b>Subject:</b> {previewSubject}</div>
              <hr className="border-ivory-300" />
              <div className="whitespace-pre-line leading-relaxed text-imperial-800">{previewBody}</div>
            </div>
          </div>
        </div>
      )}

      {/* Final Confirmation Modal */}
      {showConfirm && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-gold-300 shadow-2xl max-w-lg w-full p-6 space-y-4">
            <h3 className="font-serif text-2xl font-bold text-imperial-950">Confirm Official Email Dispatch</h3>
            <p className="text-xs text-imperial-800 leading-relaxed">
              You are about to send this official email to <b>{selectedCount}</b> selected recipients. Each recipient will receive an individually personalised email. Do you want to proceed?
            </p>
            <div className="rounded-xl bg-ivory-100 p-3.5 text-xs space-y-1">
              <div><b>Audience:</b> {audience}</div>
              <div><b>Student Recipients:</b> {audience === 'SCHOOLS' ? 0 : counts.students}</div>
              <div><b>School Recipients:</b> {audience === 'STUDENTS' ? 0 : counts.schools}</div>
              <div><b>Total Emails to Be Sent:</b> {selectedCount}</div>
              <div><b>Subject:</b> {subject}</div>
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button type="button" disabled={busy} onClick={() => setShowConfirm(false)} className="btn-outline py-2 px-4 text-xs">
                Cancel
              </button>
              <button type="button" disabled={busy} onClick={confirmAndSend} className="btn-gold py-2 px-5 text-xs">
                {busy ? 'Sending…' : 'Confirm and Send Emails'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Campaign History */}
      {subTab === 'history' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={load} className="btn-outline py-1.5 px-3 text-xs">
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm text-left">
              <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Campaign</th>
                  <th className="px-4 py-3">Audience</th>
                  <th className="px-4 py-3">Counts (Sent / Failed)</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {campaigns.length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-6 text-center text-sm text-imperial-500">No custom email campaigns sent yet.</td></tr>
                ) : (
                  campaigns.map((cm) => (
                    <tr key={cm.id}>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-mono font-bold text-gold-700">{cm.campaignCode}</div>
                        <b>{cm.subject}</b>
                        <div className="text-[10px] text-imperial-500">{formatDate(cm.createdAt)}</div>
                      </td>
                      <td className="px-4 py-3"><span className="badge-navy">{cm.audience}</span></td>
                      <td className="px-4 py-3 text-xs">Total: <b>{cm.totalRecipients}</b> • Sent: <b className="text-emerald-700">{cm.sentCount}</b> • Failed: <b className="text-rose-700">{cm.failedCount}</b></td>
                      <td className="px-4 py-3"><span className={cm.status === 'COMPLETED' ? 'badge-emerald' : 'badge-amber'}>{cm.status}</span></td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <button type="button" onClick={() => openCampaignDetail(cm.id)} className="text-xs font-bold text-imperial-800 hover:underline">Recipients</button>
                        {cm.failedCount > 0 && (
                          <button
                            type="button"
                            onClick={async () => {
                              const r = await fetch('/api/admin/email-campaigns', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ action: 'retry_failed', campaignId: cm.id }),
                              });
                              const j = await r.json();
                              notify(r.ok ? `Retried failed emails. Newly sent: ${j.newlySent}` : j.error);
                              load();
                            }}
                            className="text-xs font-bold text-gold-700 hover:underline"
                          >
                            Retry Failed
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {selectedCampaign && (
            <div className="card space-y-3">
              <div className="flex justify-between items-center">
                <h3 className="font-serif text-lg font-bold">
                  Delivery Details: {selectedCampaign.campaignCode}
                </h3>
                <button type="button" onClick={() => setSelectedCampaign(null)} className="btn-outline py-1 px-3 text-xs">Close</button>
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-ivory-200 text-xs">
                {selectedCampaign.recipients?.map((rec: any) => (
                  <div key={rec.id} className="py-2 flex justify-between items-center gap-2">
                    <div>
                      <b>{rec.recipientName}</b> ({rec.recipientEmail}) — <span className="text-imperial-500">{rec.recipientType}</span>
                      {rec.schoolName && <div className="text-[10px] text-gold-700">School: {rec.schoolName} ({rec.schoolCode})</div>}
                    </div>
                    <span className={rec.status === 'SENT' ? 'badge-emerald' : 'badge-amber'}>{rec.status}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
