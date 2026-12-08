import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/features/brief", () => ({ clean: (s: string) => s }));
const { banded, detailCrop } = await import("./composition");

describe("detailCrop", () => {
  const photo = { width: 1024, height: 1024 };

  it("grows the picked region to the band's shape around its own center", () => {
    const c = detailCrop({ left: 400, top: 300, width: 200, height: 400 }, photo, 1.2);
    expect(c.width / c.height).toBeCloseTo(1.2, 1);
    expect(c.height).toBe(400);
    expect(c.left + c.width / 2).toBeCloseTo(500, 0);
  });

  it("stays inside the photo, and never outgrows it", () => {
    for (const r of [{ left: 0, top: 0, width: 50, height: 50 }, { left: 1000, top: 1000, width: 24, height: 24 }, { left: 0, top: 0, width: 1024, height: 1024 }]) {
      const c = detailCrop(r, photo, 1080 / 920);
      expect(c.left).toBeGreaterThanOrEqual(0);
      expect(c.top).toBeGreaterThanOrEqual(0);
      expect(c.left + c.width).toBeLessThanOrEqual(photo.width);
      expect(c.top + c.height).toBeLessThanOrEqual(photo.height);
    }
  });
});

describe("banded", () => {
  it("rejects a backdrop painted as flat panels, accepts a smooth sweep", async () => {
    const svg = (body: string) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920">${body}</svg>`)).png().toBuffer();
    const panels = await svg(`<rect width="1080" height="1920" fill="#efe9df"/><rect y="640" width="1080" height="800" fill="#e2d6c4"/>`);
    const sweep = await svg(`<defs><linearGradient id="g" x2="0" y2="1"><stop offset="0" stop-color="#f4efe6"/><stop offset="1" stop-color="#e4d9c8"/></linearGradient></defs><rect width="1080" height="1920" fill="url(#g)"/>`);
    expect(await banded(panels)).toBe(true);
    expect(await banded(sweep)).toBe(false);
  });
});
