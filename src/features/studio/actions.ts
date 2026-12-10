"use server";
import { refresh } from "next/cache";
import { z } from "zod";
import { track } from "@/adapters/db/events";
import { db, saved, type Db } from "@/adapters/db/server";
import { guard } from "@/adapters/guard";
import { signedUrls } from "@/adapters/storage";
import { BACKDROPS, HIDDEN, keys, MAX_BLUR, TONES, type Layers } from "@/features/composer/layers";
import { drawnOf, palettesOf, refine, restyle, retry, setPhoto } from "./generate";

const id = z.string().uuid();
const spot = z.object({ x: z.number().min(-2000).max(2000), y: z.number().min(-2000).max(2000), scale: z.number().min(0.4).max(2.5) }).optional();
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
const font = z.string().regex(/^[A-Za-z0-9 ]{2,40}$/);
const textStyle = z
  .object({ size: z.number().min(12).max(400), weight: z.literal([400, 500, 600, 700, 800, 900]), align: z.enum(["start", "center", "end"]), leading: z.number().min(0.7).max(2.5), tracking: z.number().min(-0.2).max(0.5), ink: hex })
  .partial();
const treatment = textStyle.omit({ size: true, align: true });
const Style = z
  .object({
    backdrop: z.enum(keys(BACKDROPS)),
    tones: z.enum(keys(TONES)),
    canvas: hex,
    grain: z.number().min(0).max(1),
    fonts: z.object({ heading: font, body: font }),
    colors: z.object({ ink: hex, cta: hex, ctaText: hex }).partial(),
    type: z.object({ headline: treatment, description: treatment }).partial(),
  })
  .partial();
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
  look: z.enum(["scene", "plain"]).optional(),
  backdrop: z.enum(keys(BACKDROPS)).optional(),
  tones: z.enum(keys(TONES)).optional(),
  card: z.enum(["cutout", "print", "tilted", "fan"]).optional(),
  format: z.enum(["interstitial", "story", "feed", "landscape"]).optional(),
  place: z
    .object({
      logo: spot,
      copy: spot,
      description: spot,
      cta: spot,
      product: z.object({ left: z.number().int(), top: z.number().int(), width: z.number().int().min(20).max(2000), height: z.number().int().min(20).max(2000) }).optional(),
    })
    .nullable()
    .optional(),
  colors: z.object({ ink: hex, logoInk: hex, cta: hex, ctaText: hex, heading: font, body: font }).partial().optional(),
  type: z.object({ headline: textStyle, description: textStyle }).partial().optional(),
  hide: z.array(z.enum(keys(HIDDEN))).optional(),
  /** A solid background color; null: the ad's own background again. */
  canvas: hex.nullable().optional(),
  blur: z.number().int().min(0).max(MAX_BLUR).optional(),
  grain: z.number().min(0).max(1).optional(),
  /** Empty removes the badge. */
  offer: z.string().trim().max(32).optional(),
});

export async function refineAd(adId: string, input: z.infer<typeof Refinement>) {
  return guard(async () => {
    const { feedback, ...rest } = Refinement.parse(input);
    await refine(await db(), id.parse(adId), { feedback: feedback || undefined, ...rest });
    refresh();
  });
}

/** One of the product's store photos in the given ads of a campaign, each as a new version. */
export async function applyPhoto(adIds: string[], src: string) {
  return guard(async () => {
    await setPhoto(await db(), z.array(id).min(1).max(3).parse(adIds), z.string().url().max(2000).parse(src));
    refresh();
  });
}

/** One approved version per ad: approving a version (e.g. "use the original") replaces the ad's earlier approval. */
export async function setApproved(variantId: string, approved: boolean) {
  return guard(async () => {
    const supabase = await db();
    const { data: v, error } = await supabase.from("variants").select("ad_id").eq("id", id.parse(variantId)).single();
    if (error) throw new Error("Version not found.");
    if (approved) saved(await supabase.from("variants").update({ approved_at: null }).eq("ad_id", v.ad_id).neq("id", variantId));
    saved(await supabase.from("variants").update({ approved_at: approved ? new Date().toISOString() : null }).eq("id", variantId));
    await track(supabase, approved ? "approved" : "unapproved", { variantId });
    refresh();
  });
}

/** What the layout editor draws: a finished version's layers, its colors as drawn, and its layer images. */
export async function layoutOf(variantId: string) {
  return guard(async () => {
    const supabase = await db();
    const { data: v } = await supabase.from("variants").select("layers, background_path").eq("id", id.parse(variantId)).eq("status", "ready").maybeSingle();
    if (!v?.background_path) throw new Error("This version isn't ready.");
    const l = v.layers as unknown as Layers;
    // The product layer: the cut-out, or the store's photos as prints.
    const product = l.product && (l.background.prints ?? l.product.path);
    const [urls, drawn] = await Promise.all([
      signedUrls(supabase, [v.background_path, ...(product ? [product] : []), ...(l.logo.path ? [l.logo.path] : [])]),
      drawnOf(supabase, l, v.background_path),
    ]);
    return { layers: { ...l, drawn }, background: urls.get(v.background_path)!, product: product ? (urls.get(product) ?? null) : null, logo: l.logo.path ? (urls.get(l.logo.path) ?? null) : null };
  });
}

export async function backdropPalettes(adId: string) {
  return guard(async () => palettesOf(await db(), id.parse(adId)));
}

export async function retryAd(adId: string) {
  return guard(async () => {
    await retry(await db(), id.parse(adId));
    refresh();
  });
}

/** A style, one ad's or a preset, on other ads of a campaign: each gets a new version, its layout and words kept. */
export async function restyleAds(adIds: string[], style: z.infer<typeof Style>) {
  return guard(async () => {
    const supabase = await db();
    const s = Style.parse(style);
    await Promise.all(z.array(id).min(1).max(3).parse(adIds).map((adId) => restyle(supabase, adId, s)));
    refresh();
  });
}

const Saved = z.array(z.object({ name: z.string().trim().min(1).max(40), style: Style }));
export type SavedPreset = z.infer<typeof Saved>[number];
const brandOf = async (supabase: Db, campaignId: string) =>
  saved(await supabase.from("campaigns").select("brand_id").eq("id", id.parse(campaignId)).single()).data!.brand_id;

/** The styles the marketer saved for this campaign's brand, newest first. */
export async function brandPresets(campaignId: string) {
  return guard(async () => {
    const supabase = await db();
    const { presets } = saved(await supabase.from("brands").select("presets").eq("id", await brandOf(supabase, campaignId)).single()).data!;
    return Saved.catch([]).parse(presets);
  });
}

/** Keeps a style for the brand, in place of one saved under the same name: removes it when style is null. */
export async function savePreset(campaignId: string, name: string, style: z.infer<typeof Style> | null) {
  return guard(async () => {
    const supabase = await db();
    const brandId = await brandOf(supabase, campaignId);
    const { presets } = saved(await supabase.from("brands").select("presets").eq("id", brandId).single()).data!;
    const kept = Saved.catch([]).parse(presets).filter((p) => p.name !== name.trim());
    const next = style ? Saved.parse([{ name, style }, ...kept]).slice(0, 12) : kept;
    saved(await supabase.from("brands").update({ presets: next }).eq("id", brandId));
    return next;
  });
}
