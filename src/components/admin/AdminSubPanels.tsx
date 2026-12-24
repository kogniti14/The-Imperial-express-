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
  const [form, setForm] = useState({ code: '', title: '', shortTitle: '', subject: 'Mathematics', fee: '600', durationMinutes: '60', totalMarks: '100', totalQuestions: '50', examMode: 'HYBRID', examDate: '2027-04-25', registrationCloseAt: '2027-04-01', description: '' });

  async function createExam(e: React.FormEvent) {
    e.preventDefault();
    const res = await adminPost({ entity: 'examinations', action: 'create', data: form });
    if (res.success) { notify('Examination created!'); setForm({ ...form, code: '', title: '', shortTitle: '', description: '' }); onRefresh(); }
    else notify(res.error || 'Failed to create exam.');
  }

  return (
    <div className="space-y-6">
      <form onSubmit={createExam} className="card grid sm:grid-cols-3 gap-3">
        <div className="sm:col-span-3 font-serif text-xl font-bold text-imperial-950">Create New Examination</div>
        <input required className="input" placeholder="Code (e.g. IHOO)" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value, shortTitle: e.target.value })} />
        <input required className="input sm:col-span-2" placeholder="Full Examination Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <input required className="input" placeholder="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
        <input required type="number" className="input" placeholder="Fee (INR)" value={form.fee} onChange={(e) => setForm({ ...form, fee: e.target.value })} />
        <select className="input" value={form.examMode} onChange={(e) => setForm({ ...form, examMode: e.target.value })}><option>HYBRID</option><option>ONLINE</option><option>OFFLINE</option></select>
        <input required type="date" className="input" value={form.examDate} onChange={(e) => setForm({ ...form, examDate: e.target.value })} />
        <input required type="date" className="input" value={form.registrationCloseAt} onChange={(e) => setForm({ ...form, registrationCloseAt: e.target.value })} />
        <button type="submit" className="btn-gold"><Plus className="h-4 w-4" /> Create Exam</button>
        <textarea className="input sm:col-span-3" rows={2} placeholder="Examination description..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm text-left">
          <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase"><tr><th className="px-4 py-3">Code</th><th className="px-4 py-3">Title</th><th className="px-4 py-3">Fee</th><th className="px-4 py-3">Exam Date</th><th className="px-4 py-3">Registrations / Questions</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
          <tbody className="divide-y divide-ivory-200">
            {items.map((ex) => (
              <tr key={ex.id}>
                <td className="px-4 py-3 font-bold">{ex.shortTitle}</td>
                <td className="px-4 py-3 font-medium">{ex.title}</td>
                <td className="px-4 py-3">{formatCurrency(ex.fee)}</td>
                <td className="px-4 py-3 text-xs">{formatDate(ex.examDate)}</td>
                <td className="px-4 py-3 text-xs">{ex._count?.registrations ?? 0} / {ex._count?.examQuestions ?? 0}</td>
                <td className="px-4 py-3 text-xs space-x-1">
                  <span className={ex.resultsPublished ? 'badge-emerald' : 'badge-amber'}>{ex.resultsPublished ? 'Results Live' : 'Results Draft'}</span>
                  <span className={ex.answerKeyReleased ? 'badge-navy' : 'badge-amber'}>{ex.answerKeyReleased ? 'Key Open' : 'Key Sealed'}</span>
                </td>
                <td className="px-4 py-3 text-right space-x-2">
                  <button
                    onClick={async () => { await adminPost({ entity: 'examinations', action: 'update', id: ex.id, data: { ...ex, answerKeyReleased: !ex.answerKeyReleased } }); notify('Answer key toggle updated.'); onRefresh(); }}
                    className="text-xs font-bold text-imperial-700 hover:underline"
                  >
                    {ex.answerKeyReleased ? 'Seal Key' : 'Release Key'}
                  </button>
                  <button
                    onClick={async () => { await adminPost({ entity: 'examinations', action: 'delete', id: ex.id }); notify('Exam archived.'); onRefresh(); }}
                    className="text-xs font-bold text-rose-700 hover:underline"
                  >
                    Archive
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

export function AdminQuestionsPanel({ items, exams, onRefresh, notify }: { items: any[]; exams: any[]; onRefresh: () => void; notify: (m: string) => void }) {
  const [form, setForm] = useState({ subject: 'Mathematics', classLevel: '8', topic: 'Algebra', difficulty: 'MEDIUM', questionText: '', optA: '', optB: '', optC: '', optD: '', correctOption: '0', marks: '2', negativeMarks: '0', examinationId: exams[0]?.id || '', explanation: '' });
  const [importFile, setImportFile] = useState<File | null>(null);

  async function addQ(e: React.FormEvent) {
    e.preventDefault();
    const res = await adminPost({ entity: 'questions', action: 'create', data: form });
    if (res.success) { notify('Question added to bank!'); setForm({ ...form, questionText: '', optA: '', optB: '', optC: '', optD: '', explanation: '' }); onRefresh(); }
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
          <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase"><tr><th className="px-4 py-3">Subject / Class</th><th className="px-4 py-3">Topic</th><th className="px-4 py-3">Question</th><th className="px-4 py-3">Difficulty</th><th className="px-4 py-3 text-right">Delete</th></tr></thead>
          <tbody className="divide-y divide-ivory-200">
            {items.map((q) => (
              <tr key={q.id}>
                <td className="px-4 py-3 text-xs"><b>{q.subject}</b><br />Class {q.classLevel}</td>
                <td className="px-4 py-3 text-xs">{q.topic}</td>
                <td className="px-4 py-3 text-xs max-w-md">{q.questionText}</td>
                <td className="px-4 py-3"><span className="badge-navy">{q.difficulty}</span></td>
                <td className="px-4 py-3 text-right"><button onClick={async () => { await adminPost({ entity: 'questions', action: 'delete', id: q.id }); onRefresh(); notify('Deleted'); }} className="text-rose-600"><Trash2 className="h-4 w-4" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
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
