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

/** Packshot: all four corners transparent or near-white. */
export async function isPackshot(buf: Buffer) {
  const { data, info } = await rgba(buf);
  const corners = [[2, 2], [info.width - 3, 2], [2, info.height - 3], [info.width - 3, info.height - 3]];
  return corners.every(([x, y]) => isBg(data, y * info.width + x, 235));
}

/**
 * Flood-fill background from the borders to transparent: a deterministic cut-out, so the product's own pixels are untouched.
 * The photo's own grey drop shadow goes too (we draw our own); a 1px alpha blur feathers the edge.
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
    if (alpha[i] === 0 || !(isBg(data, i, 220) || isShadow(data, i))) continue;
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
