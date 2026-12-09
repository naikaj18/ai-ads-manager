import "server-only";
import { after } from "next/server";
import sharp from "sharp";
import { track } from "@/adapters/db/events";
import { saved, type Db } from "@/adapters/db/server";
import type { Json } from "@/adapters/db/types";
import { safeFetch } from "@/adapters/safe-fetch";
import { get, put } from "@/adapters/storage";
import type { ProductImage } from "@/core/catalog";
import { mix } from "@/core/color";
import { explain } from "@/core/errors";
import type { Kit } from "@/core/kit";
import type { Brief } from "@/features/brief";
import { same } from "@/core/same";
import {
  BACKDROPS,
  ASKED_BLUR,
  blurOf,
  CARDS,
  COMPOSITION_ORDER,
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
  type Backdrop,
  type Card,
  type Format,
  type Layers,
  type Look,
} from "@/features/composer/layers";
import { render } from "@/features/composer/render";
import { aroundPrompt, backgroundPrompt, canvas, paintAround, paintBackground, plainBackground } from "@/features/image/background";
import { banded, DESIGNS, detailBand, editorialPrint, findDetail, IVORY, STUDIO_PROMPT, WARM } from "@/features/image/composition";
import { critique } from "@/features/image/critic";
import { findHero, type Hero } from "@/features/image/hero";
import { cutout, fetchPhoto as loadPhoto } from "@/features/image/photo";
import { prints } from "@/features/image/prints";
import { revise } from "./revise";

const asJson = (l: Layers) => l as unknown as NonNullable<Json>;

/** The brand's logo as a PNG in storage, or why it couldn't be read: the ad then shows the brand name. */
async function ensureLogo(supabase: Db, workspaceId: string, brandId: string, url: string | null | undefined) {
  if (!url) return { path: null, note: null };
  try {
    const res = await safeFetch(url, {}, 10_000);
    if (!res.ok) throw new Error(`The logo's address answered HTTP ${res.status}.`);
    const png = await sharp(Buffer.from(await res.arrayBuffer()), { density: 300 }).trim().resize({ height: 192, withoutEnlargement: true }).png().toBuffer();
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
      )
    : undefined;
  // A product running off the ad's bottom has no surface to stand on: it goes on a scene of its own, blurred behind it.
  if (look === "scene" && l.product?.kind === "cutout" && !l.product.bleed && !framed) {
    const product = await get(supabase, l.product.path);
    const { width = 1, height = 1 } = await sharp(product).metadata();
    const box = l.place?.product ?? productBox(l.product, { width, height }, l.copy, f);
    const painted = await paintAround(product, box, aroundPrompt(l.background.prompt, feedback, f), f).catch(failed);
    if (painted) return { background: painted, prints: framed, ai: true, layers: { ...l, background: { ...l.background, grounded: true }, product: { ...l.product, box } } };
  } else if (look === "scene") {
    const painted = await paintBackground(backgroundPrompt(l.background.prompt, l.product ? "card" : "none", feedback, f), f).catch(failed);
    if (painted) return { background: painted, prints: framed, ai: true, layers: l };
  }
  const plain = look === "plain" ? l : { ...l, background: { ...l.background, backdrop: undefined } };
  return { background: await plainBackground(plain), prints: framed, ai: false, layers: loose, note: why && `No AI scene, so this version uses the brand color. ${why}` };
}

/**
 * Layer 1 and the product layer of a composition. Only Studio's empty backdrop is painted; the product is always the
 * store's own pixels: the cut-out, its own close-up, or the photo whole.
 */
