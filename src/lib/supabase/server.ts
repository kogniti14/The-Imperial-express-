import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { getSupabasePublicKey, getSupabasePublicUrl, isSupabasePublicConfigured } from './config';

/**
 * Creates a Supabase server client for Next.js 15 Server Components, Server Actions, and Route Handlers.
 * Uses async `await cookies()` with the standardized `getAll` / `setAll` interface required by @supabase/ssr.
 * Returns null gracefully when Supabase public env vars are not yet configured.
 */
export async function createSupabaseServerClient() {
  if (!isSupabasePublicConfigured()) return null;

  const cookieStore = await cookies();

  return createServerClient(getSupabasePublicUrl(), getSupabasePublicKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Safe no-op when called from a read-only Server Component;
          // src/middleware.ts handles refreshing session cookies.
        }
      },
    },
  });
}

/**
 * Server-verified current Supabase user (ALWAYS validates JWT via auth.getUser(), never trusts getSession()).
 */
export async function getVerifiedSupabaseUser() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) return null;
  return data.user;
}
