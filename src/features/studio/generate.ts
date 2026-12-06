import "server-only";
import { after } from "next/server";
import sharp from "sharp";
import { track } from "@/adapters/db/events";
import type { Db } from "@/adapters/db/server";
import type { Json } from "@/adapters/db/types";
import { MODELS } from "@/adapters/llm";
import { safeFetch } from "@/adapters/safe-fetch";
import { get, put } from "@/adapters/storage";
import type { ProductImage } from "@/core/catalog";
import type { Kit } from "@/core/kit";
import { planLayout, type Layout, type Logo } from "@/features/composer/layout";
import { render } from "@/features/composer/render";
import { revise, type Concept } from "@/features/creative/concepts";
import { critique } from "@/features/image/critic";
import { leftoverGrey, pasteBack, prepare, studio, type Prepared } from "@/features/image/photo";
import { paint, scenePrompt } from "@/features/image/scene";

const MAX_GREY = 0.05;
const asJson = (layout: Layout) => layout as unknown as NonNullable<Json>;

/** Brand logo as a PNG in storage. Null when missing or unreadable: the ad then shows the brand name instead. */
async function ensureLogo(supabase: Db, workspaceId: string, brandId: string, url: string | null | undefined): Promise<Logo | null> {
  if (!url) return null;
  try {
    const res = await safeFetch(url, {}, 10_000);
    if (!res.ok) return null;
    const png = await sharp(Buffer.from(await res.arrayBuffer()), { density: 300 })
      .resize({ height: 156, withoutEnlargement: true })
      .png()
      .toBuffer();
    const { data } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let sum = 0;
    let opaque = 0;
    for (let i = 0; i < data.length; i += 4)
      if (data[i + 3] > 200) {
        sum += (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
        opaque++;
      }
    const path = `${workspaceId}/brands/${brandId}/logo.png`;
    await put(supabase, path, png);
    return { path, light: opaque > 0 && sum / opaque > 0.85 };
  } catch (e) {
    console.error("logo unavailable", url, e);
    return null;
  }
}

async function feedbackFor(supabase: Db, adId: string) {
  const { data } = await supabase.from("feedback").select("text, variants!inner(ad_id)").eq("variants.ad_id", adId).order("created_at");
  return (data ?? []).map((f) => f.text);
}

/** Flash first (Pro if Flash errors); one retry when it leaves grey areas; then the original product pixels go back on top. */
async function paintScene(p: Prepared, scene: string, feedback: string[]) {
  const prompt = scenePrompt(p.kind, scene, feedback);
  let raw = await paint(p.canvas, prompt).catch(() => paint(p.canvas, prompt, MODELS.imageBackup));
  if ((await leftoverGrey(raw, p.keep)) > MAX_GREY) raw = await paint(p.canvas, scenePrompt(p.kind, scene, feedback, true));
  if ((await leftoverGrey(raw, p.keep)) > MAX_GREY) throw new Error("scene left grey areas twice");
  return pasteBack(raw, p.keep);
}

/** Campaign leaves "generating" once nothing is queued or painting. */
async function settle(supabase: Db, campaignId: string) {
  const { count } = await supabase
    .from("variants")
    .select("id, ads!inner(campaign_id)", { count: "exact", head: true })
    .eq("ads.campaign_id", campaignId)
    .in("status", ["queued", "generating"]);
  if (count === 0) await supabase.from("campaigns").update({ phase: "reviewing" }).eq("id", campaignId).eq("phase", "generating");
}

async function paintVariant(supabase: Db, id: string) {
  const started = Date.now();
  const { data: v, error } = await supabase
    .from("variants")
    .update({ status: "generating" })
    .eq("id", id)
    .select("id, workspace_id, ad_id, layout, ads!inner(campaign_id, products(images))")
    .single();
  if (error) return console.error("variant vanished", id, error.message);
  const layout = v.layout as unknown as Layout;
  try {
    const prepared = await prepare((v.ads.products?.images ?? []) as ProductImage[]);
    const painted = await paintScene(prepared, layout.scene, await feedbackFor(supabase, v.ad_id)).catch((e) => {
      console.error("scene failed, using studio style", id, e);
      return null;
    });
    const scene = painted ?? (await studio(prepared.keep, layout.colors.background));
    const logo = layout.logoPath ? await get(supabase, layout.logoPath).catch(() => null) : null;
    const png = await render(layout, scene, logo);
    const base = `${v.workspace_id}/${id}`;
    await Promise.all([put(supabase, `${base}/scene.png`, scene), put(supabase, `${base}/ad.png`, png)]);
    const style = painted ? "scene" : "studio";
    await supabase
      .from("variants")
      .update({ status: "ready", style, scene_path: `${base}/scene.png`, png_path: `${base}/ad.png`, error: null })
      .eq("id", id);
    await track(supabase, "variant_ready", { variantId: id, ms: Date.now() - started, style, photo: prepared.kind });
    const review = await critique(png, prepared.photo).catch((e) => console.error("critic failed", id, e));
    if (review) await supabase.from("variants").update({ critic: review }).eq("id", id);
  } catch (e) {
    console.error("variant failed", id, e);
    await supabase.from("variants").update({ status: "failed", error: "Couldn't make this version. Try regenerating." }).eq("id", id);
    await track(supabase, "variant_failed", { variantId: id, message: String(e).slice(0, 200) });
  } finally {
    await settle(supabase, v.ads.campaign_id);
  }
}

/** Paint after the response is sent: closing the tab doesn't stop it, and the canvas follows the rows via Realtime. */
const paintLater = (supabase: Db, ids: string[]) => after(() => Promise.allSettled(ids.map((id) => paintVariant(supabase, id))));

/** First version of each ad that has none yet. Returns ad → variant ids. */
export async function generate(supabase: Db, campaignId: string, adIds: string[]) {
  const { data: campaign, error } = await supabase
    .from("campaigns")
    .select("id, workspace_id, brand_id, brands!inner(kit)")
    .eq("id", campaignId)
    .single();
  if (error) throw new Error(error.message);
  const { data: ads } = await supabase
    .from("ads")
    .select("id, concept, products(price, compare_at_price, currency), variants(id)")
    .eq("campaign_id", campaignId)
    .in("id", adIds);
  const fresh = (ads ?? []).filter((a) => a.variants.length === 0);
  if (!fresh.length) return [];
  const kit = campaign.brands.kit as Partial<Kit>;
  const logo = await ensureLogo(supabase, campaign.workspace_id, campaign.brand_id, kit.logo?.value);
  const { data: variants, error: insertError } = await supabase
    .from("variants")
    .insert(
      fresh.map((ad) => {
        const p = ad.products;
        const price = p ? { price: p.price, compareAtPrice: p.compare_at_price, currency: p.currency } : null;
        return { ad_id: ad.id, layout: asJson(planLayout(kit, ad.concept as Concept, price, logo)), change_summary: "First version" };
      }),
    )
    .select("id, ad_id");
  if (insertError) throw new Error(insertError.message);
  await supabase.from("campaigns").update({ phase: "generating" }).eq("id", campaignId);
  paintLater(supabase, variants.map((v) => v.id));
  await track(supabase, "generation_started", { campaignId, ads: variants.length });
  return variants.map((v) => ({ adId: v.ad_id, variantId: v.id }));
}

async function newest(supabase: Db, adId: string) {
  const { data, error } = await supabase
    .from("variants")
    .select("id, ad_id, workspace_id, layout, style, scene_path, status, ads!inner(campaign_id)")
    .eq("ad_id", adId)
    .order("created_at", { ascending: false })
    .limit(1)
    .single();
  if (error) throw new Error("This ad has no version yet.");
  return { ...data, layout: data.layout as unknown as Layout };
}

/** A copy-only version: re-rendered on the parent's scene, no image call. */
async function rerender(supabase: Db, parent: Awaited<ReturnType<typeof newest>>, layout: Layout, summary: string) {
  if (!parent.scene_path) throw new Error("Wait for this version to finish before editing it.");
  const [scene, logo] = await Promise.all([
    get(supabase, parent.scene_path),
    layout.logoPath ? get(supabase, layout.logoPath).catch(() => null) : null,
  ]);
  const png = await render(layout, scene, logo);
  const { data: v, error } = await supabase
    .from("variants")
    .insert({ ad_id: parent.ad_id, parent_id: parent.id, layout: asJson(layout), style: parent.style, status: "generating", change_summary: summary })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const pngPath = `${parent.workspace_id}/${v.id}/ad.png`;
  await put(supabase, pngPath, png);
  await supabase.from("variants").update({ status: "ready", scene_path: parent.scene_path, png_path: pngPath }).eq("id", v.id);
  return v.id;
}

/** Copy edit = new version on the same scene, and the edited text is locked. */
export async function editCopy(supabase: Db, adId: string, copy: { headline?: string; cta?: string }) {
  const parent = await newest(supabase, adId);
  const layout: Layout = {
    ...parent.layout,
    ...copy,
    locked: { headline: parent.layout.locked.headline || !!copy.headline, cta: parent.layout.locked.cta || !!copy.cta },
  };
  const summary = [copy.headline && "headline", copy.cta && "button"].filter(Boolean).join(" and ");
  const id = await rerender(supabase, parent, layout, `Edited ${summary}`);
  await track(supabase, "copy_edited", { adId, fields: Object.keys(copy) });
  return id;
}

/** Feedback is saved, then rewrites the copy and scene (keeping locked copy). A new scene is painted; copy-only feedback keeps the scene. */
export async function regenerate(supabase: Db, adId: string, text: string, voice: string | null) {
  const parent = await newest(supabase, adId);
  await supabase.from("feedback").insert({ variant_id: parent.id, text });
  const r = await revise(parent.layout, await feedbackFor(supabase, adId), voice);
  const layout: Layout = { ...parent.layout, headline: r.headline, cta: r.cta, scene: r.scene };
  await track(supabase, "regenerated", { adId, feedback: text.slice(0, 200) });
  if (!r.repaint && parent.scene_path && parent.style !== "studio") {
    return { variantId: await rerender(supabase, parent, layout, r.changeSummary), changeSummary: r.changeSummary };
  }
  const { data: v, error } = await supabase
    .from("variants")
    .insert({ ad_id: adId, parent_id: parent.id, layout: asJson(layout), change_summary: r.changeSummary })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  await supabase.from("campaigns").update({ phase: "generating" }).eq("id", parent.ads.campaign_id);
  paintLater(supabase, [v.id]);
  return { variantId: v.id, changeSummary: r.changeSummary };
}

/** A failed version tries again as-is: same copy and scene, new row. */
export async function retry(supabase: Db, adId: string) {
  const parent = await newest(supabase, adId);
  if (parent.status !== "failed") throw new Error("Only a failed version can be retried.");
  const { data: v, error } = await supabase
    .from("variants")
    .insert({ ad_id: adId, parent_id: parent.id, layout: asJson(parent.layout), change_summary: "Tried again" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  await supabase.from("campaigns").update({ phase: "generating" }).eq("id", parent.ads.campaign_id);
  paintLater(supabase, [v.id]);
}