export async function compose(l: Layers, feedback: string[], photos: string[], product: string) {
  const f = frameOf(l);
  const brand = l.background.palette?.primary ?? l.style.cta;
  const on = (color: string, layers: Layers = l) => ({ ...layers, background: { ...layers.background, color } });
  // The store's photo cut out afresh at full size, so a cut-out saved before cut-outs were checked isn't reused; that one if the photo is gone.
  const recut = async () =>
    l.product?.kind === "cutout"
      ? fetchPhoto(photos[0])
          .then(cutout)
          .then((png) => sharp(png).resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).png().toBuffer())
          .catch((e) => (console.error("cutting out the store photo again failed", e), undefined))
      : undefined;
  if (l.composition === "studio") {
    const prompt = [STUDIO_PROMPT, feedback.length ? `The marketer asked for these changes to earlier versions:\n- ${feedback.join("\n- ")}` : ""].filter(Boolean).join("\n");
    const painted = await paintBackground(prompt, f)
      .then(async (b) => (await banded(b) ? Promise.reject(new Error("The backdrop came back in bands.")) : b))
      .catch((e) => (console.error("studio backdrop failed, using the ivory canvas", e), explain(e)));
    if (Buffer.isBuffer(painted)) return { background: painted, prints: await recut(), ai: true, layers: on(IVORY) };
    return { background: await canvas(IVORY, f), prints: await recut(), ai: false, layers: on(IVORY), note: `No AI backdrop, so this version uses a plain ivory canvas. ${painted}` };
  }
  if (l.composition === "editorial") return { background: await canvas(WARM, f), prints: await editorialPrint(await fetchPhoto(photos[0]), f.photo!), ai: false, layers: on(WARM) };
  // Ads made before Poster keep their Spotlight: the whole product cut out on a band of the brand color, the copy below.
  if (l.composition === "spotlight") return { background: await canvas(brand, f, mix(brand, "#ffffff", 0.78)), prints: await recut(), ai: false, layers: on(brand) };
  // The middle ad: the store's own close-up (the same one again on a new background), else a poster. Never an invented detail.
  const loaded = async () => (await Promise.all(photos.slice(0, 8).map(async (src) => ({ src, buf: await loadPhoto(src) })))).flatMap((p) => (p.buf ? [{ src: p.src, buf: p.buf }] : []));
  const source = l.background.source;
  const close =
    l.composition === "detail"
      ? await (source ? fetchPhoto(source).then((buf) => ({ src: source, buf })) : findDetail(await loaded(), f.photo!, product, `${l.copy.headline} ${l.copy.description}`)).catch((e) => (console.error("detail pick failed", e), null))
      : null;
  if (close) return { background: await canvas(brand, f), prints: await detailBand(close.buf, f.photo!), ai: false, layers: on(brand, { ...l, background: { ...l.background, source: close.src } }) };
  const poster: Layers = { ...l, composition: "poster", copy: { ...l.copy, headline: posterHeadline(l) }, background: { ...l.background, source: (l.composition === "poster" && source) || photos[0] } };
  const frame = frameOf(poster);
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
    const photos = [...new Set([hero?.src, ...images.map((i) => i.src)].filter((src) => !!src))] as string[];
    const planned = v.layers as unknown as Layers;
    const feedback = await feedbackFor(supabase, v.ad_id);
    const { background: painted, prints: framed, ai, layers: l, note } = planned.composition ? await compose(planned, feedback, photos, v.ads.products?.title ?? "") : await paintScene(supabase, planned, feedback, photos);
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
    // A hero taken from the product page before its photos were kept is found again, which keeps them.
    p ? (kept && (p.images as ProductImage[]).some((i) => i.src === kept.src) ? kept : findHero(supabase, p)) : null,
    ensureLogo(supabase, c.workspace_id, c.brand_id, kit.logo?.value),
  ]);
  const { angles, moment } = c.brief as unknown as Brief;
  // Briefs written before one message per campaign had three angles: the first leads.
  const message = { ...angles[0], offer: moment?.offer ?? undefined };
  const { data: ads, error: adsError } = await supabase
    .from("ads")
    .insert(COMPOSITION_ORDER.map(() => ({ campaign_id: c.id, product_id: p?.id ?? null, angle: angles[0] as unknown as NonNullable<Json> })))
    .select("id");
  if (adsError) throw new Error(adsError.message);
  const { data: variants, error: vError } = await supabase
    .from("variants")
    .insert(
      ads.map((ad, i) => {
        const composition = hero ? COMPOSITION_ORDER[i] : undefined;
        const layers = planLayers(kit, message, p ? { ...p, hero } : null, logo.path, composition === "studio" ? "scene" : "plain", "interstitial", i, composition === "studio" ? "cutout" : "print");
        return { ad_id: ad.id, layers: asJson({ ...layers, composition }), change_summary: "First version", error: logo.note };
      }),
    )
    .select("id");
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
  card?: Card;
  format?: Format;
  /** From the layout editor; null puts every part back where the format puts it. */
  place?: Layers["place"] | null;
  colors?: Partial<Pick<Layers["style"], "ink" | "logoInk" | "cta" | "ctaText">>;
  /** The scene's blur from the editor. */
  blur?: number;
  /** Typed by the marketer; empty removes the badge. */
  offer?: string;
}

/**
 * The refine loop. Edited copy is locked and applied as typed. Feedback is saved and handed to the reviser, which
 * rewrites copy, background brief and product size; only a changed look, a resized product or copy that would run
 * into a product the scene was painted around paints a new background.
 */
