import "server-only";
import { generateText, Output } from "ai";
import sharp from "sharp";
import { z } from "zod";
import type { Db } from "@/adapters/db/server";
import type { Json } from "@/adapters/db/types";
import { MODELS } from "@/adapters/llm";
import { put } from "@/adapters/storage";
import { galleryFormat, scrape } from "@/adapters/firecrawl";
import type { ProductImage } from "@/core/catalog";
import { cutout, fetchPhoto, isPackshot, isWhole } from "./photo";

/** The product photo an ad is built on: cut out of a clean shot, or (no clean shot) shown whole as a card. */
export interface Hero {
  src: string;
  kind: "cutout" | "card";
  path: string;
  /** Every clean photo cuts the product off at its edge (apparel on a model, cropped at the thighs). */
  bleed?: boolean;
  /** The marketer's own pick: kept as is, never found again. */
  picked?: boolean;
}

/** A saved hero the ads use as is: the marketer's pick, or a cut-out of one of the product's photos (others are found again). */
export const keeps = (hero: Hero | null, images: ProductImage[]): hero is Hero => !!hero && (!!hero.picked || (hero.kind === "cutout" && images.some((i) => i.src === hero.src)));

const MAX_PHOTOS = 8;
/** Narrower photos are listing thumbnails (stores without a product feed): too soft for an ad. */
const SHARP_WIDTH = 1000;

const fetchAll = async (srcs: string[]) =>
  (await Promise.all(srcs.slice(0, MAX_PHOTOS).map(async (src) => ({ src, buf: await fetchPhoto(src) })))).flatMap(({ src, buf }) => (buf ? [{ src, buf }] : []));

/** The full-size photos from the product's own page, when it still exists (a gone product's page shows other products). */
async function gallery(url: string) {
  const page = await scrape(url, [galleryFormat]).catch((e) => (console.error("product page failed", url, e), null));
  return page?.metadata?.statusCode === 200 ? fetchAll((page.json?.images ?? []).filter((u) => URL.canParse(u))) : [];
}

/** Index of the best ad photo among `photos`, judged by a vision model: whole product, no text, no placeholder. */
async function pickBest(photos: Buffer[]) {
  if (photos.length === 1) return 0;
  const small = await Promise.all(photos.map((p) => sharp(p).resize({ width: 384, withoutEnlargement: true }).jpeg().toBuffer()));
  const { output } = await generateText({
    model: MODELS.fast,
    output: Output.object({ schema: z.object({ best: z.number().int().describe("The photo number") }) }),
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Product photos from a store. Which one works best as the hero of an ad: the whole product clearly visible, no text, labels, badges or placeholder graphics?",
          },
          ...small.flatMap((data, i) => [{ type: "text" as const, text: `Photo ${i}:` }, { type: "file" as const, data, mediaType: "image/jpeg" }]),
        ],
      },
    ],
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(30_000),
  });
  return output.best >= 0 && output.best < photos.length ? output.best : 0;
}

/**
 * Looks at all of a product's photos (stores often put the clean shots last), prefers a white or transparent
 * packshot and cuts it out with its original pixels; or takes the one the marketer `chosen`. Saved once per product
 * and reused by every ad, unless it is only for some ads (`save` false).
 */
export async function findHero(supabase: Db, product: { id: string; workspace_id: string; images: Json; url: string | null }, chosen?: string, save = true): Promise<Hero | null> {
  let photos = await fetchAll(chosen ? [chosen] : (product.images as ProductImage[]).map((i) => i.src));
  const widths = await Promise.all(photos.map(async (p) => (await sharp(p.buf).metadata()).width ?? 0));
  // A store without a product feed lists one thumbnail: the product page's photos replace it, kept for Detail's close-ups too.
  const larger = !chosen && product.url && Math.max(0, ...widths) < SHARP_WIDTH ? await gallery(product.url) : [];
  if (larger.length) photos = larger;
  if (!photos.length) return null;
  const clean = (await Promise.all(photos.map(async (p) => ((await isPackshot(p.buf).catch(() => false)) ? p : null)))).filter((p) => p !== null);
  const whole = (await Promise.all(clean.map(async (p) => ((await isWhole(p.buf).catch(() => false)) ? p : null)))).filter((p) => p !== null);
  const pool = whole.length ? whole : clean.length ? clean : photos;
  const best = pool[await pickBest(pool.map((p) => p.buf)).catch(() => 0)];
  const png = clean.length
    ? await sharp(await cutout(best.buf)).resize({ width: 1000, height: 1200, fit: "inside", withoutEnlargement: true }).png().toBuffer()
    : await sharp(best.buf).resize({ width: 900, withoutEnlargement: true }).png().toBuffer();
  const hero: Hero = {
    src: best.src,
    kind: clean.length ? "cutout" : "card",
    bleed: clean.length > 0 && !whole.length,
    path: `${product.workspace_id}/products/${product.id}/hero-${Date.now().toString(36)}.png`,
    ...(chosen && { picked: true }),
  };
  await put(supabase, hero.path, png);
  if (save)
    await supabase
      .from("products")
      .update({ hero: hero as unknown as Json, ...(larger.length && { images: larger.map(({ src }) => ({ src })) }) })
      .eq("id", product.id);
  return hero;
}
