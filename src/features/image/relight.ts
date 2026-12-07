import "server-only";
import sharp from "sharp";

/** Light this broad (Gaussian sigma, pixels) comes from the painting; anything finer (stitching, print, a logo) stays the store photo's. */
const BROAD = 24;
/** How far the scene may tint one channel apart from the others: a cast of light, never a new product color. */
const CAST = 0.12;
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
async function broad(rgb: Buffer, inner: Buffer, width: number, height: number) {
  const weighted = Buffer.from(rgb.map((v, i) => (inner[Math.floor(i / 3)] ? v : 0)));
  const [sum, weight] = await Promise.all([
    sharp(weighted, { raw: { width, height, channels: 3 } }).blur(BROAD).raw().toBuffer(),
    blurMask(inner, width, height, BROAD),
  ]);
  return Float32Array.from(sum, (v, i) => (v * 255) / Math.max(weight[Math.floor(i / 3)], 1));
}

/** The edge is pulled in this far (sigma, px) so the painting's own edge of the product shows: no light rim left from a white backdrop. */
const CHOKE = 1.5;
/** A painted pixel agrees with ours when, under the light found so far, no channel is further off than this. */
const AGREE = 48;

/**
 * The scene's light on the real product: the painted product's broad light over the store photo's fine detail, its
 * edge pulled in so the painted edge underneath shows. The light is read twice: the second time only where the painting agrees with the product, so scene showing where
 * the model drew it smaller doesn't light it. Agreement is the share of the product that agrees: low when the model
 * moved or redrew it.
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
  /** Per pixel and channel, how much the scene's light scales the product: its color cast held to CAST. */
  const lightOver = async (mask: Buffer) => {
    const [mine, theirs] = await Promise.all([broad(rgb, mask, width, height), broad(s, mask, width, height)]);
    const k = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const ratio = [0, 1, 2].map((c) => (theirs[i * 3 + c] + FLOOR) / (mine[i * 3 + c] + FLOOR));
      const mean = (ratio[0] + ratio[1] + ratio[2]) / 3;
      for (let c = 0; c < 3; c++) k[i * 3 + c] = mean + Math.min(CAST, Math.max(-CAST, ratio[c] - mean));
    }
    return k;
  };
  const first = await lightOver(inner);
  const agree = Buffer.from(inner.map((v, i) => (v && [0, 1, 2].every((c) => Math.abs(s[i * 3 + c] - rgb[i * 3 + c] * first[i * 3 + c]) < AGREE) ? 255 : 0)));
  const k = await lightOver(agree);
  const choked = await blurMask(alpha, width, height, CHOKE);
  const out = Buffer.from(p);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3 && alpha[i]; c++) out[i * 4 + c] = Math.min(255, Math.round(p[i * 4 + c] * Math.min(BRIGHTEST, Math.max(DIMMEST, k[i * 3 + c]))));
    out[i * 4 + 3] = Math.min(alpha[i], Math.max(0, (choked[i] - 128) * 2));
  }
  const share = (m: Buffer) => m.reduce((sum, v) => sum + (v ? 1 : 0), 0);
  return { png: await sharp(out, { raw: { width, height, channels: 4 } }).png().toBuffer(), agreement: share(agree) / Math.max(share(inner), 1) };
}
