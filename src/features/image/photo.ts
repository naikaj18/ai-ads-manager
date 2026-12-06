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

/** Background pixel of a packshot: transparent (an already cut-out PNG) or near-white. RGBA data. */
const isBg = (data: Buffer, i: number, min: number) =>
  data[i * 4 + 3] < 16 || (data[i * 4] > min && data[i * 4 + 1] > min && data[i * 4 + 2] > min);

const rgba = (buf: Buffer) => sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

/** Packshot: all four corners transparent or near-white. */
export async function isPackshot(buf: Buffer) {
  const { data, info } = await rgba(buf);
  const corners = [[2, 2], [info.width - 3, 2], [2, info.height - 3], [info.width - 3, info.height - 3]];
  return corners.every(([x, y]) => isBg(data, y * info.width + x, 235));
}

/**
 * Flood-fill background from the borders to transparent: a deterministic cut-out, so the product's own pixels are untouched.
 * Threshold 220 also removes the soft grey drop shadow (the bake-off's halo); a 1px alpha blur feathers the edge.
 * A PNG's own transparency is kept.
 */
export async function cutout(buf: Buffer) {
  const { data, info } = await rgba(buf);
  const { width: w, height: h } = info;
  const alpha = new Uint8Array(w * h).fill(255);
  const stack: number[] = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) {
    const i = stack.pop()!;
    if (alpha[i] === 0 || !isBg(data, i, 220)) continue;
    alpha[i] = 0;
    const x = i % w;
    if (x > 0) stack.push(i - 1);
    if (x < w - 1) stack.push(i + 1);
    if (i >= w) stack.push(i - w);
    if (i < w * (h - 1)) stack.push(i + w);
  }
  const mask = await sharp(Buffer.from(alpha), { raw: { width: w, height: h, channels: 1 } }).blur(1).extractChannel(0).raw().toBuffer();
  const out = Buffer.from(data);
  for (let i = 0; i < w * h; i++) out[i * 4 + 3] = Math.min(mask[i], data[i * 4 + 3]);
  return sharp(out, { raw: { width: w, height: h, channels: 4 } }).trim().png().toBuffer();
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
      const i = (y * w + x) * 4 + 3;
      if (edge < FEATHER) data[i] = Math.min(data[i], Math.round((255 * edge) / FEATHER));
    }
  return sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

/** Prefer a packshot (white or transparent background, cut out and placed in the product slot); otherwise extend a lifestyle photo; otherwise no product. */
export async function prepare(images: ProductImage[]): Promise<Prepared> {
  const photos = (await Promise.all(images.slice(0, MAX_PHOTOS).map((i) => fetchPhoto(i.src)))).filter((b) => b !== null);
  const flags = await Promise.all(photos.map((p) => isPackshot(p).catch(() => false)));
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

/**
 * Share of rows the model left as flat input grey: the bake-off's failure was bands of unpainted canvas.
 * A row counts when most of its painted pixels are near BG and flat against their neighbours, so a genuinely pale,
 * textured scene (white wall, snow) doesn't count. The product's own pixels are ignored.
 */
export async function leftoverGrey(scene: Buffer, keep: Buffer) {
  const W = 270;
  const H = 480;
  const [px, kept] = await Promise.all([
    sharp(scene).resize(W, H, { fit: "fill" }).removeAlpha().raw().toBuffer(),
    sharp(keep).resize(W, H, { fit: "fill" }).ensureAlpha().extractChannel(3).raw().toBuffer(),
  ]);
  const bg = [BG.r, BG.g, BG.b];
  const grey = (i: number) => bg.every((v, c) => Math.abs(px[i * 3 + c] - v) < 6);
  const flat = (i: number, j: number) => bg.every((_, c) => Math.abs(px[i * 3 + c] - px[j * 3 + c]) <= 2);
  let bands = 0;
  for (let y = 1; y < H - 1; y++) {
    let painted = 0;
    let unpainted = 0;
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (kept[i] > 127) continue;
      painted++;
      if (grey(i) && [i - 1, i + 1, i - W, i + W].every((j) => flat(i, j))) unpainted++;
    }
    if (painted && unpainted / painted > 0.8) bands++;
  }
  return bands / (H - 2);
}
