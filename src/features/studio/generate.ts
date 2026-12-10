import "server-only";
import { after } from "next/server";
import sharp from "sharp";
import { track } from "@/adapters/db/events";
import { saved, type Db } from "@/adapters/db/server";
import type { Json } from "@/adapters/db/types";
import { safeFetch } from "@/adapters/safe-fetch";
import { get, put } from "@/adapters/storage";
import type { ProductImage } from "@/core/catalog";
import { contrast, mix } from "@/core/color";
import { explain } from "@/core/errors";
import type { Kit } from "@/core/kit";
import { lookOf, type Brief } from "@/features/brief";
import { same } from "@/core/same";
import {
  BACKDROPS,
  ASKED_BLUR,
  blurOf,
  CARDS,
  COMPOSITION_ORDER,
  HIDDEN,
  keys,
  COMPOSITIONS,
  fitsScene,
  FRAMES,
  frameOf,
  LOOKS,
  paletteOf,
  planLayers,
  posterHeadline,
  printed,
  productBox,
  TONES,
  type Backdrop,
  type Card,
  type Format,
  type Hidden,
  type Layers,
  type Look,
  type Palettes,
  type Tones,
} from "@/features/composer/layers";
import { mainOf } from "@/features/composer/backdrop";
import { lookStyle, styleOf, withStyle, type AdStyle } from "@/features/composer/style";
import { render } from "@/features/composer/render";
import { aroundPrompt, backgroundPrompt, canvas, paintAround, paintBackground, photoPalette, plainBackground } from "@/features/image/background";
import { DESIGNS, detailBand, editorialPrint, findDetail, WARM } from "@/features/image/composition";
import { critique } from "@/features/image/critic";
import { findHero, type Hero } from "@/features/image/hero";
import { untile } from "@/features/image/logo";
import { cutout, fetchPhoto as loadPhoto } from "@/features/image/photo";
import { prints } from "@/features/image/prints";
import { changesOf } from "./editor/changes";
import { revise } from "./revise";

const asJson = (l: Layers) => l as unknown as NonNullable<Json>;

/** The brand's logo as a PNG in storage, or why it couldn't be read: the ad then shows the brand name. */
async function ensureLogo(supabase: Db, workspaceId: string, brandId: string, url: string | null | undefined) {
  if (!url) return { path: null, note: null };
  try {
    const res = await safeFetch(url, {}, 10_000);
    if (!res.ok) throw new Error(`The logo's address answered HTTP ${res.status}.`);
    // A tile behind the logo (an app icon) goes before trimming: trimmed, its edge would be the logo itself.
    const flat = await untile(await sharp(Buffer.from(await res.arrayBuffer()), { density: 300 }).png().toBuffer());
    const png = await sharp(flat).trim().resize({ height: 192, withoutEnlargement: true }).png().toBuffer();
    const path = `${workspaceId}/brands/${brandId}/logo.png`;
    await put(supabase, path, png);
    return { path, note: null };
  } catch (e) {
    console.error("logo unavailable", url, e);
    return { path: null, note: `The logo couldn't be loaded, so the ad shows the brand name. ${explain(e)}` };
  }
}

async function feedbackFor(supabase: Db, adId: string) {
  const { data } = await supabase.from("feedback").select("text, variants!inner(ad_id)").eq("variants.ad_id", adId).order("created_at");
  return (data ?? []).map((f) => f.text);
}

/** Draws one version from its layers and stores the PNG. */
async function draw(supabase: Db, l: Layers, background: Buffer, path?: string) {
  const [product, logo] = await Promise.all([
    l.product ? get(supabase, l.background.prints ?? l.product.path) : null,
    l.logo.path ? get(supabase, l.logo.path).catch(() => null) : null,
  ]);
  const out = await render(l, { background, product, logo });
  if (path) await put(supabase, path, out.png);
  return out;
}

/** A version's text colors and logo backing; versions made before these were kept are measured again. */
export const drawnOf = async (supabase: Db, l: Layers, backgroundPath: string) => (l.drawn?.logoInk ? l.drawn : (await draw(supabase, l, await get(supabase, backgroundPath))).drawn);

const fetchPhoto = async (src: string) => {
  const res = await safeFetch(src, {}, 10_000);
  if (!res.ok) throw new Error(`The store's product photo answered HTTP ${res.status}.`);
  return Buffer.from(await res.arrayBuffer());
};

