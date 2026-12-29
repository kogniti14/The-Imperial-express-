'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, Eye, FileText, RefreshCw, Search, Trash2, Upload } from 'lucide-react';
import {
  MAX_STUDY_PDF_BYTES,
  RESOURCE_AUDIENCES,
  RESOURCE_CATEGORIES,
  RESOURCE_CATEGORY_LABELS,
  RESOURCE_CLASSES,
  RESOURCE_LANGUAGES,
  RESOURCE_STATUSES,
  RESOURCE_SUBJECTS,
  formatFileSize,
} from '@/lib/study-material-constants';
import { formatDate } from '@/lib/utils';

export function AdminResourcesPanel({ notify }: { notify: (msg: string) => void }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [filterCat, setFilterCat] = useState('ALL');
  const [filterClass, setFilterClass] = useState('ALL_FILTER');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [notifyMode, setNotifyMode] = useState<'NONE' | 'STUDENTS' | 'SCHOOLS' | 'BOTH'>('NONE');
  const [files, setFiles] = useState<File[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [editing, setEditing] = useState<any>(null);
  const [versionItem, setVersionItem] = useState<any>(null);
  const [form, setForm] = useState({
    title: '',
    description: '',
    category: 'SYLLABUS',
    classLevel: '6',
    subject: 'Mathematics',
    academicSession: '2026-27',
    language: 'English',
    accessLevel: 'PUBLIC',
    status: 'DRAFT',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set('q', q.trim());
      if (filterCat !== 'ALL') qs.set('category', filterCat);
      if (filterClass !== 'ALL_FILTER') qs.set('classLevel', filterClass);
      if (filterStatus !== 'ALL') qs.set('status', filterStatus);
      const res = await fetch(`/api/admin/resources?${qs.toString()}`);
      setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, [q, filterCat, filterClass, filterStatus]);

  useEffect(() => {
    load();
  }, [load]);

  function readAsDataUri(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (files.length === 0) {
      notify('Select at least one PDF file.');
      return;
    }
    setBusy(true);
    let ok = 0;
    try {
      for (const file of files) {
        if (file.type !== 'application/pdf') {
          notify(`Skipped "${file.name}": only PDF files are allowed.`);
          continue;
        }
        if (file.size > MAX_STUDY_PDF_BYTES) {
          notify(`Skipped "${file.name}": exceeds ${formatFileSize(MAX_STUDY_PDF_BYTES)} limit.`);
          continue;
        }
        const dataUri = await readAsDataUri(file);
        const docTitle = files.length === 1 && form.title.trim() ? form.title.trim() : file.name.replace(/\.pdf$/i, '');
        const res = await fetch('/api/admin/resources', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...form, title: docTitle, action: 'upload', fileName: file.name, fileDataUri: dataUri }),
        });
        const json = await res.json();
        if (res.ok) ok += 1;
        else notify(json.error || `Failed to upload ${file.name}`);
      }
      if (ok > 0) {
        notify(`Uploaded ${ok} PDF document(s) cleanly!`);
        setFiles([]);
        setForm({ ...form, title: '', description: '' });
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function docAction(payload: Record<string, any>, msg: string) {
    const res = await fetch('/api/admin/resources', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (res.ok) {
      notify(msg);
      await load();
    } else {
      notify(json.error || 'Action failed.');
    }
  }

  const c = data?.counts || {};
  const list: any[] = data?.resources || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950">Study Material &amp; Resources Management</h2>
          <p className="text-xs text-imperial-600">
            Upload validated PDFs (magic-byte verified), manage Draft/Publish &amp; version history, and restrict strictly by Class &amp; Target Audience.
          </p>
        </div>
        <button type="button" onClick={load} className="btn-outline py-2 px-3 text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total Documents', val: c.total ?? 0, tone: 'bg-white' },
          { label: 'Published', val: c.published ?? 0, tone: 'bg-emerald-50 border-emerald-200' },
          { label: 'Draft / Review', val: c.draft ?? 0, tone: 'bg-amber-50 border-amber-200' },
          { label: 'Archived', val: c.archived ?? 0, tone: 'bg-ivory-100' },
        ].map((k) => (
          <div key={k.label} className={`rounded-xl border border-ivory-300 p-3.5 ${k.tone}`}>
            <div className="text-[10px] font-bold uppercase tracking-wider text-imperial-500">{k.label}</div>
            <div className="font-serif text-2xl font-bold text-imperial-950 mt-0.5">{k.val}</div>
          </div>
        ))}
      </div>

      {/* Upload Form */}
      <form onSubmit={handleUpload} className="card space-y-4">
        <h3 className="font-serif text-lg font-bold text-imperial-950 flex items-center gap-2">
          <Upload className="h-4 w-4 text-gold-700" /> Upload Educational PDF(s)
        </h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <input className="input text-xs sm:col-span-2" placeholder="Document Title (auto-uses filename for multiple uploads)" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <select className="input text-xs" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {RESOURCE_CATEGORIES.map((cat) => <option key={cat.key} value={cat.key}>{cat.label}</option>)}
          </select>
          <select required className="input text-xs" value={form.classLevel} onChange={(e) => setForm({ ...form, classLevel: e.target.value })}>
            {RESOURCE_CLASSES.map((cl) => <option key={cl} value={cl}>{cl === 'ALL' ? 'All Classes' : `Class ${cl}`}</option>)}
          </select>
          <select required className="input text-xs" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })}>
            {RESOURCE_SUBJECTS.map((sub) => <option key={sub} value={sub}>{sub}</option>)}
          </select>
          <select required className="input text-xs" value={form.accessLevel} onChange={(e) => setForm({ ...form, accessLevel: e.target.value })}>
            {RESOURCE_AUDIENCES.map((aud) => <option key={aud.key} value={aud.key}>{aud.label}</option>)}
          </select>
          <select className="input text-xs" value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>
            {RESOURCE_LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
          <select className="input text-xs" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
            {RESOURCE_STATUSES.filter((s) => s.key !== 'ARCHIVED').map((s) => <option key={s.key} value={s.key}>Initial Status: {s.label}</option>)}
          </select>
          <input className="input text-xs" placeholder="Session (e.g. 2026-27)" value={form.academicSession} onChange={(e) => setForm({ ...form, academicSession: e.target.value })} />
        </div>
        <textarea rows={2} className="input text-xs" placeholder="Short description (optional)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className="text-xs"
            onChange={(e) => setFiles(Array.from(e.target.files || []))}
          />
          <button type="submit" disabled={busy || files.length === 0} className="btn-gold py-2 px-5 text-xs">
            <Upload className="h-3.5 w-3.5" /> {busy ? 'Validating & Uploading…' : `Upload PDF (${files.length})`}
          </button>
        </div>
      </form>

      {/* Filters & Notification Choice */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="relative lg:col-span-2">
          <Search className="h-3.5 w-3.5 text-imperial-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input placeholder="Search title, ID, filename..." className="input py-2 pl-9 text-xs" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input py-2 text-xs" value={filterCat} onChange={(e) => setFilterCat(e.target.value)}>
          <option value="ALL">All Categories</option>
          {RESOURCE_CATEGORIES.map((cat) => <option key={cat.key} value={cat.key}>{cat.label}</option>)}
        </select>
        <select className="input py-2 text-xs" value={filterClass} onChange={(e) => setFilterClass(e.target.value)}>
          <option value="ALL_FILTER">All Classes</option>
          {RESOURCE_CLASSES.map((cl) => <option key={cl} value={cl}>{cl === 'ALL' ? 'General (ALL)' : `Class ${cl}`}</option>)}
        </select>
        <select className="input py-2 text-xs" value={notifyMode} onChange={(e) => setNotifyMode(e.target.value as any)}>
          <option value="NONE">On Publish: No Email</option>
          <option value="STUDENTS">On Publish: Notify Students</option>
          <option value="SCHOOLS">On Publish: Notify Schools</option>
          <option value="BOTH">On Publish: Notify Both</option>
        </select>
      </div>

      {/* Table */}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm text-left">
          <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase">
            <tr>
              <th className="px-4 py-3">Document</th>
              <th className="px-4 py-3">Class / Subject</th>
              <th className="px-4 py-3">Audience</th>
              <th className="px-4 py-3">Status / Ver.</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200">
            {list.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-6 text-center text-sm text-imperial-500">No documents match the current filters.</td></tr>
            ) : (
              list.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 text-xs">
                    <div className="font-mono text-[10px] text-gold-700">{r.docCode || r.id.slice(0, 8)}</div>
                    <b className="flex items-center gap-1"><FileText className="h-3 w-3 text-imperial-500" /> {r.title}</b>
                    <div className="text-[10px] text-imperial-500">{RESOURCE_CATEGORY_LABELS[r.category] || r.category} • {r.fileSize || 'PDF'} • {formatDate(r.updatedAt)}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span className="badge-gold">{r.classLevel === 'ALL' ? 'ALL' : `Class ${r.classLevel || 'All'}`}</span>
                    <div className="text-[10px] text-imperial-600 mt-0.5">{r.subject || 'General'}</div>
                  </td>
                  <td className="px-4 py-3"><span className="badge-navy text-[10px]">{r.accessLevel}</span></td>
                  <td className="px-4 py-3 text-xs">
                    <span className={r.published ? 'badge-emerald' : 'badge-amber'}>{r.status || (r.published ? 'PUBLISHED' : 'DRAFT')}</span>
                    <div className="text-[10px] text-imperial-500 mt-0.5">v{r.version || 1} ({r.downloads} dl)</div>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2 text-[11px] font-bold whitespace-nowrap">
                    <button type="button" onClick={() => setPreviewUrl(`/api/resources/${r.id}/file?inline=1`)} className="text-imperial-800 hover:underline" title="Preview PDF"><Eye className="h-3.5 w-3.5 inline" /></button>
                    <a href={`/api/resources/${r.id}/file`} className="text-imperial-800 hover:underline" title="Download PDF"><Download className="h-3.5 w-3.5 inline" /></a>
                    <button
                      type="button"
                      onClick={() => setEditing({
                        id: r.id,
                        title: r.title,
                        description: r.description || '',
                        category: r.category,
                        classLevel: r.classLevel || 'ALL',
                        subject: r.subject || 'General',
                        language: r.language || 'English',
                        academicSession: r.academicSession || '2026-27',
                        accessLevel: r.accessLevel || 'PUBLIC',
                      })}
                      className="text-imperial-900 hover:underline"
                    >
                      Edit
                    </button>
                    <button type="button" onClick={() => setVersionItem(r)} className="text-sky-700 hover:underline">History</button>
                    <label className="text-gold-700 hover:underline cursor-pointer">
                      Replace
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          if (f.type !== 'application/pdf') { notify('Only PDF files are allowed.'); return; }
                          if (f.size > MAX_STUDY_PDF_BYTES) { notify(`Exceeds ${formatFileSize(MAX_STUDY_PDF_BYTES)} limit.`); return; }
                          const dataUri = await readAsDataUri(f);
                          await docAction({ action: 'replace_pdf', id: r.id, fileName: f.name, fileDataUri: dataUri }, 'PDF replaced & previous version saved!');
                        }}
                      />
                    </label>
                    {r.status === 'ARCHIVED' ? (
                      <button type="button" onClick={() => docAction({ action: 'restore', id: r.id }, 'Restored to Draft!')} className="text-emerald-700 hover:underline">Restore</button>
                    ) : !r.published ? (
                      <button type="button" onClick={() => docAction({ action: 'publish', id: r.id, notifyMode }, 'Published!')} className="text-emerald-700 hover:underline">Publish</button>
                    ) : (
                      <button type="button" onClick={() => docAction({ action: 'unpublish', id: r.id }, 'Unpublished (Draft).')} className="text-amber-700 hover:underline">Unpublish</button>
                    )}
                    {r.status !== 'ARCHIVED' && (
                      <button type="button" onClick={() => { if (!window.confirm(`Archive "${r.title}"? Its file and versions remain safe.`)) return; docAction({ action: 'archive', id: r.id }, 'Archived.'); }} className="text-imperial-500 hover:underline">Archive</button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (!window.confirm(`Move "${r.title}" to Recycle Bin? You can restore it anytime without losing version history.`)) return;
                        docAction({ action: 'delete', id: r.id }, 'Moved to Recycle Bin.');
                      }}
                      className="text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5 inline" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Edit Metadata Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await docAction({ action: 'edit', ...editing }, 'Document details updated!');
              setEditing(null);
            }}
            className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-3 text-xs shadow-2xl"
          >
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-serif text-lg font-bold text-imperial-950">Edit Study Material Metadata</h3>
              <button type="button" onClick={() => setEditing(null)} className="text-imperial-500 font-bold">Close</button>
            </div>
            <input required className="input text-xs" placeholder="Title" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
            <div className="grid grid-cols-2 gap-2.5">
              <select className="input text-xs" value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })}>
                {RESOURCE_CATEGORIES.map((cat) => <option key={cat.key} value={cat.key}>{cat.label}</option>)}
              </select>
              <select className="input text-xs" value={editing.classLevel} onChange={(e) => setEditing({ ...editing, classLevel: e.target.value })}>
                {RESOURCE_CLASSES.map((cl) => <option key={cl} value={cl}>{cl === 'ALL' ? 'All Classes' : `Class ${cl}`}</option>)}
              </select>
              <select className="input text-xs" value={editing.subject} onChange={(e) => setEditing({ ...editing, subject: e.target.value })}>
                {RESOURCE_SUBJECTS.map((sub) => <option key={sub} value={sub}>{sub}</option>)}
              </select>
              <select className="input text-xs" value={editing.accessLevel} onChange={(e) => setEditing({ ...editing, accessLevel: e.target.value })}>
                {RESOURCE_AUDIENCES.map((aud) => <option key={aud.key} value={aud.key}>{aud.label}</option>)}
              </select>
              <select className="input text-xs" value={editing.language} onChange={(e) => setEditing({ ...editing, language: e.target.value })}>
                {RESOURCE_LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
              <input className="input text-xs" value={editing.academicSession} onChange={(e) => setEditing({ ...editing, academicSession: e.target.value })} />
            </div>
            <textarea rows={3} className="input text-xs" placeholder="Description" value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setEditing(null)} className="btn-outline text-xs">Cancel</button>
              <button type="submit" className="btn-gold text-xs">Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {/* Version History Modal */}
      {versionItem && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-3 text-xs shadow-2xl">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-serif text-lg font-bold text-imperial-950">Version History — {versionItem.title}</h3>
              <button type="button" onClick={() => setVersionItem(null)} className="text-imperial-500 font-bold">Close</button>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
              <b>Current: v{versionItem.version || 1}</b> — {versionItem.fileName} ({versionItem.fileSize || 'PDF'})
            </div>
            {(versionItem.versions || []).length === 0 ? (
              <div className="py-4 text-center text-imperial-500">No previous file replacements yet.</div>
            ) : (
              <div className="divide-y divide-ivory-200 max-h-60 overflow-y-auto">
                {(versionItem.versions || []).map((v: any) => (
                  <div key={v.id} className="py-2 flex justify-between gap-2">
                    <div><b>v{v.version}</b> — {v.fileName} ({v.fileSize || 'PDF'})<div className="text-[10px] text-imperial-500">{v.notes || ''} • {v.updatedByName || 'Admin'}</div></div>
                    <div className="text-[10px] text-imperial-400 whitespace-nowrap">{formatDate(v.createdAt)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Inline PDF Preview Modal */}
      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden">
            <div className="flex justify-between items-center px-4 py-3 bg-imperial-950 text-ivory-50 text-sm font-bold">
              <span>PDF Preview</span>
              <button type="button" onClick={() => setPreviewUrl(null)} className="text-gold-300 hover:underline text-xs">Close</button>
            </div>
            <iframe src={previewUrl} title="PDF Preview" className="flex-1 w-full bg-ivory-100" />
          </div>
        </div>
      )}
    </div>
  );
}
