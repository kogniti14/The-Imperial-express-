import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { getSupabasePublicKey, getSupabasePublicUrl, isSupabasePublicConfigured } from './config';

export interface SupabaseMiddlewareResult {
  response: NextResponse;
  user: User | null;
  /** Role sourced strictly from server-controlled `app_metadata.role` (NEVER `user_metadata`!). */
  appMetadataRole: string | null;
  supabaseCookies: Array<{ name: string; value: string; options?: Record<string, any> }>;
}

/**
 * Refreshes Supabase Auth session cookies in Next.js middleware using `getAll`/`setAll`
 * and re-validates the session against Supabase Auth via `supabase.auth.getUser()`.
 *
 * When Supabase env vars are not configured yet, safely returns `NextResponse.next()` with no overhead.
 */
export async function updateSupabaseSession(request: NextRequest): Promise<SupabaseMiddlewareResult> {
  let response = NextResponse.next({ request });
  const collectedCookies: Array<{ name: string; value: string; options?: Record<string, any> }> = [];

  if (!isSupabasePublicConfigured()) {
    return { response, user: null, appMetadataRole: null, supabaseCookies: collectedCookies };
  }

  const supabase = createServerClient(getSupabasePublicUrl(), getSupabasePublicKey(), {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
          collectedCookies.push({ name, value, options });
        });
      },
    },
  });

  // Never trust getSession() on the server; always verify via getUser().
  let user: User | null = null;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (!error && data?.user) {
      user = data.user;
    }
  } catch {
    user = null;
  }

  // SECURITY: Read authorization role strictly from `app_metadata` (never user-editable `user_metadata`!).
  const rawRole = user?.app_metadata?.role;
  const appMetadataRole = typeof rawRole === 'string' ? rawRole.toUpperCase() : null;

  return { response, user, appMetadataRole, supabaseCookies: collectedCookies };
}

/** Copies any refreshed Supabase Auth cookies onto a redirect or JSON response. */
export function applySupabaseCookies(
  target: NextResponse,
  cookiesToCopy: Array<{ name: string; value: string; options?: Record<string, any> }>
): NextResponse {
  cookiesToCopy.forEach(({ name, value, options }) => {
    target.cookies.set(name, value, options);
  });
  return target;
}
