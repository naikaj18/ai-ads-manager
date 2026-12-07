import "server-only";
import { generateText, Output } from "ai";
import sharp from "sharp";
import { z } from "zod";
import type { Db } from "@/adapters/db/server";
import type { Json } from "@/adapters/db/types";
import { MODELS } from "@/adapters/llm";
import { put } from "@/adapters/storage";
import type { ProductImage } from "@/core/catalog";
import { cutout, fetchPhoto, isPackshot } from "./photo";

/** The product photo an ad is built on: cut out of a clean shot, or (no clean shot) shown whole as a card. */
export interface Hero {
  src: string;
  kind: "cutout" | "card";
  path: string;
}

const MAX_PHOTOS = 8;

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
 * packshot and cuts it out with its original pixels. Saved once per product and reused by every ad.
 */
export async function findHero(supabase: Db, product: { id: string; workspace_id: string; images: Json }): Promise<Hero | null> {
  const images = (product.images as ProductImage[]).slice(0, MAX_PHOTOS);
  const fetched = await Promise.all(images.map(async (img) => ({ src: img.src, buf: await fetchPhoto(img.src) })));
  const photos = fetched.flatMap(({ src, buf }) => (buf ? [{ src, buf }] : []));
  if (!photos.length) return null;
  const clean = (await Promise.all(photos.map(async (p) => ((await isPackshot(p.buf).catch(() => false)) ? p : null)))).filter((p) => p !== null);
  const pool = clean.length ? clean : photos;
  const best = pool[await pickBest(pool.map((p) => p.buf)).catch(() => 0)];
  const png = clean.length
    ? await sharp(await cutout(best.buf)).resize({ width: 1000, height: 1200, fit: "inside", withoutEnlargement: true }).png().toBuffer()
    : await sharp(best.buf).resize({ width: 900, withoutEnlargement: true }).png().toBuffer();
  const hero: Hero = { src: best.src, kind: clean.length ? "cutout" : "card", path: `${product.workspace_id}/products/${product.id}/hero.png` };
  await put(supabase, hero.path, png);
  await supabase.from("products").update({ hero: hero as unknown as Json }).eq("id", product.id);
  return hero;
}
