'use client';

import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

export function FaqAccordion({ items }: { items: Array<{ id: string; category: string; question: string; answer: string }> }) {
  const [openId, setOpenId] = useState<string | null>(items[0]?.id || null);
  return (
    <div className="space-y-3">
      {items.map((f) => {
        const isOpen = openId === f.id;
        return (
          <div key={f.id} className="rounded-xl border border-ivory-300 bg-white overflow-hidden transition hover:border-gold-300">
            <button
              type="button"
              onClick={() => setOpenId(isOpen ? null : f.id)}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
            >
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-gold-700 block mb-0.5">{f.category}</span>
                <span className="font-semibold text-sm sm:text-base text-imperial-950">{f.question}</span>
              </div>
              <ChevronDown className={`h-5 w-5 text-imperial-500 shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180 text-gold-600' : ''}`} />
            </button>
            {isOpen && (
              <div className="px-5 pb-5 text-sm leading-relaxed text-imperial-700 border-t border-ivory-200 pt-3 whitespace-pre-line">
                {f.answer}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
