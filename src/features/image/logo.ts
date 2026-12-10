import "server-only";
import sharp from "sharp";

const rgba = (png: Buffer) => sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

/**
 * A logo saved on a plain white or black tile (an app icon) with the tile made transparent and its colors kept, as
 * GIMP's color-to-alpha does: anti-aliased edges keep their ink, the gaps inside letters open too. Anything else as is.
 */
export async function untile(png: Buffer) {
  const { data, info } = await rgba(png);
  const { width: w, height: h } = info;
  const bg = [data[0], data[1], data[2]];
  const border = [...Array(w).keys()].flatMap((x) => [x, (h - 1) * w + x]).concat([...Array(h).keys()].flatMap((y) => [y * w, y * w + w - 1]));
  const plain = bg.every((v) => v > 230) || bg.every((v) => v < 25);
  if (!plain || !border.every((p) => data[p * 4 + 3] > 250 && bg.every((v, c) => Math.abs(data[p * 4 + c] - v) < 12))) return png;
  const out = Buffer.from(data);
  for (let i = 0; i < data.length; i += 4) {
    const a = Math.max(...bg.map((v, c) => (data[i + c] > v ? (data[i + c] - v) / (255 - v || 1) : (v - data[i + c]) / (v || 1))));
    bg.forEach((v, c) => (out[i + c] = a ? Math.round(v + (data[i + c] - v) / a) : 0));
    out[i + 3] = Math.round(a * data[i + 3]);
  }
  return sharp(out, { raw: { width: w, height: h, channels: 4 } }).trim().png().toBuffer();
}

/** A logo in one ink (a wordmark, a mark): it can be drawn in whatever color reads on the ad, like the brand's name. */
export async function oneInk(png: Buffer) {
  const { data } = await rgba(png);
  const inks: number[][] = [];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 128) inks.push([data[i], data[i + 1], data[i + 2]]);
  const mean = [0, 1, 2].map((c) => inks.reduce((sum, p) => sum + p[c], 0) / inks.length);
  return inks.length > 0 && inks.filter((p) => Math.hypot(...p.map((v, c) => v - mean[c])) > 60).length <= 0.03 * inks.length;
}

/** The logo's shape in one color. */
export async function tint(png: Buffer, ink: string) {
  const { width = 1, height = 1 } = await sharp(png).metadata();
  const alpha = await sharp(png).ensureAlpha().extractChannel(3).raw().toBuffer();
  return sharp({ create: { width, height, channels: 3, background: ink } })
    .joinChannel(alpha, { raw: { width, height, channels: 1 } })
    .png()
    .toBuffer();
}
