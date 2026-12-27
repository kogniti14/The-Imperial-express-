/**
 * THE IMPERIAL EXPRESS — Supabase Connection Module (Hostinger Connector)
 *
 * Reads credentials strictly from environment variables injected by Hostinger:
 *   - SUPABASE_URL
 *   - SUPABASE_API_KEY (or SUPABASE_SERVICE_ROLE_KEY)
 *
 * NEVER hardcode keys in source code or commit secrets to GitHub.
 */
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
const supabaseKey = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_API_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  ''
).trim();

const supabase =
  supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

/**
 * Helper to verify connectivity safely against any table name (defaults to checking Auth/Storage).
 */
async function checkSupabaseConnection(tableName) {
  if (!supabase) {
    return { ok: false, error: 'SUPABASE_URL or SUPABASE_API_KEY is not configured.' };
  }
  if (tableName) {
    const { error } = await supabase.from(tableName).select('*', { head: true, count: 'exact' });
    if (error) return { ok: false, error: error.message };
    return { ok: true, table: tableName };
  }
  const { error } = await supabase.storage.listBuckets();
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

module.exports = { supabase, checkSupabaseConnection };
