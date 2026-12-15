import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

// Client for frontend (if needed)
export const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Admin client for backend tasks only (bypasses RLS)
export const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

export function isSupabaseAdminConfigured(): boolean {
  return Boolean(supabaseUrl.trim() && supabaseServiceKey.trim());
}
