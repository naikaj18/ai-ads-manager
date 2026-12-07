import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { env } from "@/env";
import type { Database } from "./types";

export async function db() {
  // The Supabase client reads Date.now() for session expiry, so every DB call must run at request time.
  await connection();
  const store = await cookies();
  return createServerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        // Server Components can't set cookies; proxy.ts refreshes the session instead.
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {}
      },
    },
  });
}

export type Db = Awaited<ReturnType<typeof db>>;

/** A write's result, or the database's reason for refusing it as an error. */
export function saved<R extends { error: { message: string } | null }>(r: R) {
  if (r.error) throw new Error(`The database refused the change: ${r.error.message}`);
  return r;
}
