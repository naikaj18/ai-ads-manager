import "server-only";
import sharp from "sharp";

/**
 * Light this broad (Gaussian sigma, share of the product's smaller side) comes from the painting; anything finer stays
 * the store photo's: stitching, print, and the folds a model repaints its own way on fabric.
 */
const BROAD = 0.12;
/** Light this fine (sigma, pixels) says whether the painting lines up with the product: a moved one doesn't. */
const FINE = 24;
/** How far the scene may tint one channel apart from the others, one cast for the whole product: never a new color, never patches. */
const CAST = 0.08;
/** How far the scene's light may darken or brighten the product: a backlit shoe still shows its color and sole. */
const DIMMEST = 0.6;
const BRIGHTEST = 1.5;
/** Added to both sides of each ratio, so noise on a near-black product doesn't become a large change. */
const FLOOR = 10;
/** The light is read this far inside the product's edge (sigma, pixels): there the painting's own copy may not line up. */
const EDGE = 3;

/** sharp returns a blurred one-channel image as three: keep one. */
const blurMask = (mask: Buffer, width: number, height: number, sigma: number) =>
  sharp(mask, { raw: { width, height, channels: 1 } }).blur(sigma).extractChannel(0).raw().toBuffer();

/** Each channel blurred over the product's inner pixels only, so the scene around it never bleeds in. */
async function broad(rgb: Buffer, inner: Buffer, width: number, height: number, sigma: number) {
  const weighted = Buffer.from(rgb.map((v, i) => (inner[Math.floor(i / 3)] ? v : 0)));
  const [sum, weight] = await Promise.all([
    sharp(weighted, { raw: { width, height, channels: 3 } }).blur(sigma).raw().toBuffer(),
    blurMask(inner, width, height, sigma),
  ]);
  return Float32Array.from(sum, (v, i) => (v * 255) / Math.max(weight[Math.floor(i / 3)], 1));
}

/** The edge is pulled in this far (sigma, px) so the painting's own edge of the product shows: no light rim left from a white backdrop. */
const CHOKE = 1.5;
/** A painted pixel agrees with ours when, under its fine light, no channel is further off than this. */
const AGREE = 48;

/**
 * The scene's light on the real product: the painted product's broad light over the store photo's fine detail, its
 * edge pulled in so the painted edge underneath shows. The light is read only where the painting agrees with the
 * product under its fine light, so scene showing where the model drew it smaller doesn't light it. Agreement is the
 * share of the product that agrees: low when the model moved or redrew it.
 */
export async function relight(product: Buffer, painted: Buffer) {
  const { data: p, info } = await sharp(product).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const n = width * height;
  const s = await sharp(painted).resize(width, height, { fit: "fill" }).removeAlpha().raw().toBuffer();
  const rgb = Buffer.alloc(n * 3);
  const alpha = Buffer.alloc(n);
  for (let i = 0; i < n; i++) {
    rgb.set(p.subarray(i * 4, i * 4 + 3), i * 3);
    alpha[i] = p[i * 4 + 3];
  }
  const inner = Buffer.from((await blurMask(alpha, width, height, EDGE)).map((v) => (v >= 250 ? 255 : 0)));
  /** Per pixel and channel, how much the painting's light at this breadth scales the product. */
  const ratio = async (mask: Buffer, sigma: number) => {
    const [mine, theirs] = await Promise.all([broad(rgb, mask, width, height, sigma), broad(s, mask, width, height, sigma)]);
    return Float32Array.from(mine, (v, i) => (theirs[i] + FLOOR) / (v + FLOOR));
  };
  const fine = await ratio(inner, FINE);
  const agrees = (i: number) => {
    const mean = (fine[i * 3] + fine[i * 3 + 1] + fine[i * 3 + 2]) / 3;
    return [0, 1, 2].every((c) => Math.abs(s[i * 3 + c] - rgb[i * 3 + c] * (mean + Math.min(CAST, Math.max(-CAST, fine[i * 3 + c] - mean)))) < AGREE);
  };
  const agree = Buffer.from(inner.map((v, i) => (v && agrees(i) ? 255 : 0)));
  // The light that goes on: its brightness per pixel, from where the painting agrees; its color cast one for the whole product.
  const coarse = await ratio(agree, BROAD * Math.min(width, height));
  const total = [0, 1, 2, 3, 4, 5].map((j) => (j < 3 ? s : rgb).reduce((sum, v, i) => sum + (i % 3 === j % 3 && agree[Math.floor(i / 3)] ? v : 0), FLOOR));
  const tint = [0, 1, 2].map((c) => total[c] / total[c + 3]);
  const cast = tint.map((t) => Math.min(CAST, Math.max(-CAST, (3 * t) / (tint[0] + tint[1] + tint[2]) - 1)));
  const k = Float32Array.from(coarse, (_, i) => ((coarse[i - (i % 3)] + coarse[i - (i % 3) + 1] + coarse[i - (i % 3) + 2]) / 3) * (1 + cast[i % 3]));
  const choked = await blurMask(alpha, width, height, CHOKE);
  const out = Buffer.from(p);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3 && alpha[i]; c++) out[i * 4 + c] = Math.min(255, Math.round(p[i * 4 + c] * Math.min(BRIGHTEST, Math.max(DIMMEST, k[i * 3 + c]))));
    out[i * 4 + 3] = Math.min(alpha[i], Math.max(0, (choked[i] - 128) * 2));
  }
  const share = (m: Buffer) => m.reduce((sum, v) => sum + (v ? 1 : 0), 0);
  return { png: await sharp(out, { raw: { width, height, channels: 4 } }).png().toBuffer(), agreement: share(agree) / Math.max(share(inner), 1) };
}
