import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { prints } from "./prints";

vi.mock("server-only", () => ({}));

const photo = (color: string) => sharp({ create: { width: 800, height: 600, channels: 3, background: color } }).jpeg().toBuffer();

describe("prints", () => {
  it("frames a photo in its own shape, from 4:5 to square, with a soft shadow on transparency", async () => {
    const wide = await sharp(await prints([await photo("#335577")], "print")).metadata();
    const tall = await sharp(await prints([await sharp(await photo("#335577")).rotate(90).toBuffer()], "print")).metadata();
    expect(wide.hasAlpha).toBe(true);
    // Prints of 900 × 900 and 900 × 1125; the shadow reaches a little beyond each, mostly below.
    expect(wide.width! / wide.height!).toBeGreaterThan(0.9);
    expect(tall.width! / tall.height!).toBeLessThan(0.85);
  });

  it("fans up to three photos, wider than one print, and a single photo stays one print", async () => {
    const three = await Promise.all(["#335577", "#775533", "#557733", "#000000"].map(photo));
    const fan = await sharp(await prints(three, "fan")).metadata();
    expect(fan.width! / fan.height!).toBeGreaterThan(1);
    const [alone, print] = await Promise.all((["fan", "print"] as const).map(async (card) => sharp(await prints(three.slice(0, 1), card)).metadata()));
    expect([alone.width, alone.height]).toEqual([print.width, print.height]);
  });
});