/** The campaign is ready once nothing is queued or painting. */
async function settle(supabase: Db, campaignId: string) {
  const { count } = await supabase
    .from("variants")
    .select("id, ads!inner(campaign_id)", { count: "exact", head: true })
    .eq("ads.campaign_id", campaignId)
    .in("status", ["queued", "generating"]);
  if (count === 0) await supabase.from("campaigns").update({ status: "ready" }).eq("id", campaignId).eq("status", "generating");
}

/**
 * Layer 1, by the chosen look, and the store's photos (hero first) as prints when chosen. An AI scene: a cut-out
 * product gets it painted around it at its final place, so surface, shadow and light are made for it; prints, a card
 * or a brand ad get one painted from the brief. The brand backdrop when chosen; the studio one when the models fail.
 */
async function paintScene(supabase: Db, chosen: Layers, feedback: string[], photos: string[]) {
  // A store-photo version (made before prints) is remade as its prints on the brand backdrop.
  const l: Layers = chosen.background.look === "photo" ? { ...chosen, background: { ...chosen.background, look: "plain", card: chosen.background.card ?? "print" } } : chosen;
  const look = l.background.look ?? "scene";
  const f = frameOf(l);
  let why = "";
  const failed = (e: unknown) => {
    console.error("AI scene failed, using the brand color", e);
    why = explain(e);
  };
  const loose = { ...l, background: { ...l.background, grounded: false }, product: l.product && { ...l.product, box: undefined } };
  const { card = "cutout" } = l.background;
  // The hero must load; another photo of a fan that doesn't is left out.
  const framed = printed(l)
    ? await prints(
        (await Promise.all(photos.slice(0, card === "fan" ? 3 : 1).map((src, i) => fetchPhoto(src).catch((e) => (i ? (console.error("store photo unavailable", src, e), null) : Promise.reject(e)))))).filter((p) => p !== null),
        card,
        !l.hide?.includes("shadow"),
      )
    : undefined;
  // A product running off the ad's bottom has no surface to stand on: it goes on a scene of its own, blurred behind it.
  if (look === "scene" && l.product?.kind === "cutout" && !l.product.bleed && !framed) {
    const product = await get(supabase, l.product.path);
    const { width = 1, height = 1 } = await sharp(product).metadata();
    const box = l.place?.product ?? productBox(l.product, { width, height }, l, f);
    const painted = await paintAround(product, box, aroundPrompt(l.background.prompt, feedback, f, !l.hide?.includes("shadow")), f).catch(failed);
    if (painted) return { background: painted, prints: framed, ai: true, layers: { ...l, background: { ...l.background, grounded: true }, product: { ...l.product, box } } };
  } else if (look === "scene") {
    const painted = await paintBackground(backgroundPrompt(l.background.prompt, l.product ? "card" : "none", feedback, f), f).catch(failed);
    if (painted) return { background: painted, prints: framed, ai: true, layers: l };
  }
  const plain = look === "plain" ? l : { ...l, background: { ...l.background, backdrop: undefined } };
  return { background: await plainBackground(plain), prints: framed, ai: false, layers: loose, note: why && `No AI scene, so this version uses the brand color. ${why}` };
}

/**
 * Layer 1 and the product layer of a composition, all drawn in code: a canvas or Studio's paper sweep, in the marketer's
 * color when they chose one. The product is always the store's own pixels: the cut-out, its own close-up, or the photo whole.
 */
