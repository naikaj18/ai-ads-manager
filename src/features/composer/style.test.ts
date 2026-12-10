import { describe, expect, it } from "vitest";
import { toned, type Layers, type Palettes } from "./layers";
import { lookStyle, PRESETS, styleOf, TYPOGRAPHY, withStyle } from "./style";

const ad = (over: Partial<Layers> = {}) =>
  ({
    composition: "studio",
    copy: { headline: "Warm all winter", description: "Recycled down", cta: "Shop now" },
    price: null,
    style: { heading: "Fraunces", body: "Inter", cta: "#c2410c", ctaText: "#ffffff" },
    background: { prompt: "", path: "bg", color: "#c2410c", look: "scene", palette: { primary: "#c2410c", accent: "#1e3a8a", secondary: null } },
    type: { headline: { size: 120, align: "start" } },
    place: { logo: { x: 40, y: 60, scale: 1 } },
    ...over,
  }) as unknown as Layers;

describe("withStyle", () => {
  it("gives Studio the preset's backdrop, colors, grain and type, keeping its layout and the brand's fonts", () => {
    const l = withStyle(ad(), PRESETS.luxe.style);
    expect(l.background).toMatchObject({ backdrop: "deep", grain: 0.15 });
    expect(l.background.tones).toBeUndefined();
    expect(l.type).toEqual({ headline: { size: 120, align: "start", weight: 500, tracking: 0.01, leading: 1.08 }, description: { weight: 400, tracking: 0.03 } });
    expect(l.style.heading).toBe("Fraunces");
    expect(l.place).toEqual(ad().place);
  });

  it("darkens a Detail's canvas for Midnight, and gives it back its own for a light preset", () => {
    const dark = withStyle(ad({ composition: "detail" }), PRESETS.luxe.style);
    expect(dark.background.backdrop).toBeUndefined();
    expect(dark.background.canvas).toMatch(/^#[0-9a-f]{6}$/);
    expect(withStyle(dark, PRESETS.clean.style).background.canvas).toBeUndefined();
  });

  it("turns an AI-scene ad into a drawn one", () => {
    expect(withStyle(ad({ composition: undefined }), PRESETS.bold.style).background).toMatchObject({ look: "plain", backdrop: "bold" });
  });

  it("carries one ad's fonts, chosen colors and type to another, not its sizes or layout", () => {
    const source = ad({
      style: { heading: "Playfair Display", body: "Manrope", cta: "#111111", ctaText: "#fafafa", ink: "#7a2e1f", ownButton: true },
      type: { headline: { size: 160, weight: 600, align: "center" } },
      background: { ...ad().background, backdrop: "glow", grain: 0.3 },
    });
    const l = withStyle(ad(), styleOf(source));
    expect(l.style).toEqual({ heading: "Playfair Display", body: "Manrope", cta: "#111111", ctaText: "#fafafa", ink: "#7a2e1f", ownButton: true });
    expect(l.type).toEqual({ headline: { size: 120, align: "start", weight: 600 } });
    expect(l.background).toMatchObject({ backdrop: "glow", grain: 0.3 });
  });

  it("leaves an ad as it was in its own style", () => {
    const l = ad({ type: { headline: { size: 120, align: "start", weight: 700 } }, background: { ...ad().background, look: "plain", backdrop: "aura", grain: 0.2 } });
    expect(withStyle(l, styleOf(l))).toEqual(l);
  });
});

describe("lookStyle", () => {
  it("is the preset's own style, with whatever the planner chose instead", () => {
    expect(lookStyle({ preset: "luxe" })).toEqual(PRESETS.luxe.style);
    expect(lookStyle({ preset: "luxe", colors: "photo", typography: "heavy", texture: "none" })).toEqual({ ...PRESETS.luxe.style, tones: "photo", type: TYPOGRAPHY.heavy.type, grain: 0 });
  });
});

describe("toned", () => {
  const p = { brand: { primary: "#111111", accent: null, secondary: null }, photo: { primary: "#715135", accent: "#151c28", secondary: null }, blend: { primary: "#444444", accent: null, secondary: null } } as Palettes;
  const base = ad();
  const photo = ad({ background: { ...base.background, tones: "photo" } });

  it("draws other colors in their palette, the saved colors in the saved palette, and keeps its own until palettes load", () => {
    expect(toned(photo, base, p).background.palette).toEqual(p.photo);
    expect(toned(ad({ background: { ...base.background, palette: p.photo } }), base, p).background.palette).toEqual(base.background.palette);
    expect(toned(photo, base, null).background.palette).toEqual(photo.background.palette);
  });
});
