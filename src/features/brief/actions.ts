"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { track } from "@/adapters/db/events";
import { db, saved, type Db } from "@/adapters/db/server";
import { guard } from "@/adapters/guard";
import type { Json } from "@/adapters/db/types";
import type { ProductImage } from "@/core/catalog";
import { upcomingMoment } from "@/core/season";
import { keys } from "@/features/composer/layers";
import { PRESETS } from "@/features/composer/style";
import { findHero } from "@/features/image/hero";
import { editKit } from "@/features/research/kit-edit";
import { createAds } from "@/features/studio/generate";
import { anglesFor, draftCampaign, messageFor, rewriteLine, sameType, withSeason, writeBrief, type Brief, type Line } from ".";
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
 * the current hero gets a message written for it.
 */
export async function chooseProduct(campaignId: string, productId: string) {
  return guard(async () => {
    const { supabase, campaign } = await draft(campaignId);
    const [{ data: p, error }, { data: current }] = await Promise.all([
      supabase.from("products").select(PRODUCT).eq("id", id.parse(productId)).eq("brand_id", campaign.brand_id).single(),
      campaign.product_id ? supabase.from("products").select("product_type").eq("id", campaign.product_id).single() : { data: null },
    ]);
    if (error) throw new Error("Product not found.");
    if (!p.hero && !(await findHero(supabase, p))) throw new Error("This product has no photo that works in an ad. Pick another one.");
    const brief = campaign.brief as unknown as Brief;
    const rewritten = p.id !== campaign.product_id && !sameType(current?.product_type, p.product_type) ? await anglesFor(campaign.brands.kit, withSeason(campaign.direction, brief.moment), p) : null;
    const next: Brief = {
      ...brief,
      candidates: brief.candidates.includes(p.id) ? brief.candidates : [...brief.candidates, p.id],
      ...(rewritten && { angles: rewritten.angles, note: rewritten.note, others: rewritten.others }),
    };
    saved(await supabase.from("campaigns").update({ product_id: p.id, brief: next as unknown as NonNullable<Json> }).eq("id", campaign.id));
    await track(supabase, "product_chosen", { campaignId, suggested: brief.candidates.includes(p.id), rewritten: !!rewritten });
    refresh();
  });
}

/** "Use this photo": one of the product's own store photos, picked by the marketer, becomes its ad photo. */
export async function choosePhoto(campaignId: string, src: string) {
  return guard(async () => {
    const { supabase, campaign } = await draft(campaignId);
    if (!campaign.product_id) throw new Error("Choose a product first.");
    const { data: p, error } = await supabase.from("products").select(PRODUCT).eq("id", campaign.product_id).single();
    if (error) throw new Error("Product not found.");
    if (!(p.images as ProductImage[]).some((i) => i.src === src)) throw new Error("That isn't one of this product's photos.");
    if (!(await findHero(supabase, p, src))) throw new Error("This photo couldn't be loaded. Pick another one.");
    await track(supabase, "photo_chosen", { campaignId });
    refresh();
  });
}

/** "Browse all products": the whole catalog, searched by title and filtered by type. */
export async function browseProducts(brandId: string, query: string, type: string | null) {
  return guard(async () => {
    const text = z.string().trim().max(80).parse(query);
    const supabase = await db();
    let q = supabase.from("products").select(PRODUCT).eq("brand_id", id.parse(brandId)).eq("available", true).order("title").limit(PAGE);
    if (text) q = q.ilike("title", `%${text.replace(/[\\%_]/g, "\\$&")}%`);
    if (type !== null) q = q.eq("product_type", z.string().max(120).parse(type));
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return data.map(toCandidate);
  });
}

/** "Adjust direction": the marketer says what to change and the agent rewrites the brief. */
export async function adjustDirection(campaignId: string, direction: string) {
  return guard(async () => {
    const { supabase, campaign } = await draft(campaignId);
    const text = z.string().trim().min(3).max(600).parse(direction);
    const { moment } = campaign.brief as unknown as Brief;
    const { brief, productId } = await writeBrief(supabase, campaign.brands, withSeason(text, moment));
    saved(await supabase.from("campaigns").update({ brief: { ...brief, moment } as unknown as NonNullable<Json>, product_id: productId, direction: text }).eq("id", campaign.id));
    await track(supabase, "brief_adjusted", { campaignId, direction: text.slice(0, 200) });
    refresh();
  });
}

const AngleEdit = z.object({
  headline: z.string().trim().min(2).max(60),
  description: z.string().trim().max(90),
  cta: z.string().trim().min(2).max(24),
});

const heroOf = async (supabase: Db, productId: string | null) =>
  productId ? (await supabase.from("products").select("title, product_type").eq("id", productId).single()).data : null;

/**
 * "Advertise something else": one of the agent's other reasons to buy, or the marketer's own, becomes the message.
 * The one it replaces joins the others, so the marketer can go back.
 */
export async function chooseAngle(campaignId: string, reason: string) {
  return guard(async () => {
    const { supabase, campaign } = await draft(campaignId);
    const brief = campaign.brief as unknown as Brief;
    const want = z.string().trim().min(2).max(80).parse(reason);
    const { angle, note } = await messageFor(campaign.brands.kit, withSeason(campaign.direction, brief.moment), await heroOf(supabase, campaign.product_id), want);
    const was = brief.angles[0];
    const others = [{ name: was.name, tagline: was.tagline }, ...(brief.others ?? []).filter((o) => o.name !== want)].slice(0, 4);
    saved(await supabase.from("campaigns").update({ brief: { ...brief, angles: [angle], note, others } as unknown as NonNullable<Json> }).eq("id", campaign.id));
    await track(supabase, "angle_chosen", { campaignId, suggested: !!brief.others?.some((o) => o.name === want) });
    refresh();
  });
}

