import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { cutout, isPackshot } = await import("./photo");

describe("cutout", () => {
  it("makes the white background transparent and keeps the product opaque", async () => {
    // A 120x90 white packshot with a red product that touches the left and right edges.
    const product = await sharp({ create: { width: 120, height: 30, channels: 3, background: "#d0202a" } }).png().toBuffer();
    const photo = await sharp({ create: { width: 120, height: 90, channels: 3, background: "#ffffff" } })
      .composite([{ input: product, left: 0, top: 30 }])
      .png()
      .toBuffer();
    const { data, info } = await sharp(await cutout(photo)).raw().toBuffer({ resolveWithObject: true });
    const alpha = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];
    // trim() leaves just the product band: fully opaque inside.
    expect(info.height).toBeLessThanOrEqual(34);
    expect(alpha(60, Math.floor(info.height / 2))).toBe(255);
    expect(alpha(5, Math.floor(info.height / 2))).toBe(255);
  });
});

describe("cutout of an already transparent PNG", () => {
  it("keeps the product and its transparency, and trims to it", async () => {
    const product = await sharp({ create: { width: 40, height: 60, channels: 4, background: "#d0202a" } }).png().toBuffer();
    const photo = await sharp({ create: { width: 120, height: 120, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: product, left: 40, top: 30 }])
      .png()
      .toBuffer();
    const { data, info } = await sharp(await cutout(photo)).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([40, 60]);
    expect(data[(30 * info.width + 20) * 4 + 3]).toBe(255);
  });
});

describe("isPackshot", () => {
  it("accepts white and transparent backgrounds, rejects a dark studio photo", async () => {
    const make = (background: string | { r: number; g: number; b: number; alpha: number }) =>
      sharp({ create: { width: 50, height: 50, channels: 4, background } }).png().toBuffer();
    expect(await isPackshot(await make("#ffffff"))).toBe(true);
    expect(await isPackshot(await make({ r: 0, g: 0, b: 0, alpha: 0 }))).toBe(true);
    expect(await isPackshot(await make("#1e1e1e"))).toBe(false);
  });
});
