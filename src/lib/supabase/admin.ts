import { createClient, SupabaseClient } from '@supabase/supabase-js';

let cachedAdminClient: SupabaseClient | null = null;

function getServerSupabaseKey(): { key: string; source: 'SUPABASE_SERVICE_ROLE_KEY' | 'SUPABASE_API_KEY' | null } {
  const sr = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (sr) return { key: sr, source: 'SUPABASE_SERVICE_ROLE_KEY' };
  const api = (process.env.SUPABASE_API_KEY || '').trim();
  if (api) return { key: api, source: 'SUPABASE_API_KEY' };
  return { key: '', source: null };
}

export function getSupabaseConfigStatus() {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const { key: serverKey, source: serverKeySource } = getServerSupabaseKey();
  const hasServiceRoleKey = Boolean(serverKey);
  const hasPublishableKey = Boolean(
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)?.trim()
  );
  const dbUrl = (process.env.DATABASE_URL || '').trim();
  const dbEngine = dbUrl.startsWith('postgres')
    ? 'postgresql'
    : dbUrl.startsWith('mysql')
      ? 'mysql'
      : 'sqlite';

  return {
    configured: Boolean(url && (hasServiceRoleKey || hasPublishableKey)),
    url: url || null,
    hasServiceRoleKey,
    serverKeySource,
    hasAnonKey: hasPublishableKey,
    dbEngine,
  };
}

/**
 * Returns a server-only Supabase admin client using SUPABASE_SERVICE_ROLE_KEY or SUPABASE_API_KEY.
 * Returns null gracefully when Supabase environment variables are not configured.
 * Never import this helper into client components.
 */
export function getSupabaseAdmin(): SupabaseClient | null {
  if (typeof window !== 'undefined') {
    throw new Error('getSupabaseAdmin() must only be called on the server.');
  }
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const { key } = getServerSupabaseKey();
  if (!url || !key) return null;

  if (!cachedAdminClient) {
    cachedAdminClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cachedAdminClient;
}
