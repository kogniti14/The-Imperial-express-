'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Database, Download, FileSpreadsheet, FileText, RefreshCw, ShieldCheck } from 'lucide-react';

export function SchoolDailyReportsPanel() {
  const [school, setSchool] = useState<any>(null);
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (dateFrom) sp.set('dateFrom', dateFrom);
      if (dateTo) sp.set('dateTo', dateTo);
      const r = await fetch(`/api/school/daily-reports?${sp.toString()}`);
      const d = await r.json();
      if (r.ok) {
        setSchool(d.school || null);
        setReports(Array.isArray(d.reports) ? d.reports : []);
      }
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950 flex items-center gap-2">
            <Database className="h-6 w-6 text-gold-600" /> My Daily Reports &amp; Data Backups
          </h2>
          <p className="text-sm text-imperial-600">
            Strictly isolated daily backups generated automatically every night at 9:00 PM IST for{' '}
            <strong>{school?.schoolName || 'your school'}</strong> ({school?.schoolCode || '—'}).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input type="date" className="input text-xs" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          <input type="date" className="input text-xs" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          <button onClick={load} className="btn-secondary text-xs inline-flex items-center gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 shrink-0" />
        Only your institution&apos;s own school profile, student registrations, payments, exam records, admit cards, results, and certificates are included. Other schools can never view your reports.
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-xs text-left">
          <thead className="bg-imperial-950 text-white uppercase">
            <tr>
              <th className="p-3">Reporting Date</th>
              <th className="p-3">Report ID</th>
              <th className="p-3">Students Included</th>
              <th className="p-3">Collected / Pending</th>
              <th className="p-3">Status</th>
              <th className="p-3">Generated At</th>
              <th className="p-3 text-right">Downloads</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {loading && <tr><td colSpan={7} className="p-6 text-center text-imperial-500">Loading your school backups...</td></tr>}
            {!loading && reports.length === 0 && (
              <tr><td colSpan={7} className="p-6 text-center text-imperial-500">No daily backup reports have been generated for the selected range yet. Automatic generation runs daily at 9:00 PM IST.</td></tr>
            )}
            {!loading && reports.map((rep) => (
              <tr key={rep.id} className="hover:bg-imperial-50/60">
                <td className="p-3 font-semibold">{rep.reportDate}</td>
                <td className="p-3 font-mono text-[11px]">{rep.reportCode}</td>
                <td className="p-3">{rep.studentCount} students <span className="text-[10px] text-emerald-700">(+{rep.newStudentsToday} new)</span></td>
                <td className="p-3">₹{Number(rep.paymentTotalCollected || 0).toLocaleString('en-IN')} / ₹{Number(rep.paymentTotalPending || 0).toLocaleString('en-IN')}</td>
                <td className="p-3">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${rep.status === 'EMAIL_SENT' || rep.status === 'VERIFIED' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                    {rep.status}
                  </span>
                </td>
                <td className="p-3 text-[11px] text-imperial-600">{rep.generatedAt ? new Date(rep.generatedAt).toLocaleString('en-IN') : '—'}</td>
                <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                  {rep.pdfArtifactId && (
                    <a href={`/api/daily-reports/download/${rep.pdfArtifactId}`} className="px-2.5 py-1 rounded border border-rose-300 text-rose-800 hover:bg-rose-50 inline-flex items-center gap-1">
                      <FileText className="h-3 w-3" /> PDF
                    </a>
                  )}
                  {rep.excelArtifactId && (
                    <a href={`/api/daily-reports/download/${rep.excelArtifactId}`} className="px-2.5 py-1 rounded border border-emerald-300 text-emerald-800 hover:bg-emerald-50 inline-flex items-center gap-1">
                      <FileSpreadsheet className="h-3 w-3" /> Excel
                    </a>
                  )}
                  {!rep.pdfArtifactId && !rep.excelArtifactId && <span className="text-imperial-400 inline-flex items-center gap-1"><Download className="h-3 w-3" /> Pending</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
