'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { ShieldCheck, ShieldX, Clock, Search, Download, AlertTriangle } from 'lucide-react';
import { DualBrandHeader } from '@/components/DualBrandHeader';
import { formatDate } from '@/lib/utils';

const OUTCOME_STYLE: Record<string, { border: string; bg: string; badge: string; label: string; icon: 'ok' | 'warn' | 'bad' }> = {
  VERIFIED: { border: 'border-emerald-400', bg: 'bg-emerald-50/50', badge: 'badge-emerald', label: 'VERIFIED & AUTHENTIC', icon: 'ok' },
  PENDING: { border: 'border-amber-400', bg: 'bg-amber-50/50', badge: 'badge-amber', label: 'PENDING APPROVAL', icon: 'warn' },
  UNPUBLISHED: { border: 'border-amber-400', bg: 'bg-amber-50/50', badge: 'badge-amber', label: 'UNPUBLISHED / NOT RELEASED', icon: 'warn' },
  REVOKED: { border: 'border-rose-400', bg: 'bg-rose-50/50', badge: 'badge-rose', label: 'REVOKED / INACTIVE', icon: 'bad' },
  INVALID: { border: 'border-rose-400', bg: 'bg-rose-50/50', badge: 'badge-rose', label: 'INVALID REFERENCE', icon: 'bad' },
};

export default function VerifyClient({
  initialCode = '',
  docType = '',
}: {
  initialCode?: string;
  docType?: string;
}) {
  const [code, setCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const verify = useCallback(async (val: string, typeHint?: string) => {
    const clean = val.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    setData(null);
    try {
      const qs = typeHint ? `?type=${encodeURIComponent(typeHint)}` : '';
      const res = await fetch(`/api/verify/${encodeURIComponent(clean)}${qs}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) setError(json.message || json.error || 'No matching official document found.');
      else setData(json);
    } catch {
      setError('Unable to reach verification service. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialCode) verify(initialCode, docType);
  }, [initialCode, docType, verify]);

  const outcomeKey = data?.verificationStatus || (data?.valid ? 'VERIFIED' : 'INVALID');
  const style = OUTCOME_STYLE[outcomeKey] || OUTCOME_STYLE.INVALID;

  return (
    <PublicLayout>
      <PageHero
        badge="Official Public Registry Check"
        title="OFFICIAL DOCUMENT VERIFICATION"
        subtitle="Verify the authenticity and current status of an official document issued by THE IMPERIAL EXPRESS."
      />
      <section className="py-14">
        <div className="container-page max-w-3xl space-y-6">
          <form onSubmit={(e) => { e.preventDefault(); verify(code, ''); }} className="card border-gold-300 shadow-imperial space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="label mb-0">Student ID / Certificate ID / Admit Card QR / Report Card / School Code</label>
              <span className="text-[11px] font-semibold text-imperial-500">No login required</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. IE-STU-26-687432 or IEV-2026-EXC-0001"
                className="input flex-1 font-mono"
              />
              <button type="submit" disabled={loading} className="btn-gold shrink-0">
                <Search className="h-4 w-4" /> {loading ? 'Verifying…' : 'Verify Now'}
              </button>
            </div>
            <p className="text-xs text-imperial-500">
              Scan the QR code on any official THE IMPERIAL EXPRESS document or enter its unique verification reference above.
            </p>
          </form>

          {error && (
            <div className="card border-2 border-rose-300 bg-rose-50 flex items-start gap-4">
              <ShieldX className="h-10 w-10 text-rose-600 shrink-0" />
              <div>
                <span className="badge-rose mb-1">INVALID</span>
                <h3 className="font-bold text-rose-900">Verification Failed</h3>
                <p className="text-sm text-rose-700 mt-0.5">{error}</p>
              </div>
            </div>
          )}

          {data && (
            <div className={`card border-2 ${style.border} ${style.bg}`}>
              <div className="flex items-start gap-4">
                {style.icon === 'ok' ? (
                  <ShieldCheck className="h-12 w-12 text-emerald-600 shrink-0" />
                ) : style.icon === 'warn' ? (
                  <Clock className="h-12 w-12 text-amber-600 shrink-0" />
                ) : (
                  <AlertTriangle className="h-12 w-12 text-rose-600 shrink-0" />
                )}
                <div className="flex-1 space-y-3 min-w-0">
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
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={style.badge}>{style.label}</span>
                      <span className="badge-navy">{String(data.type || '').replace(/_/g, ' ')}</span>
                    </div>
                    <h2 className="font-serif text-2xl sm:text-3xl font-bold text-imperial-950 mt-2">
                      {data.record.recipientName || data.record.candidateName || data.record.studentName || data.record.schoolName}
                    </h2>
                    {data.record.schoolName && data.record.studentName && (
                      <div className="text-sm text-imperial-700">{data.record.schoolName}</div>
                    )}
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3 rounded-xl bg-white p-4 border border-ivory-300 text-xs">
                    {Object.entries(data.record)
                      .filter(([k, v]) => v !== null && v !== undefined && k !== 'downloadUrl' && k !== 'recipientName' && k !== 'candidateName' && k !== 'studentName' && k !== 'schoolName')
                      .map(([k, v]) => (
                        <div key={k}>
                          <div className="text-imperial-400 uppercase font-semibold text-[10px]">{k.replace(/([A-Z])/g, ' $1')}</div>
                          <div className="text-imperial-900 font-semibold mt-0.5 break-words">
                            {k.toLowerCase().includes('date') ? formatDate(String(v)) : String(v)}
                          </div>
                        </div>
                      ))}
                  </div>

                  {data.record.downloadUrl && outcomeKey === 'VERIFIED' && (
                    <a href={data.record.downloadUrl} className="btn-primary text-xs inline-flex items-center gap-2">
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
