'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';

export interface BulkActionDef {
  id: string;
  label: string;
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'gold';
  requireConfirm?: boolean;
  confirmTitle?: string;
  confirmWarning?: string;
  disabled?: boolean;
}

export function useRowSelection(pageIds: string[], totalMatching?: number) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectAllMatching, setSelectAllMatching] = useState(false);

  const selectedOnPage = pageIds.filter((id) => selectedIds.has(id)).length;
  const isAllOnPageSelected = pageIds.length > 0 && (selectAllMatching || selectedOnPage === pageIds.length);
  const isIndeterminate = !selectAllMatching && selectedOnPage > 0 && selectedOnPage < pageIds.length;
  const effectiveCount = selectAllMatching && typeof totalMatching === 'number' ? totalMatching : selectedIds.size;

  function toggleOne(id: string) {
    setSelectAllMatching(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllOnPage() {
    if (isAllOnPageSelected) {
      clearSelection();
      return;
    }
    setSelectAllMatching(false);
    setSelectedIds(new Set(pageIds));
  }

  function enableSelectAllMatching() {
    setSelectAllMatching(true);
    setSelectedIds(new Set(pageIds));
  }

  function clearSelection() {
    setSelectAllMatching(false);
    setSelectedIds(new Set());
  }

  function isSelected(id: string) {
    return selectAllMatching || selectedIds.has(id);
  }

  return {
    selectedIds: Array.from(selectedIds),
    selectedSet: selectedIds,
    selectAllMatching,
    effectiveCount,
    isAllOnPageSelected,
    isIndeterminate,
    isSelected,
    toggleOne,
    toggleAllOnPage,
    enableSelectAllMatching,
    clearSelection,
  };
}

export function SelectAllCheckbox({
  checked,
  indeterminate,
  onChange,
  label = 'Select All',
}: {
  checked: boolean;
  indeterminate: boolean;
  onChange: () => void;
  label?: string;
}) {
  const ref = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);

  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      title={label}
      checked={checked}
      onChange={onChange}
      className="h-4 w-4 accent-gold-500 cursor-pointer rounded"
    />
  );
}

const BTN_STYLES: Record<NonNullable<BulkActionDef['variant']>, string> = {
  default: 'bg-white/15 hover:bg-white/25 text-white',
  success: 'bg-emerald-600 hover:bg-emerald-500 text-white',
  warning: 'bg-amber-600 hover:bg-amber-500 text-white',
  danger: 'bg-rose-600 hover:bg-rose-500 text-white',
  gold: 'bg-gold-500 hover:bg-gold-400 text-imperial-950',
};

export function BulkActionToolbar({
  selectedCount,
  pageCount,
  totalMatching,
  selectAllMatching,
  onSelectAllMatching,
  onClear,
  actions,
  onAction,
  busy = false,
}: {
  selectedCount: number;
  pageCount: number;
  totalMatching?: number;
  selectAllMatching?: boolean;
  onSelectAllMatching?: () => void;
  onClear: () => void;
  actions: BulkActionDef[];
  onAction: (actionId: string) => void | Promise<void>;
  busy?: boolean;
}) {
  const [confirmAction, setConfirmAction] = useState<BulkActionDef | null>(null);

  if (selectedCount <= 0) return null;

  const canExpandToAll =
    typeof totalMatching === 'number' &&
    totalMatching > pageCount &&
    !selectAllMatching &&
    selectedCount >= pageCount &&
    Boolean(onSelectAllMatching);

  return (
    <>
      <div className="rounded-xl bg-imperial-950 text-ivory-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs shadow-lg border border-gold-400/30">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center rounded-full bg-gold-500/20 border border-gold-400/50 px-2.5 py-0.5 font-bold text-gold-300 tabular-nums">
            {selectAllMatching ? `All ${selectedCount} matching selected` : `${selectedCount} selected`}
          </span>
          {canExpandToAll && (
            <button
              type="button"
              onClick={onSelectAllMatching}
              className="underline text-gold-300 hover:text-gold-200 font-semibold"
            >
              Select all {totalMatching} matching records across all pages
            </button>
          )}
          <button type="button" onClick={onClear} className="text-imperial-300 hover:text-white inline-flex items-center gap-1">
            <X className="h-3 w-3" /> Clear
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {busy && <Loader2 className="h-4 w-4 animate-spin text-gold-300 mr-1" />}
          {actions.map((act) => (
            <button
              key={act.id}
              type="button"
              disabled={busy || act.disabled}
              onClick={() => (act.requireConfirm ? setConfirmAction(act) : onAction(act.id))}
              className={`px-3 py-1.5 rounded-lg font-bold transition disabled:opacity-40 ${BTN_STYLES[act.variant || 'default']}`}
            >
              {act.label}
            </button>
          ))}
        </div>
      </div>

      {confirmAction && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl text-xs">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-rose-100 p-2 text-rose-700 shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-serif text-lg font-bold text-imperial-950">
                  {confirmAction.confirmTitle || `Confirm ${confirmAction.label}`}
                </h3>
                <p className="text-imperial-700 mt-1">
                  Are you sure you want to apply <b>{confirmAction.label}</b> to <b>{selectedCount}</b> selected record{selectedCount === 1 ? '' : 's'}?
                </p>
                {confirmAction.confirmWarning && (
                  <p className="text-rose-700 font-semibold mt-2">{confirmAction.confirmWarning}</p>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setConfirmAction(null)} className="btn-outline px-4 py-2 text-xs">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = confirmAction.id;
                  setConfirmAction(null);
                  await onAction(id);
                }}
                className="rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold px-4 py-2 text-xs"
              >
                Confirm {confirmAction.label}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** Utility to export selected rows cleanly as a CSV download with formula-injection protection. */
export function exportRowsToCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  const esc = (v: unknown) => {
    const raw = String(v ?? '');
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