export async function compose(l: Layers, photos: string[], product: string, kept: Buffer | null = null) {
  const f = frameOf(l);
  const chosen = l.background.canvas;
  const brand = chosen ?? l.background.palette?.primary ?? l.style.cta;
  const on = (color: string, layers: Layers = l) => ({ ...layers, background: { ...layers.background, color } });
  // The store's photo cut out afresh at full size, so a cut-out saved before cut-outs were checked isn't reused; that one if the photo is gone.
  const recut = async () =>
    l.product?.kind === "cutout"
      ? fetchPhoto(photos[0])
          .then(cutout)
          .then((png) => sharp(png).resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).png().toBuffer())
          .catch((e) => (console.error("cutting out the store photo again failed", e), undefined))
      : undefined;
  if (l.composition === "studio") return { background: await plainBackground(l), prints: await recut(), ai: false, layers: on(mainOf(l)) };
  if (l.composition === "editorial") return { background: await canvas(chosen ?? WARM, f), prints: await editorialPrint(await fetchPhoto(photos[0]), f.photo!), ai: false, layers: on(chosen ?? WARM) };
  // Ads made before Poster keep their Spotlight: the whole product cut out on a band of the brand color, the copy below.
  if (l.composition === "spotlight") return { background: await canvas(brand, f, mix(brand, "#ffffff", 0.78)), prints: await recut(), ai: false, layers: on(brand) };
  // The middle ad: the store's own close-up (the same one again on a new background), else a poster. Never an invented detail.
  const loaded = async () => (await Promise.all(photos.slice(0, 8).map(async (src) => ({ src, buf: await loadPhoto(src) })))).flatMap((p) => (p.buf ? [{ src: p.src, buf: p.buf }] : []));
  const source = l.background.source;
  // A Detail made before its close-up's address was kept shows that close-up again, from its band: picking one anew may find none and make it a Poster.
  if (l.composition === "detail" && !source && kept) return { background: await canvas(brand, f), prints: await detailBand(kept, f.photo!), ai: false, layers: on(brand) };
  const close =
    l.composition === "detail"
      ? await (source ? fetchPhoto(source).then((buf) => ({ src: source, buf })) : findDetail(await loaded(), f.photo!, product, `${l.copy.headline} ${l.copy.description}`)).catch((e) => (console.error("detail pick failed", e), null))
      : null;
  if (close) return { background: await canvas(brand, f), prints: await detailBand(close.buf, f.photo!), ai: false, layers: on(brand, { ...l, background: { ...l.background, source: close.src } }) };
  const poster: Layers = { ...l, composition: "poster", copy: { ...l.copy, headline: posterHeadline(l) }, background: { ...l.background, source: (l.composition === "poster" && source) || photos[0] } };
  const frame = frameOf(poster);
  // A clean shot stands cut out below the headline, on a lighter field when it would vanish into the brand color (a black bag on black).
  const cut = await recut();
  if (cut) {
    const field = contrast((await photoPalette(cut)).primary, brand) < 2 ? mix(brand, "#ffffff", 0.85) : brand;
    return { background: await canvas(field, frame), prints: cut, ai: false, layers: on(field, { ...poster, background: { ...poster.background, card: "cutout" } }) };
  }
  return { background: await canvas(brand, frame), prints: await editorialPrint(await fetchPhoto(poster.background.source!), frame.photo!), ai: false, layers: on(brand, poster) };
}

/** Layer 1 is painted, then every layer is drawn on top. */
async function paintVariant(supabase: Db, id: string) {
  const started = Date.now();
  const { data: v, error } = await supabase
    .from("variants")
    .update({ status: "generating" })
    .eq("id", id)
    .select("id, workspace_id, ad_id, layers, error, ads!inner(campaign_id, products(hero, images, title))")
    .single();
  if (error) return console.error("variant vanished", id, error.message);
  try {
    const hero = v.ads.products?.hero as Hero | null;
    const images = (v.ads.products?.images as ProductImage[] | undefined) ?? [];
    const planned = v.layers as unknown as Layers;
    // The ad's own photo first: its prints, Editorial's frame and Studio's cut-out are made from it.
    const photos = [...new Set([planned.product?.src, hero?.src, ...images.map((i) => i.src)].filter((src) => !!src))] as string[];
    const feedback = await feedbackFor(supabase, v.ad_id);
    const kept = planned.composition === "detail" && !planned.background.source && planned.background.prints ? await get(supabase, planned.background.prints).catch(() => null) : null;
    const made = planned.composition ? await compose(planned, photos, v.ads.products?.title ?? "", kept) : await paintScene(supabase, planned, feedback, photos);
    const { background: painted, prints: framed, ai, layers: l } = made;
    const note = "note" in made ? made.note : null;
    const base = `${v.workspace_id}/${id}`;
    // Kept to redraw later versions: a JPEG is a tenth of the PNG's size; prints keep their transparency.
    const background = await sharp(painted).flatten({ background: "#ffffff" }).jpeg({ quality: 92 }).toBuffer();
    const layers: Layers = { ...l, background: { ...l.background, path: `${base}/background.jpg`, prints: framed && `${base}/prints.png` } };
    await Promise.all([put(supabase, layers.background.path!, background), framed && put(supabase, layers.background.prints!, framed)]);
    const { png, drawn } = await draw(supabase, layers, background, `${base}/ad.png`);
    const style = ai ? "scene" : "plain";
    // Notes: what fell back while making it (the logo, the AI scene), and why.
    const notes = [v.error, note].filter(Boolean).join(" ") || null;
    saved(
      await supabase
        .from("variants")
        .update({ status: "ready", style, layers: asJson({ ...layers, drawn }), background_path: layers.background.path, png_path: `${base}/ad.png`, error: notes })
        .eq("id", id),
    );
    await track(supabase, "variant_ready", { variantId: id, ms: Date.now() - started, style, look: l.background.look ?? "scene", grounded: !!l.background.grounded });
    const reference = hero ? await fetchPhoto(hero.src).catch(() => null) : null;
    // Prints are a deliberate layout: judged as prints, not as a scene the product failed to blend into.
    const design = l.composition ? DESIGNS[l.composition] : framed ? `By design the store's own photos are framed prints (white border, soft shadow) on ${ai ? "a painted scene" : "a backdrop drawn in the brand's colors"}.` : null;
    const review = await critique(png, reference, design).catch((e) => console.error("critic failed", id, e));
    if (review) await supabase.from("variants").update({ critic: review }).eq("id", id);
  } catch (e) {
    console.error("variant failed", id, e);
    await supabase.from("variants").update({ status: "failed", error: explain(e) }).eq("id", id);
    await track(supabase, "variant_failed", { variantId: id, message: String(e).slice(0, 200) });
  } finally {
    await settle(supabase, v.ads.campaign_id);
  }
}

