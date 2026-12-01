import { createClient } from "@supabase/supabase-js";

// Keep module loading safe in source/unit tests; deployed/browser builds must provide both values.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://missing-supabase.invalid";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "missing-anon-key";

// Client-side/browser client (anon key, respects Row Level Security).
export const supabase = createClient(supabaseUrl, supabaseAnonKey);
