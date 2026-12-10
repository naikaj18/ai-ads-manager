import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { oneInk, tint, untile } from "./logo";

vi.mock("server-only", () => ({}));

const png = (svg: string) => sharp(Buffer.from(svg)).png().toBuffer();
const pixel = async (img: Buffer, x: number, y: number) => {
  const { data, info } = await sharp(img).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)];
};

describe("logo", () => {
  it("makes a white tile transparent, keeps the ink, opens the gaps inside it and trims to the mark", async () => {
    // An app icon: a black ring (a letter O) on a white tile.
    const icon = await png(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#fff"/><circle cx="60" cy="60" r="30" fill="none" stroke="#000" stroke-width="12"/></svg>`);
    const out = await untile(icon);
    const { width, height } = await sharp(out).metadata();
    expect(width).toBeLessThan(80);
    expect(height).toBeLessThan(80);
    const centre = await pixel(out, Math.floor(width! / 2), Math.floor(height! / 2));
    expect(centre[3]).toBe(0);
    const ring = await pixel(out, 3, Math.floor(height! / 2));
    expect(ring.slice(0, 3).every((v) => v < 30) && ring[3] > 220).toBe(true);
  });

  it("leaves a logo that isn't on a plain tile as it is: a transparent one, or a brand-color badge", async () => {
    const clear = await png(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><text x="4" y="30" font-size="28">Ab</text></svg>`);
    const badge = await png(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#c8102e"/><rect x="20" y="10" width="40" height="20" fill="#fff"/></svg>`);
    expect(await untile(clear)).toBe(clear);
    expect(await untile(badge)).toBe(badge);
  });

  it("tells a one-ink logo from a colorful one, and redraws one ink in another color", async () => {
    const mark = await png(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect x="10" y="10" width="60" height="20" fill="#111"/></svg>`);
    const two = await png(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect x="0" y="0" width="40" height="40" fill="#c8102e"/><rect x="40" y="0" width="40" height="40" fill="#0033a0"/></svg>`);
    expect(await oneInk(mark)).toBe(true);
    expect(await oneInk(two)).toBe(false);
    const white = await tint(mark, "#ffffff");
    expect(await pixel(white, 40, 20)).toEqual([255, 255, 255, 255]);
    expect((await pixel(white, 2, 2))[3]).toBe(0);
  });
});
