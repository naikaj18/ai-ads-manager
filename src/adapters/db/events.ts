import "server-only";
import type { Json } from "./types";
import type { Db } from "./server";

/** Product analytics ("what would you measure"). Never blocks or fails the action it records. */
export async function track(supabase: Db, type: string, payload: Record<string, Json | undefined> = {}) {
  const { error } = await supabase.from("events").insert({ type, payload: payload as NonNullable<Json> });
  if (error) console.error("event not recorded", type, error.message);
}
