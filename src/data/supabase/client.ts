import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getEnv } from '../../lib/env';

let client: SupabaseClient | null = null;

/**
 * Anon-key client. Reference content lives in the `quran` schema; user data in
 * `public` is protected by RLS. The service key never reaches the browser.
 */
export function getSupabaseClient(): SupabaseClient {
  if (client) return client;
  const env = getEnv();
  if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_ANON_KEY) {
    throw new Error('Supabase is not configured. Copy .env.example to .env.local and fill it in.');
  }
  client = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true },
    db: { schema: 'public' },
  });
  return client;
}

/** Read-only client bound to the Quran reference schema. */
export function getQuranClient(): ReturnType<SupabaseClient['schema']> {
  return getSupabaseClient().schema('quran');
}