export async function refine(supabase: Db, adId: string, { feedback, copy = {}, price, look, backdrop, card, format, place, colors = {}, blur, offer }: Refinement) {
  const parent = await newest(supabase, adId, true);
  const edited = (Object.keys(copy) as (keyof Layers["copy"])[]).filter((k) => copy[k] && copy[k] !== parent.layers.copy[k]);
  const repriced = price !== undefined && !same(price, parent.layers.price);
  const relooked = look !== undefined && look !== (parent.layers.background.look ?? "scene");
  const reformatted = format !== undefined && format !== (parent.layers.format ?? "interstitial");
  const rebackdropped = backdrop !== undefined && backdrop !== parent.layers.background.backdrop;
  const recarded = card !== undefined && card !== parent.layers.background.card;
  const relook = relooked || reformatted || rebackdropped || recarded;
  const placed = place !== undefined && !same(place, parent.layers.place);
  const recolored = (Object.keys(colors) as (keyof typeof colors)[]).some((k) => colors[k] !== parent.layers.style[k]);
  const reblurred = blur !== undefined && blur !== blurOf(parent.layers);
  const reoffered = offer !== undefined && offer !== (parent.layers.copy.offer ?? "");
  const box = place?.product;
  const f = FRAMES[format ?? parent.layers.format ?? "interstitial"];
  if (box && (box.left < 0 || box.top < 0 || box.left + box.width > f.w || box.top + box.height > f.h)) throw new Error("The product must stay inside the ad.");
  let layers: Layers = {
    ...parent.layers,
    copy: { ...parent.layers.copy, ...Object.fromEntries(edited.map((k) => [k, copy[k]])), offer: reoffered ? offer || undefined : parent.layers.copy.offer },
    locked: { ...parent.layers.locked, ...Object.fromEntries(edited.map((k) => [k, true])) },
    price: repriced ? price! : parent.layers.price,
    background: {
      ...parent.layers.background,
      look: look ?? parent.layers.background.look,
      backdrop: backdrop ?? parent.layers.background.backdrop,
      card: card ?? parent.layers.background.card,
      // Versions made before palettes were kept take the brand's from its kit.
      palette: parent.layers.background.palette ?? paletteOf(parent.kit),
      ...(reblurred && { blur }),
    },
    format: format ?? parent.layers.format,
    // A new look, product style or format leaves the composition: the ad becomes a regular one of that look.
    composition: relook ? undefined : parent.layers.composition,
    // Placements belong to one frame.
    place: reformatted || (relook && parent.layers.composition) ? undefined : placed ? (place ?? undefined) : parent.layers.place,
    style: { ...parent.layers.style, ...colors },
  };
  const typed = [
    ...edited.map((k) => `Your ${k === "cta" ? "button text" : k}`),
    ...(repriced ? [price ? "Your price" : "Price tag hidden"] : []),
    ...(relooked ? [`Background: ${LOOKS[look!].label}`] : []),
    ...(rebackdropped ? [`Backdrop: ${BACKDROPS[backdrop!].label}`] : []),
    ...(recarded ? [`Product: ${CARDS[card!].label}`] : []),
    ...(reformatted ? [`Format: ${FRAMES[format!].label}`] : []),
    ...(placed ? [place ? "Your layout" : "Layout reset"] : []),
    ...(recolored ? ["Your colors"] : []),
    ...(reblurred ? [blur ? `Background blur ${blur}` : "Sharp background"] : []),
    ...(reoffered ? [offer ? "Your offer" : "Offer removed"] : []),
  ];
  if (!feedback) {
    if (!typed.length) return;
    await (!relook && fitsScene(layers, parent.layers) ? redraw : repaint)(supabase, parent, layers, typed.join("\n"));
    const fields = [
      ...edited,
      ...(repriced ? ["price"] : []),
      ...(relook ? ["look"] : []),
      ...(placed ? ["layout"] : []),
      ...(recolored ? ["colors"] : []),
      ...(reblurred ? ["blur"] : []),
      ...(reoffered ? ["offer"] : []),
    ];
    return track(supabase, "copy_edited", { adId, fields });
  }
  saved(await supabase.from("feedback").insert({ variant_id: parent.id, text: feedback }));
  const r = await revise(layers, await feedbackFor(supabase, adId), parent.kit.voice?.value ?? null);
  // Only Studio paints its backdrop: a composition on a flat canvas that must change its background becomes an AI-scene ad,
  // painted around a clean cut-out of the product when there is one so the scene shows beside it. What the marketer
  // asked to see behind a store photo is blurred lightly enough to recognize.
  const flat = r.repaint && layers.composition && layers.composition !== "studio" ? layers.composition : null;
  const background = { ...layers.background, prompt: r.scene, ...(flat && { look: "scene" as const, card: layers.product?.kind === "cutout" ? ("cutout" as const) : layers.background.card }) };
  const asked = r.scene !== layers.background.prompt && (background.look ?? "scene") === "scene" && background.blur === undefined && printed({ ...layers, background });
  layers = {
    ...layers,
    copy: { ...layers.copy, headline: r.headline, description: r.description, cta: r.cta },
    price: r.price,
    background: { ...background, ...(asked && { blur: ASKED_BLUR }) },
    composition: flat ? undefined : layers.composition,
    product: layers.product && { ...layers.product, scale: r.productScale },
    // A new product size replaces where the marketer put the product.
    place: flat ? undefined : layers.place && { ...layers.place, product: r.productScale === layers.product?.scale ? layers.place.product : undefined },
  };
  const summary = [...typed, ...(flat ? [`AI scene: ${COMPOSITIONS[flat].label} has a flat background`] : []), ...r.changes].join("\n");
  await track(supabase, "refined", { adId, feedback: feedback.slice(0, 200), repaint: r.repaint });
  await (!r.repaint && !relook && parent.style === "scene" && fitsScene(layers, parent.layers) ? redraw : repaint)(supabase, parent, layers, summary);
  return summary;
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
