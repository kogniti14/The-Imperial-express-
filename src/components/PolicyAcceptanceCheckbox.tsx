'use client';

import React from 'react';
import Link from 'next/link';
import { AlertCircle, ShieldCheck } from 'lucide-react';
import { CURRENT_POLICY_VERSION, POLICY_VALIDATION_ERROR } from '@/lib/policy-constants';

export interface PolicyAcceptanceCheckboxProps {
  id?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  showError?: boolean;
  errorMessage?: string;
}

/**
 * Mandatory Policy Acceptance Checkbox — THE IMPERIAL EXPRESS.
 * Strictly unchecked by default (controlled via parent state initialized to `false`).
 * Opens each of the four official policy documents in a new tab.
 */
export function PolicyAcceptanceCheckbox({
  id = 'ie-policy-acceptance',
  checked,
  onChange,
  showError = false,
  errorMessage = POLICY_VALIDATION_ERROR,
}: PolicyAcceptanceCheckboxProps) {
  return (
    <div
      className={`rounded-xl border p-4 sm:p-5 transition ${
        showError && !checked
          ? 'border-rose-400 bg-rose-50/70'
          : checked
            ? 'border-emerald-300 bg-emerald-50/40'
            : 'border-gold-300 bg-ivory-50/90'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-imperial-800">
          <ShieldCheck className="h-3.5 w-3.5 text-gold-700" /> Mandatory Policy Acceptance
        </span>
        <span className="font-mono text-[10px] font-semibold text-imperial-500">
          Policy v{CURRENT_POLICY_VERSION}
        </span>
      </div>

      <label
        htmlFor={id}
        className="flex items-start gap-3 cursor-pointer select-none text-xs sm:text-[13px] leading-relaxed text-imperial-900"
      >
        <input
          id={id}
          name="policyAccepted"
          type="checkbox"
          checked={checked}
          required
          aria-required="true"
          aria-invalid={showError && !checked}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 h-5 w-5 min-w-[20px] rounded border-imperial-400 accent-imperial-950 cursor-pointer focus:ring-2 focus:ring-gold-400"
        />
        <span>
          I have read and agree to the{' '}
          <Link
            href="/terms"
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="font-bold text-imperial-950 underline decoration-gold-500 underline-offset-2 hover:text-gold-700"
          >
            Terms and Conditions
          </Link>
          ,{' '}
          <Link
            href="/privacy"
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="font-bold text-imperial-950 underline decoration-gold-500 underline-offset-2 hover:text-gold-700"
          >
            Privacy Policy
          </Link>
          ,{' '}
          <Link
            href="/refund-policy"
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="font-bold text-imperial-950 underline decoration-gold-500 underline-offset-2 hover:text-gold-700"
          >
            Refund and Cancellation Policy
          </Link>
          , and{' '}
          <Link
            href="/data-protection"
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="font-bold text-imperial-950 underline decoration-gold-500 underline-offset-2 hover:text-gold-700"
          >
            Data Protection Policy
          </Link>{' '}
          of THE IMPERIAL EXPRESS. I confirm that the information provided is accurate and that I am authorised to submit this registration.
        </span>
      </label>

      {showError && !checked && (
        <div
          role="alert"
          className="mt-3 flex items-center gap-2 rounded-lg bg-rose-100/90 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}
    </div>
  );
}
