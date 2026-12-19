// Central place for environment access. Values come from .env.local (see
// .env.example). Nothing here is a secret: the Supabase anon key is public by
// design, and the service role key is never used by this app.

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export function getSupabaseConfig(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error("Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  }
  return { url, anonKey };
}

// Base URL of the Python processing backend (ClipForge FastAPI). Server-only.
export function getBackendUrl(): string {
  return (process.env.CLIPFORGE_API_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");
}
