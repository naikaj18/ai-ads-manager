import "server-only";
import sharp from "sharp";
import { safeFetch } from "@/adapters/safe-fetch";

export async function fetchPhoto(src: string) {
  const res = await safeFetch(src, {}, 15_000).catch(() => null);
  if (!res?.ok || !res.headers.get("content-type")?.startsWith("image/")) return null;
  return Buffer.from(await res.arrayBuffer());
}

/** Background pixel of a packshot: transparent (an already cut-out PNG) or near-white. RGBA data. */
const isBg = (data: Buffer, i: number, min: number) =>
  data[i * 4 + 3] < 16 || (data[i * 4] > min && data[i * 4 + 1] > min && data[i * 4 + 2] > min);

/** A packshot's own drop shadow: neutral light grey. Removed only where it connects to the background. */
const isShadow = (data: Buffer, i: number) => {
  const px = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
  return Math.min(...px) > 160 && Math.max(...px) - Math.min(...px) <= 12;
};

const rgba = (buf: Buffer) => sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const preview = async (buf: Buffer) => rgba(await sharp(buf).resize({ width: 256, withoutEnlargement: true }).toBuffer());

/** Packshot: all four corners transparent, white or a light studio grey: background the cut-out removes. */
export async function isPackshot(buf: Buffer) {
  const { data, info } = await preview(buf);
  const corners = [[2, 2], [info.width - 3, 2], [2, info.height - 3], [info.width - 3, info.height - 3]];
  return corners.every(([x, y]) => isBg(data, y * info.width + x, 220));
}

/** Border pixels that may be product (anti-aliasing, a sole grazing the edge) in a photo that still shows all of it. */
const EDGE_TOUCH = 0.02;

/** The whole product is in the photo: its border is background. A model cut off at the knees can't stand in a scene. */
export async function isWhole(buf: Buffer) {
  const { data, info } = await preview(buf);
  const { width: w, height: h } = info;
  const border = [...Array(w).keys()].flatMap((x) => [x, (h - 1) * w + x]).concat([...Array(h).keys()].flatMap((y) => [y * w, y * w + w - 1]));
  return border.filter((i) => !isBg(data, i, 220) && !isShadow(data, i)).length <= EDGE_TOUCH * border.length;
}

/** Pixels 4-connected to `seeds` that pass `test`; each pixel is claimed once across calls via `seen`. */
function grow(w: number, h: number, seeds: number[], test: (i: number) => boolean, seen: Uint8Array) {
  const out: number[] = [];
  const stack = seeds;
  while (stack.length) {
    const i = stack.pop()!;
    if (seen[i] || !test(i)) continue;
    seen[i] = 1;
    out.push(i);
    const x = i % w;
    if (x > 0) stack.push(i - 1);
    if (x < w - 1) stack.push(i + 1);
    if (i >= w) stack.push(i - w);
    if (i < w * (h - 1)) stack.push(i + w);
  }
  return out;
}

/** Background showing through the product (clear lenses, a handle's gap): flat, neutral, near-pure white. */
const isHole = (data: Buffer, i: number) => isBg(data, i, 245) && Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) - Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) <= 6;
/** Smaller enclosed white areas are part of the product (a logo, a highlight). */
const MIN_HOLE = 0.005;

/**
 * Flood-fill background from the borders to transparent: a deterministic cut-out, so the product's own pixels are untouched.
 * The photo's own grey drop shadow goes too (we draw our own), and so do large enclosed areas of pure background.
 * A 1px alpha blur feathers the edge.
 */
export async function cutout(buf: Buffer) {
  const { data, info } = await rgba(buf);
  const { width: w, height: h } = info;
  const seen = new Uint8Array(w * h);
  const border: number[] = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) border.push(y * w, y * w + w - 1);
  // An already cut-out PNG keeps exactly its own transparency: filling on into white would eat a white sole or label.
  const clear = data[3] < 16;
  const cut = grow(w, h, border, (i) => (clear ? data[i * 4 + 3] < 16 : isBg(data, i, 220) || isShadow(data, i)), seen);
  for (let s = 0; s < w * h && !clear; s++) {
    if (seen[s] || !isHole(data, s)) continue;
    const hole = grow(w, h, [s], (i) => isHole(data, i), seen);
    if (hole.length >= MIN_HOLE * w * h) for (const i of hole) cut.push(i);
  }
  const alpha = new Uint8Array(w * h).fill(255);
  for (const i of cut) alpha[i] = 0;
  const mask = await sharp(Buffer.from(alpha), { raw: { width: w, height: h, channels: 1 } }).blur(1).extractChannel(0).raw().toBuffer();
  const out = Buffer.from(data);
  for (let i = 0; i < w * h; i++) out[i * 4 + 3] = Math.min(mask[i], data[i * 4 + 3]);
  return sharp(out, { raw: { width: w, height: h, channels: 4 } }).trim().png().toBuffer();
}
