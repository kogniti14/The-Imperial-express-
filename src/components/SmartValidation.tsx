'use client';

import React from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import {
  computeCompletionStats,
  scrollToFieldById,
  type FieldVisualState,
  type RequirementItem,
} from '@/lib/smart-validation';

/**
 * Returns Tailwind classes for inputs/selects/textareas reflecting exact validation state.
 */
export function getSmartInputClass(state: FieldVisualState, extra = ''): string {
  const base = 'input transition-colors pr-9';
  if (state === 'valid') {
    return `${base} border-emerald-500 bg-emerald-50/40 focus:border-emerald-600 focus:ring-emerald-200 ${extra}`;
  }
  if (state === 'invalid') {
    return `${base} border-rose-500 bg-rose-50/70 focus:border-rose-600 focus:ring-rose-200 ${extra}`;
  }
  return `${base} ${extra}`;
}

/**
 * Smart wrapper rendering label, validation icon (green tick or red alert),
 * and specific error message below the control only when interacted or submit attempted.
 */
export function SmartField({
  id,
  label,
  required = true,
  state,
  error,
  validHint,
  className = '',
  children,
}: {
  id?: string;
  label: string;
  required?: boolean;
  state: FieldVisualState;
  error?: string;
  validHint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div id={id ? `${id}-wrap` : undefined} className={className}>
      <label htmlFor={id} className="label flex items-center justify-between gap-2">
        <span>
          {label} {required && <span className="text-rose-600">*</span>}
        </span>
        {state === 'valid' && (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 normal-case tracking-normal">
            <CheckCircle2 className="h-3.5 w-3.5" /> {validHint || 'Valid'}
          </span>
        )}
        {state === 'invalid' && (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 normal-case tracking-normal">
            <AlertCircle className="h-3.5 w-3.5" /> Required
          </span>
        )}
      </label>

      <div className="relative">
        {children}
        {state === 'valid' && (
          <CheckCircle2
            aria-hidden="true"
            className="h-4 w-4 text-emerald-600 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
          />
        )}
        {state === 'invalid' && (
          <AlertCircle
            aria-hidden="true"
            className="h-4 w-4 text-rose-600 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
          />
        )}
      </div>

      {state === 'invalid' && error && (
        <p role="alert" className="mt-1 text-[11px] font-semibold text-rose-700 flex items-center gap-1">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Live Mandatory Requirements Completion Bar for multi-step & long registration forms.
 * Shows completed count and percentage cleanly without red error styling until
 * `showErrors` becomes true (after the user attempts to submit/continue).
 */
export function FormCompletionBar({
  title = 'Registration Completion',
  items,
  onJump,
  showErrors = false,
  isItemErrorVisible,
}: {
  title?: string;
  items: RequirementItem[];
  onJump?: (item: RequirementItem) => void;
  showErrors?: boolean;
  isItemErrorVisible?: (item: RequirementItem) => boolean;
}) {
  const stats = computeCompletionStats(items);
  const allDone = stats.remaining === 0 && stats.total > 0;
  const anyVisibleError = items.some(
    (item) => !item.valid && (isItemErrorVisible ? isItemErrorVisible(item) : showErrors)
  );

  return (
    <div
      className={`rounded-2xl border p-4 space-y-3 transition ${
        allDone
          ? 'border-emerald-300 bg-emerald-50/50'
          : 'border-gold-300 bg-white shadow-sm'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-imperial-950">
          {allDone ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          ) : anyVisibleError ? (
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          ) : null}
          <span>
            {title}: <span className={allDone ? 'text-emerald-700' : 'text-imperial-950'}>{stats.completed}/{stats.total}</span> Mandatory Requirements Completed
          </span>
        </div>
        <span
          className={`font-mono text-xs font-bold px-2.5 py-0.5 rounded-full ${
            allDone
              ? 'bg-emerald-600 text-white'
              : 'bg-imperial-950 text-gold-300'
          }`}
        >
          {stats.percent}%
        </span>
      </div>

      {/* Progress Bar — neutral Imperial/Gold before submit attempt, emerald at 100% */}
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-ivory-200">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            allDone
              ? 'bg-emerald-600'
              : 'bg-gradient-to-r from-imperial-900 to-gold-500'
          }`}
          style={{ width: `${stats.percent}%` }}
        />
      </div>

      {/* Compact clickable pills: neutral before submit, red ONLY after submit attempt on that item's step */}
      <div className="flex flex-wrap gap-1.5">
        {items.map((item) => {
          const showItemErr = !item.valid && (isItemErrorVisible ? isItemErrorVisible(item) : showErrors);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => (onJump ? onJump(item) : scrollToFieldById(item.id))}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition cursor-pointer ${
                item.valid
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200 hover:bg-emerald-200'
                  : showItemErr
                    ? 'bg-rose-50 text-rose-700 border border-rose-300 hover:bg-rose-100'
                    : 'bg-ivory-100 text-imperial-700 border border-ivory-300 hover:border-gold-400'
              }`}
            >
              {item.valid ? (
                <CheckCircle2 className="h-3 w-3 shrink-0" />
              ) : showItemErr ? (
                <AlertCircle className="h-3 w-3 shrink-0" />
              ) : null}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Red summary list displayed when user attempts to proceed or submit with incomplete mandatory fields.
 */
export function PendingRequirementsBanner({
  missing,
  heading = 'Please complete the following mandatory requirements before continuing:',
  onJump,
}: {
  missing: RequirementItem[];
  heading?: string;
  onJump?: (item: RequirementItem) => void;
}) {
  if (missing.length === 0) return null;
  return (
    <div
      role="alert"
      className="rounded-xl border-2 border-rose-300 bg-rose-50/90 p-4 space-y-2 text-xs text-rose-900"
    >
      <div className="font-bold flex items-center gap-2 text-sm">
        <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
        <span>{heading}</span>
      </div>
      <ul className="grid sm:grid-cols-2 gap-1.5 pl-1">
        {missing.map((m) => (
          <li key={m.id}>
            <button
              type="button"
              onClick={() => (onJump ? onJump(m) : scrollToFieldById(m.id))}
              className="text-left hover:underline font-semibold text-rose-800"
            >
              • {m.error}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
