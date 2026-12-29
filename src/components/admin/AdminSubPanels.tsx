'use client';

import React, { useState } from 'react';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Download, Plus, Trash2, CheckCircle2, RefreshCw, FileSpreadsheet } from 'lucide-react';

async function adminPost(payload: Record<string, unknown>) {
  const res = await fetch('/api/admin/manage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export function AdminExamsPanel({ items, onRefresh, notify }: { items: any[]; onRefresh: () => void; notify: (m: string) => void }) {
  const [form, setForm] = useState({ code: '', title: '', shortTitle: '', subject: 'Mathematics', fee: '600', durationMinutes: '60', totalMarks: '100', totalQuestions: '50', examMode: 'HYBRID', examDate: '2027-04-25', registrationCloseAt: '2027-04-01', description: '', status: 'DRAFT' });
  const [editing, setEditing] = useState<any>(null);
  const [saving, setSaving] = useState(false);

  async function createExam(e: React.FormEvent, status: 'DRAFT' | 'PUBLISHED') {
    e.preventDefault();
    if (!form.code.trim() || !form.title.trim()) {
      notify('Exam Code and Title are required.');
      return;
    }
    setSaving(true);
    try {
      const res = await adminPost({ entity: 'examinations', action: 'create', data: { ...form, status } });
      if (res.success) {
        notify(status === 'DRAFT' ? 'Examination saved as Draft (not visible publicly).' : 'Examination created and published!');
        setForm({ ...form, code: '', title: '', shortTitle: '', description: '' });
        onRefresh();
      } else notify(res.error || 'Failed to create exam.');
    } finally {
      setSaving(false);
    }
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const res = await adminPost({ entity: 'examinations', action: 'update', id: editing.id, data: editing });
      if (res.success) {
        notify(`Updated "${editing.title}" successfully!`);
        setEditing(null);
        onRefresh();
      } else notify(res.error || 'Could not update examination.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={(e) => createExam(e, 'PUBLISHED')} className="card grid sm:grid-cols-3 gap-3">
        <div className="sm:col-span-3 font-serif text-xl font-bold text-imperial-950">Create New Examination</div>
        <input required maxLength={40} className="input font-mono" placeholder="Code (e.g. IHOO, max 40 chars)" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.slice(0, 40), shortTitle: e.target.value.slice(0, 40) })} />
        <input required maxLength={160} className="input sm:col-span-2" placeholder="Full Examination Title (max 160 chars)" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value.slice(0, 160) })} />
        <input required className="input" placeholder="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
        <input required type="number" className="input" placeholder="Fee (INR)" value={form.fee} onChange={(e) => setForm({ ...form, fee: e.target.value })} />
        <select className="input" value={form.examMode} onChange={(e) => setForm({ ...form, examMode: e.target.value })}><option>HYBRID</option><option>ONLINE</option><option>OFFLINE</option></select>
        <input required type="date" className="input" value={form.examDate} onChange={(e) => setForm({ ...form, examDate: e.target.value })} />
        <input required type="date" className="input" value={form.registrationCloseAt} onChange={(e) => setForm({ ...form, registrationCloseAt: e.target.value })} />
        <input type="number" className="input" placeholder="Duration (min)" value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })} />
        <textarea className="input sm:col-span-3" rows={2} placeholder="Examination description..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <div className="sm:col-span-3 flex flex-wrap justify-end gap-2">
          <button type="button" disabled={saving} onClick={(e) => createExam(e as any, 'DRAFT')} className="btn-outline text-xs">Save as Draft</button>
          <button type="submit" disabled={saving} className="btn-gold text-xs"><Plus className="h-4 w-4" /> Create &amp; Publish</button>
        </div>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm text-left">
          <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase"><tr><th className="px-4 py-3">Code</th><th className="px-4 py-3">Title</th><th className="px-4 py-3">Fee</th><th className="px-4 py-3">Exam Date</th><th className="px-4 py-3">Regs / Qs</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
          <tbody className="divide-y divide-ivory-200">
            {items.map((ex) => (
              <tr key={ex.id}>
                <td className="px-4 py-3 font-bold font-mono text-xs">{String(ex.shortTitle || ex.code || '').slice(0, 24)}</td>
                <td className="px-4 py-3 font-medium text-xs max-w-xs truncate">{ex.title}</td>
                <td className="px-4 py-3 text-xs">{formatCurrency(ex.fee)}</td>
                <td className="px-4 py-3 text-xs whitespace-nowrap">{formatDate(ex.examDate)}</td>
                <td className="px-4 py-3 text-xs">{ex._count?.registrations ?? 0} / {ex._count?.examQuestions ?? 0}</td>
                <td className="px-4 py-3 text-xs space-x-1 whitespace-nowrap">
                  <span className={ex.status === 'PUBLISHED' ? 'badge-emerald' : ex.status === 'ARCHIVED' ? 'badge-navy' : 'badge-amber'}>{ex.status}</span>
                  <span className={ex.answerKeyReleased ? 'badge-navy' : 'badge-amber'}>{ex.answerKeyReleased ? 'Key Open' : 'Key Sealed'}</span>
                </td>
                <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setEditing({
                      ...ex,
                      examDate: ex.examDate ? new Date(ex.examDate).toISOString().slice(0, 10) : '',
                      registrationOpenAt: ex.registrationOpenAt ? new Date(ex.registrationOpenAt).toISOString().slice(0, 10) : '',
                      registrationCloseAt: ex.registrationCloseAt ? new Date(ex.registrationCloseAt).toISOString().slice(0, 10) : '',
                    })}
                    className="text-imperial-800 hover:underline"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const nextStatus = ex.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';
                      if (!window.confirm(`${nextStatus === 'PUBLISHED' ? 'Publish' : 'Unpublish'} "${ex.title.slice(0, 60)}"?`)) return;
                      await adminPost({ entity: 'examinations', action: 'update', id: ex.id, data: { status: nextStatus } });
                      notify(nextStatus === 'PUBLISHED' ? 'Exam published!' : 'Exam unpublished (moved to Draft).');
                      onRefresh();
                    }}
                    className={ex.status === 'PUBLISHED' ? 'text-amber-700 hover:underline' : 'text-emerald-700 hover:underline'}
                  >
                    {ex.status === 'PUBLISHED' ? 'Unpublish' : 'Publish'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => { await adminPost({ entity: 'examinations', action: 'update', id: ex.id, data: { answerKeyReleased: !ex.answerKeyReleased } }); notify('Answer key toggle updated.'); onRefresh(); }}
                    className="text-imperial-700 hover:underline"
                  >
                    {ex.answerKeyReleased ? 'Seal Key' : 'Release Key'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm(`Archive "${ex.title.slice(0, 60)}"? Existing registrations and results remain safe.`)) return;
                      await adminPost({ entity: 'examinations', action: 'delete', id: ex.id });
                      notify('Exam archived safely.');
                      onRefresh();
                    }}
                    className="text-rose-700 hover:underline"
                  >
                    Archive
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={saveEdit} className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-3 text-xs shadow-2xl">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-serif text-lg font-bold text-imperial-950">Edit Examination</h3>
              <button type="button" onClick={() => setEditing(null)} className="text-imperial-500 font-bold">Close</button>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div><label className="label">Code (max 40)</label><input required maxLength={40} className="input font-mono" value={editing.code || ''} onChange={(e) => setEditing({ ...editing, code: e.target.value.slice(0, 40) })} /></div>
              <div><label className="label">Subject</label><input required className="input" value={editing.subject || ''} onChange={(e) => setEditing({ ...editing, subject: e.target.value })} /></div>
              <div className="sm:col-span-2"><label className="label">Title (max 160)</label><input required maxLength={160} className="input" value={editing.title || ''} onChange={(e) => setEditing({ ...editing, title: e.target.value.slice(0, 160) })} /></div>
              <div><label className="label">Fee (INR)</label><input type="number" className="input" value={editing.fee ?? 600} onChange={(e) => setEditing({ ...editing, fee: e.target.value })} /></div>
              <div><label className="label">Exam Mode</label><select className="input" value={editing.examMode || 'HYBRID'} onChange={(e) => setEditing({ ...editing, examMode: e.target.value })}><option>HYBRID</option><option>ONLINE</option><option>OFFLINE</option></select></div>
              <div><label className="label">Duration (min)</label><input type="number" className="input" value={editing.durationMinutes ?? 60} onChange={(e) => setEditing({ ...editing, durationMinutes: e.target.value })} /></div>
              <div><label className="label">Total Marks</label><input type="number" className="input" value={editing.totalMarks ?? 100} onChange={(e) => setEditing({ ...editing, totalMarks: e.target.value })} /></div>
              <div><label className="label">Registration Opens</label><input type="date" className="input" value={editing.registrationOpenAt || ''} onChange={(e) => setEditing({ ...editing, registrationOpenAt: e.target.value })} /></div>
              <div><label className="label">Registration Closes</label><input type="date" className="input" value={editing.registrationCloseAt || ''} onChange={(e) => setEditing({ ...editing, registrationCloseAt: e.target.value })} /></div>
              <div><label className="label">Exam Date</label><input type="date" className="input" value={editing.examDate || ''} onChange={(e) => setEditing({ ...editing, examDate: e.target.value })} /></div>
              <div><label className="label">Time Slot</label><input className="input" value={editing.examTimeSlot || ''} onChange={(e) => setEditing({ ...editing, examTimeSlot: e.target.value })} /></div>
              <div className="sm:col-span-2"><label className="label">Description</label><textarea rows={3} className="input" value={editing.description || ''} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></div>
              <div className="sm:col-span-2"><label className="label">Guidelines / Instructions</label><textarea rows={2} className="input" value={editing.guidelinesText || ''} onChange={(e) => setEditing({ ...editing, guidelinesText: e.target.value })} /></div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setEditing(null)} className="btn-outline text-xs">Cancel</button>
              <button type="submit" disabled={saving} className="btn-gold text-xs">{saving ? 'Saving…' : 'Save Changes'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function AdminQuestionsPanel({ items, exams, onRefresh, notify }: { items: any[]; exams: any[]; onRefresh: () => void; notify: (m: string) => void }) {
  const [form, setForm] = useState({ subject: 'Mathematics', classLevel: '8', topic: 'Algebra', difficulty: 'MEDIUM', questionText: '', optA: '', optB: '', optC: '', optD: '', correctOption: '0', marks: '2', negativeMarks: '0', examinationId: exams[0]?.id || '', explanation: '' });
  const [editing, setEditing] = useState<any>(null);
  const [importFile, setImportFile] = useState<File | null>(null);

  async function addQ(e: React.FormEvent) {
    e.preventDefault();
    const res = await adminPost({ entity: 'questions', action: 'create', data: form });
    if (res.success) { notify('Question added to bank!'); setForm({ ...form, questionText: '', optA: '', optB: '', optC: '', optD: '', explanation: '' }); onRefresh(); }
  }

  async function saveEditQ(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const res = await adminPost({ entity: 'questions', action: 'update', id: editing.id, data: editing });
    if (res.success) { notify('Question updated!'); setEditing(null); onRefresh(); }
    else notify(res.error || 'Could not update question.');
  }

  async function bulkImport(e: React.FormEvent) {
    e.preventDefault();
    if (!importFile) return;
    const fd = new FormData();
    fd.append('type', 'questions');
    fd.append('examinationId', form.examinationId);
    fd.append('file', importFile);
    const res = await fetch('/api/admin/import', { method: 'POST', body: fd });
    const json = await res.json();
    if (res.ok) { notify(`Imported ${json.imported} ${json.imported === 1 ? 'question' : 'questions'}.`); onRefresh(); }
    else notify(json.error || 'Import failed.');
  }

  return (
    <div className="space-y-6">
      <div className="grid lg:grid-cols-3 gap-6">
        <form onSubmit={addQ} className="card lg:col-span-2 grid sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2 font-serif text-xl font-bold">Add Question to Bank</div>
          <select className="input" value={form.examinationId} onChange={(e) => setForm({ ...form, examinationId: e.target.value })}>
            <option value="">Link to Exam (Optional)</option>
            {exams.map((e) => <option key={e.id} value={e.id}>{e.shortTitle} – {e.title}</option>)}
          </select>
          <input className="input" placeholder="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
          <input className="input" placeholder="Topic" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <select className="input" value={form.classLevel} onChange={(e) => setForm({ ...form, classLevel: e.target.value })}>{['4', '5', '6', '7', '8', '9'].map((c) => <option key={c} value={c}>Class {c}</option>)}</select>
            <select className="input" value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value })}><option>EASY</option><option>MEDIUM</option><option>HARD</option></select>
          </div>
          <textarea required className="input sm:col-span-2" rows={2} placeholder="Question text..." value={form.questionText} onChange={(e) => setForm({ ...form, questionText: e.target.value })} />
          <input required className="input" placeholder="Option A" value={form.optA} onChange={(e) => setForm({ ...form, optA: e.target.value })} />
          <input required className="input" placeholder="Option B" value={form.optB} onChange={(e) => setForm({ ...form, optB: e.target.value })} />
          <input required className="input" placeholder="Option C" value={form.optC} onChange={(e) => setForm({ ...form, optC: e.target.value })} />
          <input required className="input" placeholder="Option D" value={form.optD} onChange={(e) => setForm({ ...form, optD: e.target.value })} />
          <select className="input" value={form.correctOption} onChange={(e) => setForm({ ...form, correctOption: e.target.value })}>
            <option value="0">Correct: Option A</option><option value="1">Correct: Option B</option><option value="2">Correct: Option C</option><option value="3">Correct: Option D</option>
          </select>
          <button type="submit" className="btn-gold">Save Question</button>
        </form>

        <form onSubmit={bulkImport} className="card space-y-4">
          <div className="font-serif text-xl font-bold flex items-center gap-2"><FileSpreadsheet className="h-5 w-5 text-gold-600" /> Bulk Excel Import</div>
          <p className="text-xs text-imperial-600">Columns: <code>subject, class, topic, difficulty, question, option_a, option_b, option_c, option_d, correct_option (0-3), marks</code></p>
          <input required type="file" accept=".xlsx,.xls,.csv" onChange={(e) => setImportFile(e.target.files?.[0] || null)} className="input" />
          <button type="submit" className="btn-primary w-full text-xs">Import Questions</button>
        </form>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm text-left">
          <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase"><tr><th className="px-4 py-3">Subject / Class</th><th className="px-4 py-3">Topic</th><th className="px-4 py-3">Question</th><th className="px-4 py-3">Difficulty</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
          <tbody className="divide-y divide-ivory-200">
            {items.map((q) => (
              <tr key={q.id}>
                <td className="px-4 py-3 text-xs"><b>{q.subject}</b><br />Class {q.classLevel}</td>
                <td className="px-4 py-3 text-xs">{q.topic}</td>
                <td className="px-4 py-3 text-xs max-w-md">{q.questionText}</td>
                <td className="px-4 py-3"><span className="badge-navy">{q.difficulty}</span></td>
                <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => {
                      let opts = ['', '', '', ''];
                      try { opts = JSON.parse(q.options || '[]'); } catch {}
                      setEditing({
                        id: q.id,
                        subject: q.subject,
                        classLevel: q.classLevel,
                        topic: q.topic,
                        difficulty: q.difficulty,
                        questionText: q.questionText,
                        optA: opts[0] || '',
                        optB: opts[1] || '',
                        optC: opts[2] || '',
                        optD: opts[3] || '',
                        correctOption: String(q.correctOption ?? 0),
                        marks: String(q.marks ?? 2),
                        negativeMarks: String(q.negativeMarks ?? 0),
                        explanation: q.explanation || '',
                      });
                    }}
                    className="text-imperial-800 hover:underline"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm('Delete this question from the Question Bank?')) return;
                      await adminPost({ entity: 'questions', action: 'delete', id: q.id });
                      onRefresh();
                      notify('Question deleted.');
                    }}
                    className="text-rose-600 hover:underline"
                  >
                    <Trash2 className="h-4 w-4 inline" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={saveEditQ} className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-3 text-xs shadow-2xl">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-serif text-lg font-bold text-imperial-950">Edit Question</h3>
              <button type="button" onClick={() => setEditing(null)} className="text-imperial-500 font-bold">Close</button>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <input className="input" placeholder="Subject" value={editing.subject} onChange={(e) => setEditing({ ...editing, subject: e.target.value })} />
              <input className="input" placeholder="Topic" value={editing.topic} onChange={(e) => setEditing({ ...editing, topic: e.target.value })} />
              <select className="input" value={editing.classLevel} onChange={(e) => setEditing({ ...editing, classLevel: e.target.value })}>{['4', '5', '6', '7', '8', '9'].map((c) => <option key={c} value={c}>Class {c}</option>)}</select>
              <select className="input" value={editing.difficulty} onChange={(e) => setEditing({ ...editing, difficulty: e.target.value })}><option>EASY</option><option>MEDIUM</option><option>HARD</option></select>
              <textarea required className="input sm:col-span-2" rows={3} value={editing.questionText} onChange={(e) => setEditing({ ...editing, questionText: e.target.value })} />
              <input required className="input" placeholder="Option A" value={editing.optA} onChange={(e) => setEditing({ ...editing, optA: e.target.value })} />
              <input required className="input" placeholder="Option B" value={editing.optB} onChange={(e) => setEditing({ ...editing, optB: e.target.value })} />
              <input required className="input" placeholder="Option C" value={editing.optC} onChange={(e) => setEditing({ ...editing, optC: e.target.value })} />
              <input required className="input" placeholder="Option D" value={editing.optD} onChange={(e) => setEditing({ ...editing, optD: e.target.value })} />
              <select className="input" value={editing.correctOption} onChange={(e) => setEditing({ ...editing, correctOption: e.target.value })}>
                <option value="0">Correct: Option A</option><option value="1">Correct: Option B</option><option value="2">Correct: Option C</option><option value="3">Correct: Option D</option>
              </select>
              <input type="number" className="input" placeholder="Marks" value={editing.marks} onChange={(e) => setEditing({ ...editing, marks: e.target.value })} />
              <textarea className="input sm:col-span-2" rows={2} placeholder="Explanation (optional)" value={editing.explanation} onChange={(e) => setEditing({ ...editing, explanation: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setEditing(null)} className="btn-outline text-xs">Cancel</button>
              <button type="submit" className="btn-gold text-xs">Save Question Changes</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function AdminResultsPanel({ items, exams, onRefresh, notify }: { items: any[]; exams: any[]; onRefresh: () => void; notify: (m: string) => void }) {
  const [examId, setExamId] = useState(exams[0]?.id || '');
  const [tieBreaker, setTieBreaker] = useState('dob_younger');
  const [manualForm, setManualForm] = useState({ regNumber: '', marksObtained: '', totalMarks: '100', published: true });
  const [resFile, setResFile] = useState<File | null>(null);

  async function recalcRanks(syncToppers = false) {
    const res = await fetch('/api/admin/rankings/recalculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ examinationId: examId, tieBreaker, syncToppers, autoApproveToppers: syncToppers }),
    });
    const json = await res.json();
    if (res.ok) {
      notify(`Recalculated ranks for ${json.updated} ${json.updated === 1 ? 'result' : 'results'}${syncToppers ? ` and synced ${json.toppersSynced || 0} topper ${json.toppersSynced === 1 ? 'award' : 'awards'}` : ''}.`);
      onRefresh();
    }
  }

  async function publishResults(pub: boolean) {
    await adminPost({ entity: 'results', action: 'publish_exam', data: { examinationId: examId, published: pub } });
    notify(pub ? 'Results published!' : 'Results unpublished.');
    onRefresh();
  }

  async function importExcel(e: React.FormEvent) {
    e.preventDefault();
    if (!resFile) return;
    const fd = new FormData();
    fd.append('type', 'results');
    fd.append('examinationId', examId);
    fd.append('file', resFile);
    const res = await fetch('/api/admin/import', { method: 'POST', body: fd });
    const json = await res.json();
    if (res.ok) { notify(`Imported ${json.imported} results & computed ranks!`); onRefresh(); }
    else notify(json.error || 'Import failed.');
  }

  return (
    <div className="space-y-6">
      <div className="card grid md:grid-cols-2 gap-4">
        <div className="space-y-3">
          <div className="font-serif text-xl font-bold">Ranking &amp; Publication Control</div>
          <select className="input" value={examId} onChange={(e) => setExamId(e.target.value)}>
            {exams.map((e) => <option key={e.id} value={e.id}>{e.shortTitle} – {e.title}</option>)}
          </select>
          <select className="input" value={tieBreaker} onChange={(e) => setTieBreaker(e.target.value)}>
            <option value="dob_younger">Tie-breaker: Younger DOB Priority</option>
            <option value="standard">Tie-breaker: Standard Roll Number Order</option>
          </select>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => recalcRanks(false)} className="btn-primary text-xs"><RefreshCw className="h-3.5 w-3.5" /> Recalculate All Ranks</button>
            <button onClick={() => recalcRanks(true)} className="btn-outline text-xs border-gold-400 text-gold-800 hover:bg-gold-50">Auto-Sync Toppers to Hall of Fame</button>
            <button onClick={() => publishResults(true)} className="btn-gold text-xs"><CheckCircle2 className="h-3.5 w-3.5" /> Publish Results</button>
            <button onClick={() => publishResults(false)} className="btn-outline text-xs">Unpublish</button>
          </div>
        </div>
        <form onSubmit={importExcel} className="space-y-3 border-t md:border-t-0 md:border-l border-ivory-200 pt-4 md:pt-0 md:pl-4">
          <div className="font-serif text-xl font-bold">Excel Bulk Marks Upload</div>
          <p className="text-xs text-imperial-500">Columns: <code>reg_number (or roll_number), marks_obtained, total_marks</code></p>
          <input required type="file" accept=".xlsx,.csv" onChange={(e) => setResFile(e.target.files?.[0] || null)} className="input" />
          <button type="submit" className="btn-primary text-xs w-full">Upload &amp; Compute Ranks</button>
        </form>
      </div>

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const res = await adminPost({ entity: 'results', action: 'create_manual', data: manualForm });
          if (res.success) { notify('Result saved!'); setManualForm({ ...manualForm, regNumber: '', marksObtained: '' }); onRefresh(); }
          else notify(res.error || 'Could not save result.');
        }}
        className="card flex flex-wrap items-end gap-3"
      >
        <div className="flex-1 min-w-[180px]"><label className="label">Manual Entry Reg No</label><input required className="input" value={manualForm.regNumber} onChange={(e) => setManualForm({ ...manualForm, regNumber: e.target.value })} placeholder="IE26-IEMO-..." /></div>
        <div className="w-28"><label className="label">Marks</label><input required type="number" className="input" value={manualForm.marksObtained} onChange={(e) => setManualForm({ ...manualForm, marksObtained: e.target.value })} /></div>
        <div className="w-28"><label className="label">Total</label><input required type="number" className="input" value={manualForm.totalMarks} onChange={(e) => setManualForm({ ...manualForm, totalMarks: e.target.value })} /></div>
        <button type="submit" className="btn-gold py-2.5 text-xs">Save Marks</button>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm text-left">
          <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase"><tr><th className="px-4 py-3">Roll No.</th><th className="px-4 py-3">Student</th><th className="px-4 py-3">Examination</th><th className="px-4 py-3">Score</th><th className="px-4 py-3">Nat / State / School</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Audit Correction</th></tr></thead>
          <tbody className="divide-y divide-ivory-200">
            {items.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3 font-mono text-xs">{r.rollNumber}</td>
                <td className="px-4 py-3 font-semibold text-xs">{r.student?.fullName || '-'} (C{r.classLevel})</td>
                <td className="px-4 py-3 text-xs">{r.examination?.shortTitle || '-'}</td>
                <td className="px-4 py-3 text-xs font-bold">{r.marksObtained}/{r.totalMarks} ({r.percentage}%)</td>
                <td className="px-4 py-3 text-xs">#{r.nationalRank ?? '-'} / #{r.stateRank ?? '-'} / #{r.schoolRank ?? '-'}</td>
                <td className="px-4 py-3"><span className={r.published ? 'badge-emerald' : 'badge-amber'}>{r.published ? 'LIVE' : 'DRAFT'}</span></td>
                <td className="px-4 py-3 text-right">
                  <button
                    onClick={async () => {
                      const val = window.prompt(`New marks for ${r.student?.fullName || 'student'} (current ${r.marksObtained}):`, String(r.marksObtained));
                      if (val === null) return;
                      const reason = window.prompt('Audit trail reason for mark correction:', 'Re-evaluation adjustment') || 'Correction';
                      await adminPost({ entity: 'results', action: 'correct_marks', id: r.id, data: { marksObtained: Number(val), reason } });
                      notify('Marks updated with audit trail & ranks recalculated.');
                      onRefresh();
                    }}
                    className="text-xs font-bold text-gold-700 hover:underline"
                  >
                    Correct
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminReportsPanel() {
  const reports = [
    { type: 'registrations', label: 'Student Registration Report' },
    { type: 'schools', label: 'School Registration Report' },
    { type: 'students', label: 'Class-wise Student Report' },
    { type: 'payments', label: 'Payment & Revenue Report' },
    { type: 'results', label: 'Results & Ranking Report' },
    { type: 'toppers', label: 'Toppers & Medalists Summary' },
    { type: 'performance', label: 'Exam Performance Analytics' },
    { type: 'certificates', label: 'Certificate Distribution Report' },
  ];
  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
      {reports.map((r) => (
        <div key={r.type} className="card space-y-4">
          <h3 className="font-serif text-xl font-bold text-imperial-950">{r.label}</h3>
          <div className="flex flex-wrap gap-2">
            <a href={`/api/admin/reports?type=${r.type}&format=xlsx`} className="btn-gold py-1.5 px-3 text-xs"><Download className="h-3.5 w-3.5" /> Excel</a>
            <a href={`/api/admin/reports?type=${r.type}&format=csv`} className="btn-outline py-1.5 px-3 text-xs"><Download className="h-3.5 w-3.5" /> CSV</a>
            <a href={`/api/admin/reports?type=${r.type}&format=pdf`} className="btn-primary py-1.5 px-3 text-xs"><Download className="h-3.5 w-3.5" /> PDF</a>
          </div>
        </div>
      ))}
    </div>
  );
}
