'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Copy, Download, ExternalLink, QrCode, RefreshCw, Search, X } from 'lucide-react';

const STATUS_STYLE: Record<string, string> = {
  VERIFIED: 'bg-emerald-100 text-emerald-800',
  PENDING: 'bg-amber-100 text-amber-800',
  UNPUBLISHED: 'bg-amber-100 text-amber-800',
  REVOKED: 'bg-rose-100 text-rose-800',
};

export function AdminQrVerifyPanel({ notify }: { notify?: (m: string) => void }) {
  const [subTab, setSubTab] = useState<'records' | 'scans'>('records');
  const [records, setRecords] = useState<any[]>([]);
  const [scanLogs, setScanLogs] = useState<any[]>([]);
  const [summary, setSummary] = useState({ total: 0, verified: 0, pendingOrUnpublished: 0, revoked: 0, recentScans: 0, failedScans: 0 });
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState<{ title: string; verifyUrl: string; qrDataUrl: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
      const r = await fetch(`/api/admin/qr-verify${sp}`, { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) {
        setRecords(Array.isArray(d.records) ? d.records : []);
        setScanLogs(Array.isArray(d.scanLogs) ? d.scanLogs : []);
        if (d.summary) setSummary(d.summary);
      }
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    load();
  }, [load]);

  async function openQrPreview(rec: any) {
    const r = await fetch(`/api/admin/qr-verify?view=preview&code=${encodeURIComponent(rec.code)}&docType=${encodeURIComponent(rec.type)}`);
    const d = await r.json();
    if (r.ok) setPreview({ title: `${rec.label} — ${rec.title}`, verifyUrl: d.verifyUrl, qrDataUrl: d.qrDataUrl });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950 flex items-center gap-2">
            <QrCode className="h-6 w-6 text-gold-600" /> QR Code &amp; Document Verification Management
          </h2>
          <p className="text-xs text-imperial-600">
            All QR codes permanently use the canonical public HTTPS domain <b>https://theimperialexpress.com/verify/…</b> (never localhost or 0.0.0.0:3000).
          </p>
        </div>
        <button type="button" onClick={load} className="btn-outline py-2 px-3 text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-center">
        {[
          ['Total QR Refs', summary.total, 'text-imperial-950'],
          ['Verified', summary.verified, 'text-emerald-700'],
          ['Pending / Draft', summary.pendingOrUnpublished, 'text-amber-700'],
          ['Revoked', summary.revoked, 'text-rose-700'],
          ['Recent Scans', summary.recentScans, 'text-sky-700'],
          ['Failed Scans', summary.failedScans, 'text-rose-700'],
        ].map(([label, val, cls]) => (
          <div key={String(label)} className="card p-3">
            <div className="text-[10px] font-bold uppercase text-imperial-500">{label}</div>
            <div className={`text-2xl font-bold mt-0.5 ${cls}`}>{val}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setSubTab('records')} className={`px-3.5 py-2 rounded-lg text-xs font-bold ${subTab === 'records' ? 'bg-imperial-950 text-gold-300' : 'bg-white border text-imperial-700'}`}>
          All QR Documents ({records.length})
        </button>
        <button type="button" onClick={() => setSubTab('scans')} className={`px-3.5 py-2 rounded-lg text-xs font-bold ${subTab === 'scans' ? 'bg-imperial-950 text-gold-300' : 'bg-white border text-imperial-700'}`}>
          Scan &amp; Verification Activity ({scanLogs.length})
        </button>
        {subTab === 'records' && (
          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-3.5 w-3.5 text-imperial-400 absolute left-3 top-3" />
            <input className="input pl-8 py-2 text-xs" placeholder="Search Student ID, School Code, Cert ID, Roll No..." value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        )}
      </div>

      {subTab === 'records' && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-xs text-left">
            <thead className="bg-imperial-950 text-ivory-50 uppercase">
              <tr>
                <th className="p-3">Document Type</th>
                <th className="p-3">Record &amp; Code</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">QR / PDF Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ivory-200">
              {records.map((rec) => (
                <tr key={`${rec.type}-${rec.id}`} className="hover:bg-ivory-100/60">
                  <td className="p-3 font-semibold text-imperial-800">{rec.label}</td>
                  <td className="p-3">
                    <div className="font-bold text-imperial-950">{rec.title}</div>
                    <div className="text-[11px] font-mono text-imperial-500">{rec.subtitle}</div>
                  </td>
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${STATUS_STYLE[rec.status] || 'bg-slate-100'}`}>{rec.status}</span>
                  </td>
                  <td className="p-3 text-right whitespace-nowrap space-x-2 font-bold text-[11px]">
                    <button type="button" onClick={() => openQrPreview(rec)} className="text-imperial-900 hover:underline"><QrCode className="h-3.5 w-3.5 inline" /> Preview QR</button>
                    <button
                      type="button"
                      onClick={() => { navigator.clipboard?.writeText(rec.verifyUrl); notify?.('Verification URL copied!'); }}
                      className="text-gold-700 hover:underline"
                    >
                      <Copy className="h-3 w-3 inline" /> Copy Link
                    </button>
                    <a href={rec.verifyUrl} target="_blank" rel="noopener noreferrer" className="text-sky-700 hover:underline"><ExternalLink className="h-3 w-3 inline" /> Open</a>
                    {rec.pdfUrl && (
                      <a href={rec.pdfUrl} className="text-emerald-700 hover:underline"><Download className="h-3 w-3 inline" /> Re-issue PDF</a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'scans' && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-xs text-left">
            <thead className="bg-imperial-950 text-ivory-50 uppercase">
              <tr>
                <th className="p-3">Entity</th>
                <th className="p-3">Details</th>
                <th className="p-3">Result</th>
                <th className="p-3">Time (IST)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ivory-200">
              {scanLogs.length === 0 && (
                <tr><td colSpan={4} className="p-6 text-center text-imperial-500">No QR scan logs recorded yet.</td></tr>
              )}
              {scanLogs.map((lg: any) => (
                <tr key={lg.id}>
                  <td className="p-3 font-semibold">{lg.entity}</td>
                  <td className="p-3 font-mono text-[11px] text-imperial-600">{lg.details || '—'}</td>
                  <td className="p-3"><span className={lg.status === 'SUCCESS' ? 'badge-emerald' : lg.status === 'FAILED' ? 'badge-rose' : 'badge-amber'}>{lg.status}</span></td>
                  <td className="p-3 text-[11px] text-imperial-500 whitespace-nowrap">{new Date(lg.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 text-center space-y-4 shadow-2xl">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-serif text-base font-bold text-imperial-950 truncate">{preview.title}</h3>
              <button type="button" onClick={() => setPreview(null)}><X className="h-4 w-4" /></button>
            </div>
            <img src={preview.qrDataUrl} alt="Official Verification QR" className="mx-auto h-56 w-56 rounded-xl border border-ivory-300" />
            <div className="text-[10px] font-bold tracking-widest uppercase text-imperial-500">SCAN TO VERIFY</div>
            <div className="font-mono text-[11px] bg-ivory-100 p-2 rounded-lg break-all text-imperial-800">{preview.verifyUrl}</div>
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={() => { navigator.clipboard?.writeText(preview.verifyUrl); notify?.('Public HTTPS QR URL copied!'); }}
                className="btn-gold text-xs py-2 px-4 inline-flex items-center gap-1"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Copy URL
              </button>
              <a href={preview.verifyUrl} target="_blank" rel="noopener noreferrer" className="btn-outline text-xs py-2 px-4">Test Link</a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