/** Paint after the response is sent: closing the tab doesn't stop it, and the studio follows the rows via Realtime. */
const paintLater = (supabase: Db, ids: string[]) => after(() => Promise.allSettled(ids.map((id) => paintVariant(supabase, id))));

/**
 * "Generate 3 ads": the approved message as Studio, Detail (Poster when the store has no close-up) and Editorial, all
 * built on the chosen product's real photos.
 * Without a product photo, three brand ads on different brand backdrops.
 */
export async function createAds(supabase: Db, campaignId: string) {
  const { data: c, error } = await supabase
    .from("campaigns")
    .select("id, workspace_id, brand_id, status, brief, brands!inner(kit), products(id, workspace_id, title, images, hero, url, price, compare_at_price, currency)")
    .eq("id", campaignId)
    .single();
  if (error) throw new Error(error.message);
  if (c.status !== "brief") return;
  const kit = c.brands.kit as Partial<Kit>;
  const p = c.products;
  const kept = p?.hero as Hero | null;
  const [hero, logo] = await Promise.all([
    // A hero taken from the product page before its photos were kept is found again, which keeps them; so is a card, which
    // detection made since may cut out (a light grey studio backdrop).
    p ? (kept?.kind === "cutout" && (p.images as ProductImage[]).some((i) => i.src === kept.src) ? kept : findHero(supabase, p)) : null,
    ensureLogo(supabase, c.workspace_id, c.brand_id, kit.logo?.value),
  ]);
  const brief = c.brief as unknown as Brief;
  const { angles, moment } = brief;
  const look = lookOf(brief);
  // Briefs written before one message per campaign had three angles: the first leads.
  const message = { ...angles[0], offer: moment?.offer ?? undefined };
  const { data: ads, error: adsError } = await supabase
    .from("ads")
    .insert(COMPOSITION_ORDER.map(() => ({ campaign_id: c.id, product_id: p?.id ?? null, angle: angles[0] as unknown as NonNullable<Json> })))
    .select("id");
  if (adsError) throw new Error(adsError.message);
  const rows = await Promise.all(
    ads.map(async (ad, i) => {
      const composition = hero ? COMPOSITION_ORDER[i] : undefined;
      const planned = planLayers(kit, message, p ? { ...p, hero } : null, logo.path, composition === "studio" ? "scene" : "plain", "interstitial", i, composition === "studio" ? "cutout" : "print");
      // The art direction is put on each ad as its composition allows: Studio draws the look, Detail and Editorial keep their own canvas unless its color is the look.
      const l = look ? withStyle({ ...planned, composition }, lookStyle(look)) : { ...planned, composition };
      const tones = l.background.tones;
      const layers = tones ? { ...l, background: { ...l.background, palette: await paletteFor(supabase, l, kit, tones) } } : l;
      return { ad_id: ad.id, layers: asJson(layers), change_summary: "First version", error: logo.note };
    }),
  );
  const { data: variants, error: vError } = await supabase.from("variants").insert(rows).select("id");
  if (vError) throw new Error(vError.message);
  saved(await supabase.from("campaigns").update({ status: "generating", name: p?.title ?? "Brand campaign" }).eq("id", c.id));
  paintLater(supabase, variants.map((v) => v.id));
  await track(supabase, "generation_started", { campaignId, ads: variants.length });
}