const Words = z.object({ headline: z.string().max(60), description: z.string().max(90), cta: z.string().max(24) });

/** "Rewrite" while editing the message: the agent writes a new headline or description. Nothing is saved until the marketer saves. */
export async function rewriteWords(campaignId: string, line: Line, words: z.infer<typeof Words>) {
  return guard(async () => {
    const { supabase, campaign } = await draft(campaignId);
    const brief = campaign.brief as unknown as Brief;
    const p = await heroOf(supabase, campaign.product_id);
    const text = await rewriteLine(campaign.brands.kit, withSeason(campaign.direction, brief.moment), brief.angles[0], p, z.enum(["headline", "description"]).parse(line), Words.parse(words));
    await track(supabase, "line_rewritten", { campaignId, line });
    return text;
  });
}

/** The marketer rewrites one angle before any ad is made. Words they changed are theirs: revisions keep them as typed. */
export async function editAngle(campaignId: string, index: number, edit: z.infer<typeof AngleEdit>) {
  return guard(async () => {
    const { supabase, campaign } = await draft(campaignId);
    const brief = campaign.brief as unknown as Brief;
    const i = z.number().int().min(0).max(brief.angles.length - 1).parse(index);
    const next = AngleEdit.parse(edit);
    const a = brief.angles[i];
    const locked = { headline: false, description: false, cta: false, ...a.locked };
    for (const k of ["headline", "description", "cta"] as const) locked[k] ||= next[k] !== a[k];
    const angles = brief.angles.map((x, j) => (j === i ? { ...a, ...next, locked } : x));
    saved(await supabase.from("campaigns").update({ brief: { ...brief, angles } as unknown as NonNullable<Json> }).eq("id", campaign.id));
    await track(supabase, "angle_edited", { campaignId, index: i });
    refresh();
  });
}

/**
 * The seasonal option: the brief is rewritten for the moment ahead (Christmas in December) with festive angles, punchlines
 * and scenes, and the marketer's offer, if any, goes in a badge on each ad. A new offer alone rewrites nothing; off brings
 * everyday angles back.
 */
export async function setSeason(campaignId: string, on: boolean, offer: string) {
  return guard(async () => {
    const { supabase, campaign } = await draft(campaignId);
    const brief = campaign.brief as unknown as Brief;
    const deal = z.string().trim().max(32).parse(offer) || null;
    let next: Brief = { ...brief, moment: on && brief.moment ? { ...brief.moment, offer: deal } : undefined };
    if (on !== !!brief.moment) {
      const ahead = on ? upcomingMoment(new Date()) : null;
      if (on && !ahead) throw new Error("No seasonal moment is coming up.");
      const moment = ahead ? { name: ahead.name, date: ahead.date, offer: deal } : undefined;
      const { data: p } = campaign.product_id ? await supabase.from("products").select(PRODUCT).eq("id", campaign.product_id).single() : { data: null };
      const { angles, note, others } = await anglesFor(campaign.brands.kit, withSeason(campaign.direction, moment), p);
      next = { ...next, moment, angles, note, others };
    }
    const { error } = await supabase.from("campaigns").update({ brief: next as unknown as NonNullable<Json> }).eq("id", campaign.id);
    if (error) throw new Error(error.message);
    await track(supabase, "season_set", { campaignId, moment: next.moment?.name ?? null, offer: !!deal });
    refresh();
  });
}

/** The approval checkpoint: only this starts image generation. */
export async function approveBrief(campaignId: string) {
  return guard(async () => {
    const { supabase, campaign } = await draft(campaignId);
    await createAds(supabase, campaign.id);
    await track(supabase, "brief_approved", { campaignId });
    redirect(`/studio/${campaign.id}`);
  });
}

export async function newBrief(brandId: string) {
  return guard(async () => {
    const supabase = await db();
    const { data: brand, error } = await supabase.from("brands").select("id, kit").eq("id", id.parse(brandId)).single();
    if (error) throw new Error("Brand not found.");
    await draftCampaign(supabase, brand);
    redirect(`/discover/${brand.id}`);
  });
}

const KitInput = z.object({
  name: z.string().trim().min(1).max(80),
  valueProp: z.string().trim().max(400),
  voice: z.string().trim().max(400),
  audience: z.string().trim().max(400),
  tagline: z.string().trim().max(120),
  proof: z.string().trim().max(400),
  offers: z.string().trim().max(300),
  logo: z.union([z.url().max(500), z.literal("")]),
  colors: z.object({ primary: hex, background: hex, text: hex, secondary: hex.nullable(), accent: hex.nullable() }),
});
export type KitInput = z.infer<typeof KitInput>;

/** What the marketer corrects becomes theirs: locked, so research never overwrites it. */
export async function saveKit(brandId: string, input: KitInput) {
  return guard(async () => {
    const { logo, ...kit } = KitInput.parse(input);
    const supabase = await db();
    const edited = await editKit(supabase, id.parse(brandId), { ...kit, logo: logo || undefined });
    await track(supabase, "kit_edited", { brandId, edited });
    refresh();
  });
}

/** The marketer's look for the campaign's ads, in place of the planner's. */
export async function setLook(campaignId: string, preset: string) {
  return guard(async () => {
    const { supabase, campaign } = await draft(campaignId);
    if (campaign.status !== "brief") throw new Error("These ads are made already: change their look in the studio.");
    const brief = campaign.brief as unknown as Brief;
    const next: Brief = { ...brief, pickedLook: z.enum(keys(PRESETS)).parse(preset) };
    saved(await supabase.from("campaigns").update({ brief: next as unknown as NonNullable<Json> }).eq("id", campaign.id));
    await track(supabase, "look_set", { campaignId, preset, recommended: preset === brief.look?.preset });
    refresh();
  });
}
