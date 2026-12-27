'use client';

import { createBrowserClient } from '@supabase/ssr';
import { getSupabasePublicKey, getSupabasePublicUrl, isSupabasePublicConfigured } from './config';

/**
 * Creates a Supabase browser client for Client Components.
 * Returns null gracefully if NEXT_PUBLIC_SUPABASE_URL / publishable key are not configured yet.
 * Uses ONLY the public publishable/anon key (never service_role!).
 */
export function createSupabaseBrowserClient() {
  if (!isSupabasePublicConfigured()) return null;
  return createBrowserClient(getSupabasePublicUrl(), getSupabasePublicKey());
}
