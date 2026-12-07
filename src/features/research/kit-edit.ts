import "server-only";
import type { Db } from "@/adapters/db/server";
import type { Json } from "@/adapters/db/types";
import type { Colors, Kit } from "@/core/kit";
import { same } from "@/core/same";

export type KitEdits = Partial<Record<"name" | "logo" | "category" | "valueProp" | "voice" | "audience" | "tagline" | "proof" | "offers", string>> & { colors?: Colors };

/** Saves what the marketer changed as theirs: source "user" + locked, so a fresh research run never overwrites it. */
export async function editKit(supabase: Db, brandId: string, edits: KitEdits) {
  const { data, error } = await supabase.from("brands").select("kit").eq("id", brandId).single();
  if (error) throw new Error(error.message);
  const kit = data.kit as Kit;
  // A field left empty that research didn't find either is unchanged.
  const changed = Object.entries(edits).filter(([k, v]) => v !== undefined && !same(kit[k as keyof Kit]?.value ?? "", v));
  if (!changed.length) return [];
  const next = { ...kit, ...Object.fromEntries(changed.map(([k, v]) => [k, { value: v, source: "user", locked: true, evidence: null }])) };
  const { error: saveError } = await supabase.from("brands").update({ kit: next as unknown as NonNullable<Json> }).eq("id", brandId);
  if (saveError) throw new Error(saveError.message);
  return changed.map(([k]) => k);
}