/** The ad's newest version, or its newest finished one: a revision builds on the last version that worked. */
async function newest(supabase: Db, adId: string, finished = false) {
  const query = supabase
    .from("variants")
    .select("id, ad_id, workspace_id, layers, style, background_path, status, ads!inner(campaign_id, campaigns!inner(brands!inner(kit)))")
    .eq("ad_id", adId);
  const { data, error } = await (finished ? query.eq("status", "ready") : query).order("created_at", { ascending: false }).limit(1).single();
  if (error) throw new Error(finished ? "This ad has no finished version yet." : "This ad has no version yet.");
  return { ...data, layers: data.layers as unknown as Layers, kit: data.ads.campaigns.brands.kit as Partial<Kit> };
}

/** A version on the parent's background: copy and product size re-render in a second, no image call. */
async function redraw(supabase: Db, parent: Awaited<ReturnType<typeof newest>>, layers: Layers, summary: string) {
  if (!parent.background_path) throw new Error("Wait for this version to finish first.");
  const { data: v, error } = await supabase
    .from("variants")
    .insert({ ad_id: parent.ad_id, parent_id: parent.id, layers: asJson(layers), style: parent.style, status: "generating", change_summary: summary })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const path = `${parent.workspace_id}/${v.id}/ad.png`;
  const { drawn } = await draw(supabase, layers, await get(supabase, parent.background_path), path);
  saved(await supabase.from("variants").update({ status: "ready", layers: asJson({ ...layers, drawn }), background_path: parent.background_path, png_path: path }).eq("id", v.id));
  return v.id;
}

/** A version with a newly painted background, made after the response is sent. */
async function repaint(supabase: Db, parent: Awaited<ReturnType<typeof newest>>, layers: Layers, summary: string) {
  const { data: v, error } = await supabase.from("variants").insert({ ad_id: parent.ad_id, parent_id: parent.id, layers: asJson(layers), change_summary: summary }).select("id").single();
  if (error) throw new Error(error.message);
  saved(await supabase.from("campaigns").update({ status: "generating" }).eq("id", parent.ads.campaign_id));
  paintLater(supabase, [v.id]);
}

export interface Refinement {
  feedback?: string;
  copy?: Partial<Layers["copy"]>;
  /** Typed by the marketer, applied as is; null hides the tag. */
  price?: Layers["price"];
  look?: Look;
  backdrop?: Backdrop;
  tones?: Tones;
  card?: Card;
  format?: Format;
  /** From the layout editor; null puts every part back where the format puts it. */
  place?: Layers["place"] | null;
  /** Colors from the editor; from feedback, fonts too. */
  colors?: Partial<Pick<Layers["style"], "ink" | "logoInk" | "cta" | "ctaText" | "heading" | "body">>;
  /** The scene's blur from the editor. */
  blur?: number;
  /** Film grain over the background, 0 to 1: drawn with the ad, so it needs no new background. */
  grain?: number;
  /** Typed by the marketer; empty removes the badge. */
  offer?: string;
  /** From feedback: the parts left out, and a solid background color (null: the ad's own background again). */
  hide?: Hidden[];
  /** The headline's and description's typography from the editor. */
  type?: Layers["type"];
  canvas?: string | null;
}

/** A drawn backdrop's palette: the brand kit's, the product photo's own colors, or the two halfway between. */
async function paletteFor(supabase: Db, l: Layers, kit: Partial<Kit>, tones: Tones) {
  const brand = paletteOf(kit) ?? { primary: l.style.cta, accent: null, secondary: null };
  if (tones === "brand" || !l.product) return brand;
  const photo = await photoPalette(await get(supabase, l.product.path));
  return tones === "photo" ? photo : { primary: mix(brand.primary, photo.primary, 0.5), accent: photo.primary, secondary: brand.accent };
}

export async function palettesOf(supabase: Db, adId: string): Promise<Palettes> {
  const { layers, kit } = await newest(supabase, adId, true);
  const [brand, photo, blend] = await Promise.all(keys(TONES).map((t) => paletteFor(supabase, layers, kit, t)));
  return { brand, photo, blend };
}

