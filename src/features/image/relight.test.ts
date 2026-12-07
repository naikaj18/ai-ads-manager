import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { relight } = await import("./relight");

const W = 160;
const light = [220, 140, 70];
const dark = [90, 50, 30];
/** 8 px stripes from x = 20 to 140, rows 20 to 140: fine detail the relight must keep. */
const stripe = (x: number, y: number, shift: number) => (x >= 20 + shift && x < 140 + shift && y >= 20 && y < 140 ? (Math.floor((x - shift) / 8) % 2 ? dark : light) : null);

const product = () => {
  const data = Buffer.alloc(W * W * 4);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) data.set([...(stripe(x, y, 0) ?? [0, 0, 0]), stripe(x, y, 0) ? 255 : 0], (y * W + x) * 4);
  return sharp(data, { raw: { width: W, height: W, channels: 4 } }).png().toBuffer();
};
/** The model's painting: the product on a blue scene, lit from the right (its left half at half the light). */
const painting = (shift = 0) => {
  const data = Buffer.alloc(W * W * 3);
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      const px = stripe(x, y, shift);
      data.set(px ? px.map((v) => Math.round(v * (x < 80 ? 0.5 : 1))) : [30, 60, 140], (y * W + x) * 3);
    }
  return sharp(data, { raw: { width: W, height: W, channels: 3 } }).png().toBuffer();
};
const pixel = async (png: Buffer, x: number, y: number) => {
  const { data } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  return [...data.subarray((y * W + x) * 4, (y * W + x) * 4 + 3)];
};

describe("relight", () => {
  it("puts the painting's light on the product and keeps the product's own detail", async () => {
    const { png, agreement } = await relight(await product(), await painting());
    const [shadowSide, litSide] = await Promise.all([pixel(png, 32, 80), pixel(png, 128, 80)]);
    // x 32 and 128 are both light stripes: darkened on the left, as painted, not on the right.
    expect(shadowSide[0]).toBeLessThan(light[0] * 0.7);
    expect(litSide[0]).toBeGreaterThan(light[0] * 0.9);
    // The stripes stay: a dark stripe next to the light one is still darker.
    expect((await pixel(png, 40, 80))[0]).toBeLessThan(shadowSide[0] * 0.6);
    expect(agreement).toBeGreaterThan(0.85);
  });

  it("finds a product the model moved", async () => {
    const { agreement } = await relight(await product(), await painting(8));
    expect(agreement).toBeLessThan(0.7);
  });
});
