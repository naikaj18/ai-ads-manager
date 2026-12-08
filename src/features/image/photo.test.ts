import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { cutout, isPackshot, isWhole } = await import("./photo");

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

describe("cutout holes", () => {
  it("clears a large enclosed white area, like a lens, but keeps a small white detail", async () => {
    // 200x100 white photo: a dark frame (rows/cols 20-79) around a white lens, and a dark block with a 4px white dot.
    const W = 200;
    const data = Buffer.alloc(W * 100 * 3, 255);
    const dark = (x: number, y: number) => data.fill(30, (y * W + x) * 3, (y * W + x) * 3 + 3);
    for (let y = 20; y < 80; y++)
      for (let x = 20; x < 180; x++) if (x < 30 || (x >= 70 && x < 130) || x >= 170 || y < 30 || y >= 70) dark(x, y);
    for (let y = 40; y < 44; y++) for (let x = 98; x < 102; x++) data.fill(255, (y * W + x) * 3, (y * W + x) * 3 + 3);
    const { data: out, info } = await sharp(await cutout(await sharp(data, { raw: { width: W, height: 100, channels: 3 } }).png().toBuffer()))
      .raw()
      .toBuffer({ resolveWithObject: true });
    const alpha = (x: number, y: number) => out[(y * info.width + x) * 4 + 3];
    expect(alpha(30, 30)).toBe(0); // the lens, now at (50,50) minus the trimmed 20px margin
    expect(alpha(80, 22)).toBe(255); // the white dot
  });

  it("keeps the white parts of an already transparent PNG", async () => {
    const white = await sharp({ create: { width: 40, height: 20, channels: 4, background: "#ffffff" } }).png().toBuffer();
    const red = await sharp({ create: { width: 40, height: 40, channels: 4, background: "#d0202a" } }).png().toBuffer();
    const photo = await sharp({ create: { width: 100, height: 100, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } } })
      .composite([{ input: red, left: 30, top: 20 }, { input: white, left: 30, top: 60 }])
      .png()
      .toBuffer();
    const { data, info } = await sharp(await cutout(photo)).raw().toBuffer({ resolveWithObject: true });
    expect(info.height).toBe(60);
    expect(data[(50 * info.width + 20) * 4 + 3]).toBe(255);
  });
});

describe("isPackshot", () => {
  it("accepts white and transparent backgrounds, rejects a dark studio photo", async () => {
    const make = (background: string | { r: number; g: number; b: number; alpha: number }) =>
      sharp({ create: { width: 50, height: 50, channels: 4, background } }).png().toBuffer();
    expect(await isPackshot(await make("#ffffff"))).toBe(true);
    expect(await isPackshot(await make({ r: 0, g: 0, b: 0, alpha: 0 }))).toBe(true);
    expect(await isPackshot(await make("#1e1e1e"))).toBe(false);
    // A studio's light cool grey, as on The North Face's photos.
    expect(await isPackshot(await make("#dfe3e6"))).toBe(true);
  });
});

describe("isWhole", () => {
  it("accepts a product inside the photo, rejects one the photo cuts off", async () => {
    const product = await sharp({ create: { width: 40, height: 60, channels: 3, background: "#1e2a44" } }).png().toBuffer();
    const photo = (top: number) =>
      sharp({ create: { width: 100, height: 100, channels: 3, background: "#e8ebee" } }).composite([{ input: product, left: 30, top }]).png().toBuffer();
    expect(await isWhole(await photo(20))).toBe(true);
    expect(await isWhole(await photo(40))).toBe(false);
  });
});

describe("cutout shadow", () => {
  it("drops the photo's own grey shadow under the product but keeps the product", async () => {
    const { cutout } = await import("./photo");
    // 100x120 white photo: orange product rows 10-89, a neutral grey shadow fading out below it.
    const W = 100;
    const H = 120;
    const data = Buffer.alloc(W * H * 3, 255);
    for (let y = 0; y < H; y++)
      for (let x = 20; x < 80; x++) {
        const i = (y * W + x) * 3;
        if (y >= 10 && y < 90) data.set([200, 90, 20], i);
        else if (y >= 90 && y < 105) data.fill(170 + (y - 90) * 4, i, i + 3);
      }
    const out = await cutout(await sharp(data, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer());
    const { height } = await sharp(out).metadata();
    expect(height).toBeGreaterThanOrEqual(80);
    expect(height).toBeLessThanOrEqual(82);
  });
});

describe("cutout of a light grey product", () => {
  it("keeps grey the product surrounds (a fleece's lit side), where a drop shadow would never be", async () => {
    // A dark body and arm, and between them a light grey panel that reaches the white background through a gap in the arm.
    const W = 100;
    const data = Buffer.alloc(W * W * 3, 255);
    const paint = (x0: number, x1: number, y0: number, y1: number, v: number) => {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.fill(v, (y * W + x) * 3, (y * W + x) * 3 + 3);
    };
    paint(20, 80, 20, 80, 50);
    paint(60, 76, 30, 70, 200);
    paint(76, 80, 45, 55, 200);
    const { data: out, info } = await sharp(await cutout(await sharp(data, { raw: { width: W, height: W, channels: 3 } }).png().toBuffer())).raw().toBuffer({ resolveWithObject: true });
    // Trimmed to the product (1px of feathered edge around it): the middle of the grey panel is still opaque.
    expect(out[(31 * info.width + 49) * 4 + 3]).toBe(255);
  });
});