/** An ad in another style, one ad's or a preset, as a new version; none when it has that style already. */
export async function restyle(supabase: Db, adId: string, s: AdStyle) {
  const { layers } = await newest(supabase, adId, true);
  const asked = changesOf(withStyle(layers, s), layers);
  if (Object.keys(asked).length) await refine(supabase, adId, asked);
}

/** An ad's style as its newest finished version has it. */
export const styleOfAd = async (supabase: Db, adId: string) => styleOf((await newest(supabase, adId, true)).layers);


/**
 * The refine loop. Edited copy is locked and applied as typed. Feedback is saved and handed to the reviser, which
 * rewrites copy, background brief and product size, and sets whatever other layer the newest feedback is about; what
 * the marketer set by hand wins. Only a changed look, a resized product, copy that would run into a product the scene
 * was painted around, a new canvas color or shadows that are part of the painted pixels paint a new background.
 */
export async function refine(supabase: Db, adId: string, asked: Refinement) {
  const parent = await newest(supabase, adId, true);
  const { feedback, copy = {} } = asked;
  const edited = (Object.keys(copy) as (keyof Layers["copy"])[]).filter((k) => copy[k] && copy[k] !== parent.layers.copy[k]);
  const box = asked.place?.product;
  const f = FRAMES[asked.format ?? parent.layers.format ?? "interstitial"];
  if (box && (box.left < 0 || box.top < 0 || box.left + box.width > f.w || box.top + box.height > f.h)) throw new Error("The product must stay inside the ad.");
  // Typed copy is locked before the reviser reads it.
  const own: Layers = {
    ...parent.layers,
    copy: { ...parent.layers.copy, ...Object.fromEntries(edited.map((k) => [k, copy[k]])) },
    locked: { ...parent.layers.locked, ...Object.fromEntries(edited.map((k) => [k, true])) },
  };
  if (feedback) saved(await supabase.from("feedback").insert({ variant_id: parent.id, text: feedback }));
  const r = feedback ? await revise(own, await feedbackFor(supabase, adId), parent.kit.voice?.value ?? null) : null;
  const { price, look: lookAsked, backdrop, tones, card, format, place, colors = {}, blur, grain, offer, hide, canvas, type }: Refinement = {
    ...r?.settings,
    ...Object.fromEntries(Object.entries(asked).filter(([, v]) => v !== undefined)),
  };
  const recanvased = canvas !== undefined && (canvas ?? undefined) !== parent.layers.background.canvas;
  const rebackdropped = backdrop !== undefined && backdrop !== parent.layers.background.backdrop;
  const retoned = tones !== undefined && tones !== (parent.layers.background.tones ?? "brand");
  // A solid color or a drawn backdrop isn't painted: an AI-scene ad gets the brand-color look for it.
  const drawn = (recanvased && !!canvas) || rebackdropped || retoned;
  const look = lookAsked ?? (drawn && !own.composition && (own.background.look ?? "scene") === "scene" ? "plain" : undefined);
  const repriced = price !== undefined && !same(price, parent.layers.price);
  const relooked = look !== undefined && look !== (parent.layers.background.look ?? "scene");
  const reformatted = format !== undefined && format !== (parent.layers.format ?? "interstitial");
  const recarded = card !== undefined && card !== parent.layers.background.card;
  // Studio draws any backdrop in its own layout.
  const relook = relooked || reformatted || (rebackdropped && own.composition !== "studio") || recarded;
  const placed = place !== undefined && !same(place, parent.layers.place);
  const restyled = (Object.keys(colors) as (keyof typeof colors)[]).filter((k) => colors[k] !== parent.layers.style[k]);
  const reblurred = blur !== undefined && blur !== blurOf(parent.layers);
  const regrained = grain !== undefined && grain !== (parent.layers.background.grain ?? 0);
  const reoffered = offer !== undefined && offer !== (parent.layers.copy.offer ?? "");
  const retyped = type !== undefined && !same(type, parent.layers.type ?? {});
  const hidden = hide ?? parent.layers.hide ?? [];
  const toggled = (Object.keys(HIDDEN) as Hidden[]).filter((p) => hidden.includes(p) !== !!parent.layers.hide?.includes(p));
  // New pixels: a canvas color, a backdrop or its colors, or shadows painted into the scene or the prints.
  const repixeled = recanvased || rebackdropped || retoned || (toggled.includes("shadow") && (!!parent.layers.background.grounded || printed(parent.layers)));
  let layers: Layers = {
    ...own,
    copy: { ...own.copy, offer: reoffered ? offer || undefined : own.copy.offer },
    price: repriced ? price! : own.price,
    background: {
      ...own.background,
      look: look ?? own.background.look,
      backdrop: backdrop ?? own.background.backdrop,
      card: card ?? own.background.card,
      // Versions made before palettes were kept take the brand's from its kit.
      palette: retoned ? await paletteFor(supabase, own, parent.kit, tones) : (own.background.palette ?? paletteOf(parent.kit)),
      ...(retoned && { tones: tones === "brand" ? undefined : tones }),
      ...(reblurred && { blur }),
      ...(regrained && { grain: grain || undefined }),
      // A drawn backdrop or its colors replace a solid color, unless one is asked for too.
      ...((rebackdropped || retoned) && { canvas: undefined }),
      ...(recanvased && { canvas: canvas ?? undefined }),
    },
    format: format ?? own.format,
    // A new look, product style or format leaves the composition: the ad becomes a regular one of that look.
    composition: relook ? undefined : own.composition,
    // Placements belong to one frame.
    place: reformatted || (relook && own.composition) ? undefined : placed ? (place ?? undefined) : own.place,
    // A button color the marketer chose is drawn as chosen.
    style: { ...own.style, ...colors, ...((colors.cta || colors.ctaText) && { ownButton: true }) },
    hide: hidden.length ? hidden : undefined,
    type: retyped ? type : own.type,
  };
  const typed = [
    ...edited.map((k) => `Your ${k === "cta" ? "button text" : k}`),
    ...(repriced ? [price ? "Your price" : "Price tag hidden"] : []),
    ...(relooked ? [`Background: ${LOOKS[look!].label}`] : []),
    ...(rebackdropped ? [`Backdrop: ${BACKDROPS[backdrop!].label}`] : []),
    ...(retoned ? [`Colors: ${TONES[tones!].label}`] : []),
    ...(recarded ? [`Product: ${CARDS[card!].label}`] : []),
    ...(reformatted ? [`Format: ${FRAMES[format!].label}`] : []),
    ...(placed ? [place ? "Your layout" : "Layout reset"] : []),
    ...(restyled.some((k) => k !== "heading" && k !== "body") ? ["Your colors"] : []),
    ...restyled.filter((k) => k === "heading" || k === "body").map((k) => `${k === "heading" ? "Headline" : "Body"} font: ${colors[k]}`),
    ...(reblurred ? [blur ? `Background blur ${blur}` : "Sharp background"] : []),
    ...(regrained ? [grain ? `Film grain ${Math.round(grain * 100)}%` : "No film grain"] : []),
    ...(reoffered ? [offer ? "Your offer" : "Offer removed"] : []),
    ...(retyped ? ["Your text styles"] : []),
    ...toggled.map((p) => `${HIDDEN[p]} ${hidden.includes(p) ? "removed" : "back"}`),
    ...(recanvased ? [canvas ? `Background color ${canvas}` : "Original background color"] : []),
  ];
  if (!r) {
    if (!typed.length) return;
    await (!relook && !repixeled && fitsScene(layers, parent.layers) ? redraw : repaint)(supabase, parent, layers, typed.join("\n"));
    const fields = [
      ...edited,
      ...(repriced ? ["price"] : []),
      ...(relook ? ["look"] : []),
      ...(placed ? ["layout"] : []),
      ...(restyled.length ? ["colors"] : []),
      ...(reblurred ? ["blur"] : []),
      ...(regrained ? ["grain"] : []),
      ...(reoffered ? ["offer"] : []),
      ...(retyped ? ["type"] : []),
    ];
    return track(supabase, "copy_edited", { adId, fields });
  }
  // Compositions are drawn in code: one whose background must be painted becomes an AI-scene ad, painted around a clean
  // cut-out of the product when there is one so the scene shows beside it. What the marketer asked to see behind a store
  // photo is blurred lightly enough to recognize.
  const flat = r.repaint && layers.composition ? layers.composition : null;
  const background = { ...layers.background, prompt: r.scene, ...(flat && { look: "scene" as const, card: layers.product?.kind === "cutout" ? ("cutout" as const) : layers.background.card }) };
  const blurAsked = r.scene !== layers.background.prompt && (background.look ?? "scene") === "scene" && background.blur === undefined && printed({ ...layers, background });
  layers = {
    ...layers,
    copy: { ...layers.copy, headline: r.headline, description: r.description, cta: r.cta },
    price: repriced ? layers.price : r.price,
    background: { ...background, ...(blurAsked && { blur: ASKED_BLUR }) },
    composition: flat ? undefined : layers.composition,
    product: layers.product && { ...layers.product, scale: r.productScale },
    // A new product size replaces where the marketer put the product.
    place: flat ? undefined : layers.place && { ...layers.place, product: r.productScale === layers.product?.scale ? layers.place.product : undefined },
  };
  const summary = [...typed, ...(flat ? [`AI scene in place of the ${COMPOSITIONS[flat].label} layout`] : []), ...r.changes].join("\n");
  await track(supabase, "refined", { adId, feedback: feedback!.slice(0, 200), repaint: r.repaint });
  // Asked for what can't be done here: no new version, only the notes saying where.
  if (!r.repaint && same(layers, { ...parent.layers, background: { ...parent.layers.background, palette: layers.background.palette } })) return summary;
  await (!r.repaint && !relook && !repixeled && parent.style === "scene" && fitsScene(layers, parent.layers) ? redraw : repaint)(supabase, parent, layers, summary);
  return summary;
}

