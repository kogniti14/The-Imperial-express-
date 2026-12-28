/**
 * Centralized Policy Acceptance Configuration — THE IMPERIAL EXPRESS
 *
 * Effective Date: 28 December 2026
 * Bump CURRENT_POLICY_VERSION whenever a material policy change requires renewed acceptance.
 * Historical acceptance records retain the exact version string accepted at registration time.
 */
export const CURRENT_POLICY_VERSION = '2026-12-28';

export const POLICY_VALIDATION_ERROR =
  'Please read and accept all the policies before submitting your registration.';

export const GUARDIAN_CONSENT_ERROR =
  'Parent or lawful guardian consent is mandatory for student registration.';

export const GUARDIAN_CONSENT_TEXT =
  "I confirm that I am the parent or lawful guardian of the student named in this application. I have read the Privacy Policy and authorise THE IMPERIAL EXPRESS to process the student's personal information for registration, eligibility verification, examination administration, attendance, evaluation, results and certificate-related purposes, subject to applicable law.";

export const OPTIONAL_PROMO_TEXT =
  "I give permission to THE IMPERIAL EXPRESS to use the student's photograph, testimonial or achievement for promotional and publicity purposes, subject to the permissions and conditions described in the Privacy Policy.";

export const GUARDIAN_RELATIONSHIPS = ['Father', 'Mother', 'Lawful Guardian'] as const;

export const POLICY_LINKS = [
  { label: 'Terms and Conditions', href: '/terms' },
  { label: 'Privacy Policy', href: '/privacy' },
  { label: 'Refund and Cancellation Policy', href: '/refund-policy' },
  { label: 'Data Protection Policy', href: '/data-protection' },
] as const;
