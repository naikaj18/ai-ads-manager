"use server";
import { refresh } from "next/cache";
import { z } from "zod";
import { track } from "@/adapters/db/events";
import { db } from "@/adapters/db/server";
import { refine, retry } from "./generate";

const id = z.string().uuid();
const Refinement = z.object({
  feedback: z.string().trim().max(500).optional(),
  copy: z
    .object({ headline: z.string().trim().min(2).max(60), description: z.string().trim().max(90), cta: z.string().trim().min(2).max(24) })
    .partial()
    .optional(),
  price: z
    .object({ now: z.string().trim().min(1).max(16), was: z.string().trim().max(16).nullable() })
    .nullable()
    .optional(),
  look: z.enum(["scene", "plain", "photo"]).optional(),
  format: z.enum(["interstitial", "story", "feed", "landscape"]).optional(),
});

export async function refineAd(adId: string, input: z.infer<typeof Refinement>) {
  const { feedback, copy, price, look, format } = Refinement.parse(input);
  await refine(await db(), id.parse(adId), { feedback: feedback || undefined, copy, price, look, format });
  refresh();
}

/** One approved version per ad: approving a version (e.g. "use the original") replaces the ad's earlier approval. */
export async function setApproved(variantId: string, approved: boolean) {
  const supabase = await db();
  const { data: v, error } = await supabase.from("variants").select("ad_id").eq("id", id.parse(variantId)).single();
  if (error) throw new Error("Version not found.");
  if (approved) await supabase.from("variants").update({ approved_at: null }).eq("ad_id", v.ad_id).neq("id", variantId);
  await supabase.from("variants").update({ approved_at: approved ? new Date().toISOString() : null }).eq("id", variantId);
  await track(supabase, approved ? "approved" : "unapproved", { variantId });
  refresh();
}

export async function retryAd(adId: string) {
  await retry(await db(), id.parse(adId));
  refresh();
}
