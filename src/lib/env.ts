import { z } from 'zod';

/**
 * Public client configuration. Only values prefixed with VITE_ reach the
 * browser; service keys stay server-side and are never read here.
 */
const envSchema = z.object({
  VITE_SUPABASE_URL: z.string().url().optional(),
  VITE_SUPABASE_ANON_KEY: z.string().min(20).optional(),
  VITE_QURAN_EDITION: z.string().default('tanzil-uthmani-1.1'),
  VITE_AUDIO_PROVIDER: z.enum(['quran-cdn', 'islamic-network']).default('quran-cdn'),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;
  cached = envSchema.parse(import.meta.env);
  return cached;
}

export function isSupabaseConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY);
}
