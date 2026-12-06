import "server-only";
import sharp, { type OverlayOptions } from "sharp";
import { safeFetch } from "@/adapters/safe-fetch";
import type { ProductImage } from "@/core/catalog";
import { CANVAS, SLOTS } from "@/core/safe-zones";

/** Grey the model is asked to paint over. Also how we detect a lazy model that left bands of it. */
export const BG = { r: 236, g: 236, b: 236 };
const MAX_PHOTOS = 4;

/** `canvas` goes to the image model; `keep` holds the original product pixels, pasted back over its output. */
export interface Prepared {
  kind: "packshot" | "lifestyle" | "none";
  canvas: Buffer;
  keep: Buffer;
  /** The source photo, for the critic. */
  photo: Buffer | null;
}

const layer = (background: { r: number; g: number; b: number; alpha: number }) =>
  sharp({ create: { width: CANVAS.w, height: CANVAS.h, channels: 4, background } });

async function fetchPhoto(src: string) {
  const res = await safeFetch(src, {}, 15_000).catch(() => null);
  if (!res?.ok || !res.headers.get("content-type")?.startsWith("image/")) return null;
  return Buffer.from(await res.arrayBuffer());
}

/** White packshot: all four corners near-white. */
async function isWhiteBg(buf: Buffer) {
  const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = (x: number, y: number) => data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3);
  const corners = [[2, 2], [info.width - 3, 2], [2, info.height - 3], [info.width - 3, info.height - 3]];
  return corners.every(([x, y]) => [...px(x, y)].every((v) => v > 235));
}

/**
 * Flood-fill near-white from the borders to transparent: a deterministic cut-out, so the product's own pixels are untouched.
 * Threshold 220 also removes the soft grey drop shadow (the bake-off's halo); a 1px alpha blur feathers the edge.
 */
export async function cutout(buf: Buffer) {
  const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const alpha = new Uint8Array(w * h).fill(255);
  const white = (i: number) => data[i * 3] > 220 && data[i * 3 + 1] > 220 && data[i * 3 + 2] > 220;
  const stack: number[] = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) {
    const i = stack.pop()!;
    if (alpha[i] === 0 || !white(i)) continue;
    alpha[i] = 0;
    const x = i % w;
    if (x > 0) stack.push(i - 1);
    if (x < w - 1) stack.push(i + 1);
    if (i >= w) stack.push(i - w);
    if (i < w * (h - 1)) stack.push(i + w);
  }
  const mask = await sharp(Buffer.from(alpha), { raw: { width: w, height: h, channels: 1 } }).blur(1).extractChannel(0).raw().toBuffer();
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data.copy(rgba, i * 4, i * 3, i * 3 + 3);
    rgba[i * 4 + 3] = mask[i];
  }
  return sharp(rgba, { raw: { width: w, height: h, channels: 4 } }).trim().png().toBuffer();
}

/** Lifestyle photo kept as-is inside the product slot, all four edges feathered so the extended scene blends in. */
async function lifestyleLayer(buf: Buffer) {
  const { data, info } = await sharp(buf)
    .resize(SLOTS.product.w, SLOTS.product.h, { fit: "inside" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const FEATHER = 24;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
      if (edge < FEATHER) data[(y * w + x) * 4 + 3] = Math.round((255 * edge) / FEATHER);
    }
  return sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

/** Prefer a white packshot (cut out and placed in the product slot); otherwise extend a lifestyle photo; otherwise no product. */
export async function prepare(images: ProductImage[]): Promise<Prepared> {
  const photos = (await Promise.all(images.slice(0, MAX_PHOTOS).map((i) => fetchPhoto(i.src)))).filter((b) => b !== null);
  const flags = await Promise.all(photos.map((p) => isWhiteBg(p).catch(() => false)));
  const grey = layer({ ...BG, alpha: 1 });
  const clear = layer({ r: 0, g: 0, b: 0, alpha: 0 });
  const packshot = photos[flags.indexOf(true)];
  const lifestyle = photos[flags.indexOf(false)];
  const product = packshot
    ? await sharp(await cutout(packshot)).resize(SLOTS.product.w, SLOTS.product.h, { fit: "inside" }).toBuffer()
    : lifestyle && (await lifestyleLayer(lifestyle));
  let part: OverlayOptions | null = null;
  if (product) {
    const { width = 0, height = 0 } = await sharp(product).metadata();
    const slot = SLOTS.product;
    part = { input: product, left: slot.x + Math.round((slot.w - width) / 2), top: slot.y + Math.round((slot.h - height) / 2) };
  }
  const kind = packshot ? "packshot" : lifestyle ? "lifestyle" : "none";
  return {
    kind,
    photo: packshot ?? lifestyle ?? null,
    canvas: await grey.clone().composite(part ? [part] : []).png().toBuffer(),
    keep: await clear.clone().composite(part ? [part] : []).png().toBuffer(),
  };
}

/** Paste the original product pixels back over the model's scene: the product can never be redrawn. */
export const pasteBack = async (scene: Buffer, keep: Buffer) =>
  sharp(scene).resize(CANVAS.w, CANVAS.h, { fit: "fill" }).composite([{ input: keep }]).png().toBuffer();

/** Studio style: the brand's background color instead of a generated scene. Exact pixels, no AI. */
export const studio = async (keep: Buffer, background: string) =>
  sharp({ create: { width: CANVAS.w, height: CANVAS.h, channels: 4, background } }).composite([{ input: keep }]).png().toBuffer();

/** Share of the model-painted area still showing the flat input grey: the model skipped part of the scene (bake-off: blurry bands). */
export async function leftoverGrey(scene: Buffer, keep: Buffer) {
  const small = (b: Buffer) => sharp(b).resize(108, 192, { fit: "fill" }).ensureAlpha().raw().toBuffer();
  const [px, kept] = await Promise.all([small(scene), small(keep)]);
  let painted = 0;
  let grey = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (kept[i + 3] > 127) continue;
    painted++;
    if (Math.abs(px[i] - BG.r) < 7 && Math.abs(px[i + 1] - BG.g) < 7 && Math.abs(px[i + 2] - BG.b) < 7) grey++;
  }
  return painted ? grey / painted : 0;
}