/**
 * One of the product's store photos for some of its ads, each as a new version: prepared like the hero (a clean shot cut
 * out, else shown whole as a card) without changing the product's own photo or other ads. Studio keeps its backdrop and
 * an ad without prints redraws on its background; a composition prepares its photo layer again (no AI, but Detail has a
 * vision model check it's a close-up), and a scene painted around the old product, or prints on a scene, is painted again.
 */
export async function setPhoto(supabase: Db, adIds: string[], src: string) {
  const { data: ads, error } = await supabase.from("ads").select("id, products(id, workspace_id, images, url, title)").in("id", adIds);
  const p = ads?.[0]?.products;
  if (error || !p || ads.length !== adIds.length || ads.some((a) => a.products?.id !== p.id) || !(p.images as ProductImage[]).some((i) => i.src === src))
    throw new Error("That isn't one of this product's photos.");
  const hero = await findHero(supabase, p, src, false);
  if (!hero) throw new Error("This photo couldn't be loaded. Pick another one.");
  await Promise.all(
    adIds.map(async (adId) => {
      const parent = await newest(supabase, adId, true);
      const l = parent.layers;
      if (!l.product) return;
      const product = { ...l.product, path: hero.path, kind: hero.kind, bleed: hero.bleed, src, box: undefined };
      // A backdrop in the photo's colors takes the new photo's.
      const tones = l.background.tones;
      const recolored = !!tones && (l.background.look === "plain" || !!l.composition);
      // Detail shows only a real close-up: any other photo, or one that can't be checked, makes it a Poster of that photo.
      const close =
        l.composition !== "detail" ||
        (await fetchPhoto(src)
          .then((buf) => findDetail([{ src, buf }], frameOf(l).photo!, p.title, `${l.copy.headline} ${l.copy.description}`))
          .catch((e) => (console.error("close-up check failed", e), null)));
      const layers: Layers = {
        ...l,
        composition: close ? l.composition : "poster",
        product,
        // Detail and Poster show their photo from its source.
        background: {
          ...l.background,
          prints: undefined,
          ...((l.composition === "detail" || l.composition === "poster") && { source: src }),
          ...(recolored && { palette: await paletteFor(supabase, { ...l, product }, parent.kit, tones) }),
        },
        place: l.place && { ...l.place, product: undefined },
      };
      const summary = close ? "Your product photo" : "Your product photo\nNot a close-up, so this ad shows it whole as a Poster";
      await (!recolored && (l.composition === "studio" || (!l.composition && !l.background.grounded && !printed(l))) ? redraw : repaint)(supabase, parent, layers, summary);
    }),
  );
  await track(supabase, "photo_chosen", { ads: adIds.length });
}

/** A failed version tries again as it was. */
export async function retry(supabase: Db, adId: string) {
  const parent = await newest(supabase, adId);
  if (parent.status !== "failed") throw new Error("Only a failed version can be retried.");
  const { data: v, error } = await supabase
    .from("variants")
    .insert({ ad_id: adId, parent_id: parent.id, layers: asJson(parent.layers), change_summary: "Tried again" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  saved(await supabase.from("campaigns").update({ status: "generating" }).eq("id", parent.ads.campaign_id));
  paintLater(supabase, [v.id]);
}
