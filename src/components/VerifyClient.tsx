'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { ShieldCheck, ShieldX, Search, Download } from 'lucide-react';
import { DualBrandHeader } from '@/components/DualBrandHeader';
import { formatDate } from '@/lib/utils';

export default function VerifyClient({ initialCode = '' }: { initialCode?: string }) {
  const [code, setCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const verify = useCallback(async (val: string) => {
    if (!val.trim()) return;
    setLoading(true);
    setError(null);
    setData(null);
    try {
      const res = await fetch(`/api/verify/${encodeURIComponent(val.trim())}`);
      const json = await res.json();
      if (!res.ok) setError(json.message || json.error || 'Record not found.');
      else setData(json);
    } catch {
      setError('Unable to reach verification service.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialCode) verify(initialCode);
  }, [initialCode, verify]);

  return (
    <PublicLayout>
      <PageHero
        badge="Cryptographic & Registry Check"
        title="Verify Certificate & Credentials"
        subtitle="Authenticate Certificates, Admit Cards, and Registrations issued by THE IMPERIAL EXPRESS using the unique Verification ID or QR Code."
      />
      <section className="py-14">
        <div className="container-page max-w-3xl space-y-6">
          <form onSubmit={(e) => { e.preventDefault(); verify(code); }} className="card border-gold-300 shadow-imperial space-y-4">
            <label className="label">Certificate Verification ID / Admit Card QR / Reg Number</label>
            <div className="flex gap-3">
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. IEV-2026-EXC-0001"
                className="input flex-1"
              />
              <button type="submit" disabled={loading} className="btn-gold">
                <Search className="h-4 w-4" /> {loading ? 'Checking…' : 'Verify'}
              </button>
            </div>
            <p className="text-xs text-imperial-500">Enter the unique Verification ID printed beside the QR code on your certificate.</p>
          </form>

          {error && (
            <div className="card border-rose-300 bg-rose-50 flex items-center gap-4">
              <ShieldX className="h-10 w-10 text-rose-600 shrink-0" />
              <div>
                <h3 className="font-bold text-rose-900">Verification Failed</h3>
                <p className="text-sm text-rose-700">{error}</p>
              </div>
            </div>
          )}

          {data && (
            <div className={`card border-2 ${data.valid ? 'border-emerald-400 bg-emerald-50/40' : 'border-rose-400 bg-rose-50/40'}`}>
              <div className="flex items-start gap-4">
                {data.valid ? (
                  <ShieldCheck className="h-12 w-12 text-emerald-600 shrink-0" />
                ) : (
                  <ShieldX className="h-12 w-12 text-rose-600 shrink-0" />
                )}
                <div className="flex-1 space-y-3">
                  <div>
                    {data.branding && (
                      <div className="mb-3">
                        <DualBrandHeader
                          schoolId={data.branding.schoolId}
                          schoolName={data.branding.schoolName}
                          schoolCode={data.branding.schoolCode}
                          schoolLogoStatus={data.branding.logoStatus}
                          schoolLogoUrl={data.branding.logoUrl}
                          size="sm"
                          theme="light"
                        />
                      </div>
                    )}
                    <span className={data.valid ? 'badge-emerald' : 'badge-rose'}>
                      {data.valid ? 'AUTHENTIC & VERIFIED' : 'REVOKED / NOT CONFIRMED'} • {data.type}
                    </span>
                    <h2 className="font-serif text-3xl font-bold text-imperial-950 mt-2">
                      {data.record.recipientName || data.record.candidateName || data.record.studentName}
                    </h2>
                    <div className="text-sm text-imperial-700">{data.record.schoolName}</div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3 rounded-xl bg-white p-4 border border-ivory-300 text-xs">
                    {Object.entries(data.record)
                      .filter(([k, v]) => v !== null && k !== 'downloadUrl' && k !== 'recipientName' && k !== 'candidateName' && k !== 'studentName' && k !== 'schoolName')
                      .map(([k, v]) => (
                        <div key={k}>
                          <div className="text-imperial-400 uppercase font-semibold">{k.replace(/([A-Z])/g, ' $1')}</div>
                          <div className="text-imperial-900 font-semibold mt-0.5">
                            {k.toLowerCase().includes('date') ? formatDate(String(v)) : String(v)}
                          </div>
                        </div>
                      ))}
                  </div>
                  {data.record.downloadUrl && (
                    <a href={data.record.downloadUrl} className="btn-primary text-xs">
                      <Download className="h-4 w-4" /> Download Official PDF
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </PublicLayout>
  );
}
