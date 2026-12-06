import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/env";
import type { Database } from "./types";

/** Bypasses RLS. Only for server-owned tables such as store_cache. */
export const admin = () =>
  createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
