'use client';

import React from 'react';
import { AlertCircle, CheckCircle2, Clock, HelpCircle, ShieldAlert, XCircle } from 'lucide-react';
import {
  IDENTITY_VERIFICATION_STATUS_META,
  normalizeIdentityStatus,
} from '@/lib/identity-verification-constants';

export function StudentVerificationBadge({
  status,
  short = false,
  className = '',
}: {
  status?: string | null;
  short?: boolean;
  className?: string;
}) {
  const key = normalizeIdentityStatus(status);
  const meta = IDENTITY_VERIFICATION_STATUS_META[key];

  const Icon =
    key === 'VERIFIED'
      ? CheckCircle2
      : key === 'REJECTED'
      ? XCircle
      : key === 'ADDITIONAL_INFO_REQUIRED'
      ? HelpCircle
      : key === 'IN_PROGRESS'
      ? Clock
      : key === 'REVIEW_REQUIRED'
      ? ShieldAlert
      : AlertCircle;

  return (
    <span className={`${meta.badgeClass} ${className}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{short ? meta.shortLabel : meta.label}</span>
    </span>
  );
}
