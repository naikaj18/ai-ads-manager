import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { backdropSvg, buttonOn } from "./backdrop";
import { BACKDROPS, FRAMES, frameOf, planLayers, PODIUM, type Backdrop, type Format } from "./layers";

const kit = { colors: { value: { primary: "#2374AB", accent: "#EE575A", secondary: "#243A3E", background: "#ffffff", text: "#4a4a4a" }, source: "scraped" as const, locked: false, evidence: null } };
const copy = { headline: "Sharp boots.", description: "", cta: "Shop", scene: "" };
const on = (backdrop: Backdrop, format: Format = "interstitial") => {
  const l = planLayers(kit, copy, null, null, "plain", format);
  return { ...l, background: { ...l.background, backdrop } };
};

describe("backdropSvg", () => {
  it("draws every backdrop in every format at the frame's size, in the brand's colors", async () => {
    for (const b of Object.keys(BACKDROPS) as Backdrop[])
      for (const format of Object.keys(FRAMES) as Format[]) {
        const img = sharp(Buffer.from(backdropSvg(on(b, format))));
        const [{ width, height }, { channels }] = await Promise.all([img.metadata(), img.stats()]);
        expect([width, height]).toEqual([FRAMES[format].w, FRAMES[format].h]);
        // The brand's blue leads, in soft shapes: never a flat grey or white fill. Matte paper is warm ivory whatever the brand.
        expect(channels[2].mean > channels[0].mean).toBe(b !== "paper");
        expect(channels[1].stdev).toBeGreaterThan(8);
      }
  }, 30000);
});

describe("Matte paper", () => {
  it("is a composition's backdrop, in ivory or the solid color asked for: smooth, lighter behind the product than in the corners", async () => {
    const studio = { ...on("studio"), composition: "studio" as const, background: { ...on("studio").background, backdrop: undefined } };
    for (const canvas of [undefined, "#1b2a4a"]) {
      const img = await sharp(Buffer.from(backdropSvg({ ...studio, background: { ...studio.background, canvas } }))).png().toBuffer();
      const rows = await sharp(img).resize(1, 480, { fit: "fill" }).greyscale().raw().toBuffer();
      expect(rows.subarray(20, 460).every((v, i, mid) => i === 0 || Math.abs(v - mid[i - 1]) <= 3)).toBe(true);
      // stats() reads the whole image whatever extract() says: cut the region out first.
      const at = async (left: number, top: number) => (await sharp(await sharp(img).extract({ left, top, width: 40, height: 40 }).toBuffer()).stats()).channels;
      const [middle, corner] = [await at(520, 900), await at(0, 0)];
      expect(middle[1].mean).toBeGreaterThan(corner[1].mean);
      expect(middle[2].mean > middle[0].mean).toBe(!!canvas);
    }
  });
});

describe("crisp shapes", () => {
  it("stand a product on a podium above the button, but none under a photo card or a model running off the bottom", () => {
    const studio = { ...on("pedestal"), composition: "studio" as const };
    expect(frameOf(studio)).toMatchObject({ float: false, product: { base: Math.round(1676 - PODIUM * 1920) } });
    expect(frameOf({ ...studio, composition: undefined, background: { ...studio.background, look: "scene" as const } }).product.base).toBe(FRAMES.interstitial.product.base);
    const cutout = { path: "p", kind: "cutout" as const, scale: 1 };
    expect(backdropSvg({ ...studio, product: cutout })).toContain("<path");
    expect(backdropSvg({ ...studio, product: { ...cutout, bleed: true } })).not.toContain("<path");
    expect(backdropSvg({ ...on("block"), product: { ...cutout, kind: "card" } })).not.toContain("<path");
  });
});

describe("buttonOn", () => {
  it("keeps the brand's button unless it would vanish into the backdrop", () => {
    expect(buttonOn(on("studio")).cta).toBe("#2374AB");
    expect(buttonOn(on("bold"))).toMatchObject({ cta: "#ffffff", ctaText: "#2374AB" });
  });

  it("checks a composition's button against its own canvas, even on an AI backdrop", () => {
    const studio = { ...on("studio"), composition: "studio" as const };
    expect(buttonOn({ ...studio, background: { ...studio.background, look: "scene", color: "#f3eee6" } }).cta).toBe("#2374AB");
    expect(buttonOn({ ...studio, composition: "detail", background: { ...studio.background, color: "#2374AB" } })).toMatchObject({ cta: "#ffffff", ctaText: "#2374AB" });
  });

  it("keeps the button the marketer chose, even on a canvas of nearly its color", () => {
    const detail = { ...on("studio"), composition: "detail" as const };
    const chosen = { ...detail, background: { ...detail.background, color: "#2374AB" }, style: { ...detail.style, cta: "#1f4a6e", ctaText: "#ffffff", ownButton: true } };
    expect(buttonOn(chosen)).toMatchObject({ cta: "#1f4a6e", ctaText: "#ffffff" });
  });

  it("checks the button against a solid color the marketer asked for", () => {
    const bold = on("bold");
    expect(buttonOn({ ...bold, background: { ...bold.background, canvas: "#2374AB" } })).toMatchObject({ cta: "#ffffff", ctaText: "#2374AB" });
  });

  it("leaves AI scenes and versions made before backdrops alone", () => {
    const bold = on("bold");
    expect(buttonOn({ ...bold, background: { ...bold.background, look: "scene" } }).cta).toBe("#2374AB");
    expect(buttonOn({ ...bold, background: { ...bold.background, backdrop: undefined } }).cta).toBe("#2374AB");
  });
});
