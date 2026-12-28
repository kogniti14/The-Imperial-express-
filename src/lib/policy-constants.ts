/**
 * Centralized Policy Acceptance Configuration — THE IMPERIAL EXPRESS
 *
 * Bump CURRENT_POLICY_VERSION whenever a material policy change requires renewed acceptance.
 * Historical acceptance records retain the exact version string accepted at registration time.
 */
export const CURRENT_POLICY_VERSION = '2027.1';

export const POLICY_VALIDATION_ERROR =
  'Please read and accept all the policies before submitting your registration.';

export const POLICY_LINKS = [
  { label: 'Terms and Conditions', href: '/terms' },
  { label: 'Privacy Policy', href: '/privacy' },
  { label: 'Refund and Cancellation Policy', href: '/refund-policy' },
  { label: 'Data Protection Policy', href: '/data-protection' },
] as const;
