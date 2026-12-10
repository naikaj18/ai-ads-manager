import { mainOf } from "./backdrop";
import type { Backdrop, Layers, TextLayer, TextStyle, Tones } from "./layers";

/** How a text layer is set, apart from its size and alignment, which belong to the layout. */
export type Treatment = Pick<TextStyle, "weight" | "leading" | "tracking" | "ink">;

/** What makes an ad look the way it does, apart from its layout and words: carried from one ad to others, kept as presets. */
export interface AdStyle {
  backdrop?: Backdrop;
  tones?: Tones;
  /** A solid color in place of the backdrop. */
  canvas?: string;
  /** Film grain over the background, 0 to 1. */
  grain?: number;
  fonts?: { heading: string; body: string };
  colors?: Partial<Pick<Layers["style"], "ink" | "cta" | "ctaText">>;
  /** Unset fields are the defaults: a style decides the whole treatment. */
  type?: Partial<Record<TextLayer, Treatment>>;
}

export type Typography = "brand" | "heavy" | "refined" | "editorial" | "strong";
/** Ways to set the brand's fonts: weight, line height and letter spacing, never the size the layout chose. */
export const TYPOGRAPHY: Record<Typography, { label: string; type: NonNullable<AdStyle["type"]> }> = {
  brand: { label: "Brand default", type: {} },
  heavy: { label: "Heavy & tight", type: { headline: { weight: 900, tracking: -0.03, leading: 0.95 } } },
  refined: { label: "Refined", type: { headline: { weight: 500, tracking: 0.01, leading: 1.08 }, description: { weight: 400, tracking: 0.03 } } },
  editorial: { label: "Editorial", type: { headline: { weight: 600, tracking: -0.01, leading: 1.05 }, description: { weight: 500 } } },
  strong: { label: "Strong", type: { headline: { weight: 700, tracking: 0.01 } } },
};

export type Texture = "none" | "fine" | "film";
export const TEXTURES: Record<Texture, { label: string; grain: number }> = { none: { label: "None", grain: 0 }, fine: { label: "Fine grain", grain: 0.15 }, film: { label: "Film grain", grain: 0.4 } };

export type Preset = "clean" | "luxe" | "bold" | "editorial" | "glow" | "spotlight" | "playful" | "gallery";
const preset = (backdrop: Backdrop, tones: Tones, texture: Texture, typography: Typography): AdStyle => ({ backdrop, tones, grain: TEXTURES[texture].grain, type: TYPOGRAPHY[typography].type });
/** Looks drawn in code, in the brand's own fonts and colors: each sets a backdrop and its light, its colors, a texture and how the type is set. */
export const PRESETS: Record<Preset, { label: string; hint: string; style: AdStyle }> = {
  clean: { label: "Clean studio", hint: "Soft light, brand tint", style: preset("studio", "brand", "none", "brand") },
  luxe: { label: "Dark luxury", hint: "Midnight, refined type", style: preset("deep", "brand", "fine", "refined") },
  bold: { label: "Bold brand", hint: "All brand color, heavy type", style: preset("bold", "brand", "none", "heavy") },
  editorial: { label: "Matte editorial", hint: "Ivory paper, film grain", style: preset("paper", "brand", "film", "editorial") },
  glow: { label: "Soft glow", hint: "Light behind the product", style: preset("glow", "blend", "fine", "strong") },
  spotlight: { label: "Spotlight", hint: "A beam on a dark stage", style: preset("spot", "brand", "film", "strong") },
  playful: { label: "Playful color", hint: "The product's own colors", style: preset("aura", "photo", "none", "heavy") },
  gallery: { label: "Gallery pedestal", hint: "On a podium, calm type", style: preset("pedestal", "blend", "fine", "editorial") },
};

/** The campaign's art direction: the planner's, or the marketer's choice of look, which then takes that look's own settings. */
export interface Look {
  preset: Preset;
  colors?: Tones;
  typography?: Typography;
  texture?: Texture;
  mood?: string;
  why?: string;
}
export const lookStyle = (k: Look): AdStyle => ({
  ...PRESETS[k.preset].style,
  ...(k.colors && { tones: k.colors }),
  ...(k.typography && { type: TYPOGRAPHY[k.typography].type }),
  ...(k.texture && { grain: TEXTURES[k.texture].grain }),
});

/** Backdrops whose color is the look: Detail, Poster and Editorial take it as their canvas; with others they keep their own. */
const FIELD: Backdrop[] = ["deep", "spot", "bold"];
const TEXT: TextLayer[] = ["headline", "description"];
const defined = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
/** Studio, and ads made before compositions, draw a backdrop; the other compositions lay out a canvas of their own. */
const drawsBackdrop = (l: Layers) => !l.composition || l.composition === "studio";

/** An ad's style as the marketer sees it: only colors they chose, a backdrop only where one is drawn. */
export function styleOf(l: Layers): AdStyle {
  const draws = l.composition === "studio" || (!l.composition && l.background.look === "plain");
  return defined({
    backdrop: draws ? (l.background.backdrop ?? (l.composition ? "paper" : "studio")) : undefined,
    tones: draws ? (l.background.tones ?? "brand") : undefined,
    canvas: l.background.canvas,
    grain: l.background.grain ?? 0,
    fonts: { heading: l.style.heading, body: l.style.body },
    colors: defined({ ink: l.style.ink, ...(l.style.ownButton && { cta: l.style.cta, ctaText: l.style.ctaText }) }),
    type: Object.fromEntries(TEXT.map((k) => [k, defined({ weight: l.type?.[k]?.weight, leading: l.type?.[k]?.leading, tracking: l.type?.[k]?.tracking, ink: l.type?.[k]?.ink })])),
  });
}

/**
 * An ad in another style, its layout and words kept. Studio takes the backdrop; Detail, Poster and Editorial keep their
 * canvas unless the style's color is its look (a solid color, Midnight, Spotlight, Bold). An ad's own colors and fonts
 * stay unless the style has some.
 */
export function withStyle(l: Layers, s: AdStyle): Layers {
  const field = s.canvas ?? (s.backdrop && FIELD.includes(s.backdrop) ? mainOf({ ...l, composition: undefined, background: { ...l.background, backdrop: s.backdrop, canvas: undefined } }) : undefined);
  const background =
    s.backdrop === undefined && s.canvas === undefined
      ? l.background
      : drawsBackdrop(l)
        ? { ...l.background, look: l.composition ? l.background.look : ("plain" as const), backdrop: s.backdrop ?? l.background.backdrop, tones: s.tones === "brand" ? undefined : (s.tones ?? l.background.tones), canvas: s.canvas }
        : { ...l.background, canvas: field };
  const type = defined(Object.fromEntries(TEXT.map((k) => [k, defined({ size: l.type?.[k]?.size, align: l.type?.[k]?.align, ...s.type?.[k] })]).filter(([, t]) => Object.keys(t).length)));
  return {
    ...l,
    background: defined({ ...background, grain: s.grain ?? l.background.grain }),
    style: { ...l.style, ...s.fonts, ...s.colors, ...((s.colors?.cta || s.colors?.ctaText) && { ownButton: true }) },
    type: s.type ? (Object.keys(type).length ? type : undefined) : l.type,
  };
}
