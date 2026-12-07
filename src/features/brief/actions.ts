"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { track } from "@/adapters/db/events";
import { db } from "@/adapters/db/server";
import type { Json } from "@/adapters/db/types";
import { editKit } from "@/features/research/kit-edit";
import { createAds } from "@/features/studio/generate";
import { draftCampaign, writeBrief, type Brief } from ".";

const id = z.string().uuid();
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);

async function draft(campaignId: string) {
  const supabase = await db();
  const { data, error } = await supabase.from("campaigns").select("id, brand_id, brief, status, brands!inner(id, kit)").eq("id", id.parse(campaignId)).single();
  if (error) throw new Error("Campaign not found.");
  return { supabase, campaign: data };
}

export async function chooseProduct(campaignId: string, productId: string) {
  const { supabase, campaign } = await draft(campaignId);
  if (!(campaign.brief as unknown as Brief).candidates.includes(id.parse(productId))) throw new Error("Pick one of the suggested products.");
  await supabase.from("campaigns").update({ product_id: productId }).eq("id", campaign.id);
  refresh();
}

/** "Adjust direction": the marketer says what to change and the agent rewrites the brief. */
export async function adjustDirection(campaignId: string, direction: string) {
  const { supabase, campaign } = await draft(campaignId);
  const text = z.string().trim().min(3).max(600).parse(direction);
  const { brief, productId } = await writeBrief(supabase, campaign.brands, text);
  await supabase.from("campaigns").update({ brief: brief as unknown as NonNullable<Json>, product_id: productId, direction: text }).eq("id", campaign.id);
  await track(supabase, "brief_adjusted", { campaignId, direction: text.slice(0, 200) });
  refresh();
}

/** The approval checkpoint: only this starts image generation. */
export async function approveBrief(campaignId: string) {
  const { supabase, campaign } = await draft(campaignId);
  await createAds(supabase, campaign.id);
  await track(supabase, "brief_approved", { campaignId });
  redirect(`/studio/${campaign.id}`);
}

export async function newBrief(brandId: string) {
  const supabase = await db();
  const { data: brand, error } = await supabase.from("brands").select("id, kit").eq("id", id.parse(brandId)).single();
  if (error) throw new Error("Brand not found.");
  await draftCampaign(supabase, brand);
  redirect(`/discover/${brand.id}`);
}

const KitInput = z.object({
  name: z.string().trim().min(1).max(80),
  valueProp: z.string().trim().max(400),
  voice: z.string().trim().max(400),
  audience: z.string().trim().max(400),
  logo: z.union([z.url().max(500), z.literal("")]),
  colors: z.object({ primary: hex, background: hex, text: hex, secondary: hex.nullable(), accent: hex.nullable() }),
});
export type KitInput = z.infer<typeof KitInput>;

/** What the marketer corrects becomes theirs: locked, so research never overwrites it. */
export async function saveKit(brandId: string, input: KitInput) {
  const { logo, ...kit } = KitInput.parse(input);
  const supabase = await db();
  const edited = await editKit(supabase, id.parse(brandId), { ...kit, logo: logo || undefined });
  await track(supabase, "kit_edited", { brandId, edited });
  refresh();
}
