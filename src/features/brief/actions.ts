"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { track } from "@/adapters/db/events";
import { db } from "@/adapters/db/server";
import type { Json } from "@/adapters/db/types";
import type { Format, Look } from "@/features/composer/layers";
import { findHero } from "@/features/image/hero";
import { editKit } from "@/features/research/kit-edit";
import { createAds } from "@/features/studio/generate";
import { anglesFor, draftCampaign, sameType, writeBrief, type Brief } from ".";
import { PAGE, toCandidate } from "./candidate";

const id = z.string().uuid();
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);

async function draft(campaignId: string) {
  const supabase = await db();
  const { data, error } = await supabase
    .from("campaigns")
    .select("id, brand_id, brief, status, product_id, direction, brands!inner(id, kit)")
    .eq("id", id.parse(campaignId))
    .single();
  if (error) throw new Error("Campaign not found.");
  return { supabase, campaign: data };
}

const PRODUCT = "id, workspace_id, title, product_type, price, compare_at_price, currency, images, hero, url";

/**
 * Any product of the brand can lead. One without an ad photo yet gets it now, and one of another product type than
 * the current hero gets three angles written for it. Returns why a product can't be used.
 */
export async function chooseProduct(campaignId: string, productId: string): Promise<string | null> {
  const { supabase, campaign } = await draft(campaignId);
  const [{ data: p, error }, { data: current }] = await Promise.all([
    supabase.from("products").select(PRODUCT).eq("id", id.parse(productId)).eq("brand_id", campaign.brand_id).single(),
    campaign.product_id ? supabase.from("products").select("product_type").eq("id", campaign.product_id).single() : { data: null },
  ]);
  if (error) throw new Error("Product not found.");
  if (!p.hero && !(await findHero(supabase, p).catch(() => null))) return "This product has no photo that works in an ad. Pick another one.";
  const brief = campaign.brief as unknown as Brief;
  const rewritten = p.id !== campaign.product_id && !sameType(current?.product_type, p.product_type) ? await anglesFor(campaign.brands.kit, campaign.direction, p) : null;
  const next: Brief = {
    ...brief,
    candidates: brief.candidates.includes(p.id) ? brief.candidates : [...brief.candidates, p.id],
    ...(rewritten && { angles: rewritten.angles, note: rewritten.note }),
  };
  await supabase.from("campaigns").update({ product_id: p.id, brief: next as unknown as NonNullable<Json> }).eq("id", campaign.id);
  await track(supabase, "product_chosen", { campaignId, suggested: brief.candidates.includes(p.id), rewritten: !!rewritten });
  refresh();
  return null;
}

/** "Browse all products": the whole catalog, searched by title and filtered by type. */
export async function browseProducts(brandId: string, query: string, type: string | null) {
  const text = z.string().trim().max(80).parse(query);
  const supabase = await db();
  let q = supabase.from("products").select(PRODUCT).eq("brand_id", id.parse(brandId)).eq("available", true).order("title").limit(PAGE);
  if (text) q = q.ilike("title", `%${text.replace(/[\\%_]/g, "\\$&")}%`);
  if (type !== null) q = q.eq("product_type", z.string().max(120).parse(type));
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data.map(toCandidate);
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
export async function approveBrief(campaignId: string, look: Look, format: Format) {
  const { supabase, campaign } = await draft(campaignId);
  await createAds(supabase, campaign.id, z.enum(["scene", "plain", "photo"]).parse(look), z.enum(["interstitial", "story", "feed", "landscape"]).parse(format));
  await track(supabase, "brief_approved", { campaignId, look, format });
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
