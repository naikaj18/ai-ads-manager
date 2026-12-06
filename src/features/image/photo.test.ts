import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { cutout } = await import("./photo");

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
