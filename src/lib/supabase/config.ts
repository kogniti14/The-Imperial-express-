/**
 * Browser-safe Supabase public configuration helpers.
 * Prefers modern `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` with fallback to legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
 * NEVER read `SUPABASE_SERVICE_ROLE_KEY` here.
 */
export function getSupabasePublicUrl(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
}

export function getSupabasePublicKey(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  ).trim();
}

export function isSupabasePublicConfigured(): boolean {
  return Boolean(getSupabasePublicUrl() && getSupabasePublicKey());
}

/** Validates an internal redirect target to block open-redirect attacks. */
export function safeInternalPath(raw?: string | null, fallback = '/'): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }
  return trimmed;
}
