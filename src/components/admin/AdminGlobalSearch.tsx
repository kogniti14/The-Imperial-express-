'use client';

import React, { useEffect, useState } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';

interface Hit {
  type: string;
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  tab: string;
}

export function AdminGlobalSearch({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Hit[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setOpen(false);
      return;
    }
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`/api/admin/search?q=${encodeURIComponent(trimmed)}`);
        const d = await r.json();
        setResults(Array.isArray(d?.results) ? d.results : []);
        setOpen(true);
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="relative">
      <div className="relative">
        <Search className="h-4 w-4 text-imperial-400 absolute left-3.5 top-3" />
        <input
          className="input pl-10 pr-9 bg-white border-gold-300 shadow-sm text-sm"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => { if (results.length > 0) setOpen(true); }}
          placeholder="Global Search: School, Student ID, Exam, Reg No., Payment Ref, Certificate, Ticket, Enquiry..."
        />
        {q && (
          <button
            type="button"
            onClick={() => { setQ(''); setResults([]); setOpen(false); }}
            className="absolute right-3 top-2.5 text-imperial-400 hover:text-imperial-800"
            aria-label="Clear search"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute z-40 left-0 right-0 mt-1.5 rounded-xl bg-white border border-ivory-300 shadow-2xl max-h-96 overflow-y-auto divide-y divide-ivory-100">
          {loading && <div className="p-4 text-xs text-imperial-500 text-center">Searching platform records…</div>}
          {!loading && results.length === 0 && (
            <div className="p-4 text-xs text-imperial-500 text-center">No matching records found for &ldquo;{q}&rdquo;.</div>
          )}
          {!loading && results.map((h) => (
            <button
              key={`${h.type}-${h.id}`}
              type="button"
              onClick={() => {
                onNavigate(h.tab);
                setOpen(false);
              }}
              className="w-full text-left px-4 py-2.5 hover:bg-ivory-100 flex items-center justify-between gap-3 transition"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-imperial-950 text-gold-300">{h.type}</span>
                  <span className="font-semibold text-xs text-imperial-950 truncate">{h.title}</span>
                </div>
                <div className="text-[11px] text-imperial-500 truncate mt-0.5">{h.subtitle}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-ivory-200 text-imperial-700">{h.badge}</span>
                <ArrowRight className="h-3.5 w-3.5 text-imperial-400" />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
