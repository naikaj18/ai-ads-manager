import { readableOn } from "@/core/color";
import type { Colors, Kit } from "@/core/kit";
import { same } from "@/core/same";

/** Space between the last line of copy and the top of the product. */
export const TEXT_GAP = 40;
/**
 * Default blur of the scene (Gaussian sigma, frame pixels): behind a framed photo (atmosphere), behind a model running off
 * the bottom (a portrait's depth of field), and beyond a product standing in the scene (the ground it stands on stays sharp).
 */
export const CARD_BLUR = 24;
export const PORTRAIT_BLUR = 10;
export const SCENE_BLUR = 12;
/** Behind the store's photo once the marketer asked for something in the scene: light enough to recognize it. */
export const ASKED_BLUR = 6;
export const MAX_BLUR = 30;
/** Inside this share of the focus ellipse the scene is fully sharp; it blurs out toward the edge. */
export const FOCUS_SHARP = 0.45;

/** Where the ad runs. */
export type Format = "interstitial" | "story" | "feed" | "landscape";

/** One format's canvas and layout. */
export interface Frame {
  label: string;
  hint: string;
  w: number;
  h: number;
  /** The image model paints at this aspect ratio and height; the frame is the vertical middle (landscape is painted 16:9). */
  paint: { ratio: "9:16" | "4:5" | "16:9"; h: number; shape: string };
  /** Copy above a centered product (stack), or on the left beside it (side). */
  layout: "stack" | "side";
  margin: number;
  textTop: number;
  textW: number;
  /** Headline sizes, largest first, and the most height the headline may take. */
  sizes: number[];
  maxHeadline: number;
  body: number;
  logo: { top: number; h: number };
  /** The product stands on base, centered on cx, at most maxW wide; its top stays below the copy, or below top when set. */
  product: { cx: number; base: number; maxW: number; top: number | null };
  /** Price tag and button: stacked from top, or side by side (row) in a short frame. */
  cta: { top: number; h: number; font: number; row: boolean };
  /** Bands the app's own UI covers, kept clear. */
  safe?: { top: number; bottom: number };
  /** A composition's alignment: copy and button centered, or both on the left margin. Missing: copy left, button centered. */
  align?: "center" | "start";
  /** Where a composition's prepared photo goes (Detail's band, Editorial's frame): it is cut to fill this box exactly. */
  photo?: Box;
  /** A composition's copy is centered in this span of rows, between its photo or product and the logo or button row. */
  copyArea?: [number, number];
  /** Studio: the product floats centered between the copy and the button row, a soft shadow beneath it, instead of standing on the base. */
  float?: boolean;
  /** Poster: the headline alone, no description. */
  headlineOnly?: boolean;
}

const INTERSTITIAL: Frame = {
  label: "Interstitial 9:16",
  hint: "Full screen in an app",
  w: 1080,
  h: 1920,
  paint: { ratio: "9:16", h: 1920, shape: "vertical 9:16" },
  layout: "stack",
  margin: 72,
  textTop: 200,
  textW: 936,
  sizes: [128, 112, 98, 86, 76],
  maxHeadline: 280,
  body: 42,
  logo: { top: 64, h: 64 },
  product: { cx: 540, base: 1490, maxW: 760, top: null },
  cta: { top: 1580, h: 116, font: 46, row: false },
};

/** The top-right corner of every format stays clear for a close button. */
export const FRAMES: Record<Format, Frame> = {
  interstitial: INTERSTITIAL,
  // Stories: the app's own UI covers the top ~250 px and the bottom ~340 px.
  story: {
    ...INTERSTITIAL,
    label: "Story 9:16",
    hint: "Instagram, TikTok: UI areas kept clear",
    safe: { top: 250, bottom: 340 },
    textTop: 390,
    sizes: [112, 98, 86, 76],
    maxHeadline: 240,
    logo: { top: 280, h: 60 },
    product: { ...INTERSTITIAL.product, base: 1300 },
    cta: { ...INTERSTITIAL.cta, top: 1350 },
  },
  feed: {
    label: "Feed 4:5",
    hint: "Instagram and Facebook feed",
    w: 1080,
    h: 1350,
    paint: { ratio: "4:5", h: 1350, shape: "portrait 4:5" },
    layout: "stack",
    margin: 64,
    textTop: 130,
    textW: 952,
    sizes: [96, 86, 76, 64],
    maxHeadline: 200,
    body: 34,
    logo: { top: 48, h: 52 },
    product: { cx: 540, base: 1120, maxW: 640, top: null },
    cta: { top: 1180, h: 100, font: 40, row: true },
  },
  landscape: {
    label: "Landscape 1.91:1",
    hint: "Link ads and display",
    w: 1200,
    h: 628,
    paint: { ratio: "16:9", h: 686, shape: "landscape 16:9" },
    layout: "side",
    margin: 56,
    textTop: 120,
    textW: 540,
    sizes: [64, 56, 50, 44],
    maxHeadline: 150,
    body: 26,
    logo: { top: 36, h: 44 },
    product: { cx: 910, base: 586, maxW: 500, top: 46 },
    cta: { top: 500, h: 76, font: 30, row: true },
  },
};

/**
 * The first batch: one message shown three ways, 9:16. Studio: the whole product on a light canvas, copy centered above.
 * Detail: the store's own close-up in a full-width band on a brand-color field. Poster, when the store has no close-up:
 * the headline set large on the brand color, the whole store photo small in an inset. Editorial: the intact store photo
 * framed on a warm neutral, everything on one left edge. Spotlight: the middle ad before Poster, kept for ads made then.
 */
export type Composition = "studio" | "detail" | "poster" | "editorial" | "spotlight";
export const COMPOSITIONS: Record<Composition, { label: string; hint: string }> = {
  studio: { label: "Studio", hint: "The whole product on a studio canvas" },
  detail: { label: "Detail", hint: "A close look at how it's made" },
  poster: { label: "Poster", hint: "The headline, set large" },
  editorial: { label: "Editorial", hint: "The store's photo, framed" },
  spotlight: { label: "Spotlight", hint: "The whole product, up close" },
};
export const COMPOSITION_ORDER: Composition[] = ["studio", "detail", "editorial"];

/** Price and button side by side near the bottom. */
const ROW = { ...INTERSTITIAL.cta, top: 1732, row: true };
/** Copy below a photo or product keeps to a smaller headline, so it never reaches the button row. */
const BELOW = { sizes: [112, 98, 86, 76], maxHeadline: 230 };
const COMPOSED: Record<Composition, Partial<Frame>> = {
  studio: { align: "center", float: true, cta: ROW, product: { cx: 540, base: 1676, maxW: 936, top: null } },
  detail: { ...BELOW, align: "start", cta: ROW, photo: { left: 0, top: 740, width: 1080, height: 920 }, copyArea: [168, 700] },
  // A clean shot stands cut out below the headline; any other photo is framed there, whole.
  poster: { align: "start", cta: ROW, sizes: [216, 192, 168, 148, 128], maxHeadline: 650, headlineOnly: true, photo: { left: 408, top: 820, width: 600, height: 840 }, product: { cx: 580, base: 1676, maxW: 900, top: 800 }, copyArea: [176, 760] },
  editorial: { ...BELOW, align: "start", cta: ROW, photo: { left: 72, top: 176, width: 936, height: 940 }, copyArea: [1156, 1692] },
  spotlight: { ...BELOW, align: "start", cta: ROW, product: { cx: 540, base: 1176, maxW: 936, top: 176 }, copyArea: [1216, 1692] },
};

/** How far a product on a pedestal is raised, as a share of the frame's height: the podium fits between it and the button. */
export const PODIUM = 0.06;

/**
 * A composition is drawn in its own 9:16 layout; any other ad in its format's. On a drawn pedestal the product stands,
 * raised onto the podium.
 */
export function frameOf(l: Pick<Layers, "format" | "composition"> & { background?: Pick<Layers["background"], "backdrop" | "look"> }): Frame {
  const f = l.composition ? { ...INTERSTITIAL, ...COMPOSED[l.composition] } : FRAMES[l.format ?? "interstitial"];
  const podium = l.background?.backdrop === "pedestal" && (l.composition === "studio" || (!l.composition && l.background.look === "plain"));
  return podium ? { ...f, float: false, product: { ...f.product, base: Math.round(f.product.base - PODIUM * f.h) } } : f;
}

/** How layer 1 is made: painted by AI, or drawn from the brand's colors. Versions made before also have "photo": the store's photo as the backdrop. */
export type Look = "scene" | "plain";
export const LOOKS: Record<Look, { label: string; hint: string }> = {
  scene: { label: "AI scene", hint: "Painted for your product" },
  plain: { label: "Brand color", hint: "Clean, no AI" },
};

/** The backdrop drawn in code, in the brand's own colors (or the photo's, see Tones); Matte paper is ivory whatever they are. */
export type Backdrop = "paper" | "studio" | "glow" | "aura" | "deep" | "bold" | "spot" | "block" | "pedestal" | "geo";
export const BACKDROPS: Record<Backdrop, { label: string; hint: string }> = {
  paper: { label: "Matte paper", hint: "Warm ivory sweep" },
  studio: { label: "Soft studio", hint: "Tinted paper, soft light" },
  glow: { label: "Radial glow", hint: "Light behind the product" },
  aura: { label: "Aura", hint: "Colors softly blended" },
  deep: { label: "Midnight", hint: "Dark and moody" },
  bold: { label: "Bold", hint: "All one color" },
  spot: { label: "Spotlight", hint: "A beam on a dark stage" },
  block: { label: "Color block", hint: "An arch of solid color" },
  pedestal: { label: "Pedestal", hint: "The product on a podium" },
  geo: { label: "Geometric", hint: "Crisp shapes" },
};

/** An option set's keys, for a schema's enum. */
export const keys = <T extends string>(o: Record<T, unknown>) => Object.keys(o) as [T, ...T[]];

/** Where a drawn backdrop takes its colors from. */
export type Tones = "brand" | "photo" | "blend";
export const TONES: Record<Tones, { label: string; hint: string }> = {
  brand: { label: "Brand colors", hint: "From the brand kit" },
  photo: { label: "Photo colors", hint: "The product's own" },
  blend: { label: "Blended", hint: "Brand and product mixed" },
};
/** A drawn backdrop's palette in each of its colors, worked out on the server so the editor can show a change before it's saved. */
export type Palettes = Record<Tones, NonNullable<Layers["background"]["palette"]>>;

/** l drawn in its colors: ref's palette when the colors are ref's, else that colors' palette once known. */
export function toned(l: Layers, ref: Layers, p: Palettes | null): Layers {
  const tones = l.background.tones ?? "brand";
  return { ...l, background: { ...l.background, palette: tones === (ref.background.tones ?? "brand") ? ref.background.palette : (p?.[tones] ?? l.background.palette) } };
}

/** How the product is shown, on either look: on its own, or the store's photos as prints. */
export type Card = "cutout" | "print" | "tilted" | "fan";
export const CARDS: Record<Card, { label: string; hint: string }> = {
  cutout: { label: "Cut-out", hint: "The product on its own" },
  print: { label: "Print", hint: "One framed photo" },
  tilted: { label: "Tilted", hint: "A print, slightly turned" },
  fan: { label: "Fanned", hint: "Up to three photos" },
};

/** The three ads of a campaign get different backdrops, so they read as three ideas, not one template. */
const BACKDROP_ORDER: Backdrop[] = ["studio", "aura", "bold"];

export type Palette = Pick<Colors, "primary" | "accent" | "secondary">;
export const paletteOf = (kit: Partial<Kit>): Palette | undefined => {
  const c = kit.colors?.value;
  return c ? { primary: c.primary, accent: c.accent, secondary: c.secondary } : undefined;
};

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Parts the marketer can leave out: shadow is every drop shadow (under the product or its prints, and the button's). */
export type Hidden = "logo" | "headline" | "description" | "product" | "price" | "cta" | "shadow";
export const HIDDEN: Record<Hidden, string> = { logo: "Logo", headline: "Headline", description: "Subheadline", product: "Product", price: "Price tag", cta: "Button", shadow: "Shadows" };

/** The parts drawn in code that the marketer can drag and resize. The description moves with the copy until it is placed on its own. */
export type Part = "logo" | "copy" | "description" | "cta";

/** A text layer's typography as the marketer set it in the editor; what's missing is the format's. Size in frame pixels, tracking in ems. */
export interface TextStyle {
  size?: number;
  weight?: 400 | 500 | 600 | 700 | 800 | 900;
  align?: "start" | "center" | "end";
  leading?: number;
  tracking?: number;
  ink?: string;
}
export type TextLayer = "headline" | "description";
/** Fonts the editor offers besides the brand's: on Google Fonts in every weight from 400 to 800. */
export const FONTS = ["Inter", "DM Sans", "Manrope", "Poppins", "Montserrat", "Outfit", "Sora", "Archivo", "Playfair Display", "Fraunces"];
/** Where a part was dragged (its top-left, in frame pixels) and its size against the format's layout. */
export interface Spot {
  x: number;
  y: number;
  scale: number;
}

/**
 * One ad version as independent layers, back to front. Stored per variant: editing copy re-renders from this document
 * without a new image, and a new background replaces only layer 1.
 */
export interface Layers {
  /** The interstitial when missing. */
  format?: Format;
  /** One of the first batch's compositions; missing on ads made before them, which keep their look and product style. */
  composition?: Composition;
  /**
   * 1. The look the marketer chose (an AI scene when missing). A scene's prompt is kept so feedback can revise it.
   * Grounded: painted around the product, so the scene carries its shadow and light, and the product must stay in
   * the box it was painted in. A store photo (versions made before prints) is both the backdrop and the product card,
   * or with a card style its prints are the background file. Prints: the store's photos framed, shown as the product.
   */
  background: {
    prompt: string;
    path: string | null;
    prints?: string;
    color: string;
    grounded?: boolean;
    look?: Look | "photo";
    blur?: number;
    backdrop?: Backdrop;
    /** The palette's source when not the brand kit: the product photo's colors, or both blended. */
    tones?: Exclude<Tones, "brand">;
    card?: Card;
    palette?: Palette;
    /** The store photo a Detail or Poster shows: a new background for it keeps the same photo. */
    source?: string;
    /** Film grain over the background, 0 to 1, added when the ad is drawn: never over the product. */
    grain?: number;
    /** A solid color the marketer asked for, in place of the brand backdrop or a composition's own canvas. */
    canvas?: string;
  };
  /**
   * 2 + 3. The store's own photo, cut out or shown as a card, and where it sits once placed. Null for a brand ad.
   * Bleed: the photo cuts the product off (a model cropped at the thighs), so it runs off the bottom of the ad.
   * Src: the store photo it was prepared from, so each ad keeps its own (versions made before: the product's hero).
   */
  product: { path: string; kind: "cutout" | "card"; scale: number; box?: Box; bleed?: boolean; src?: string } | null;
  /** 4. The brand's own logo file; its name when there is none. */
  logo: { path: string | null; name: string };
  /** 5 + 6. Headline, description and button, drawn in code. The offer is the marketer's, shown in a badge above the headline. */
  copy: { headline: string; description: string; cta: string; offer?: string };
  /** Only from real store prices: never invented. */
  price: { now: string; was: string | null } | null;
  /**
   * Ink and logoInk (the brand's name, when there is no logo file): colors the marketer chose; otherwise each is picked
   * from the pixels behind it. ownButton: the marketer chose the button's colors, kept even where they barely stand out.
   */
  style: { heading: string; body: string; cta: string; ctaText: string; ink?: string; logoInk?: string; ownButton?: boolean };
  /** Parts the marketer asked to leave out. */
  hide?: Hidden[];
  /** The headline's and description's typography from the editor. */
  type?: Partial<Record<TextLayer, TextStyle>>;
  /** Where the marketer moved things in the editor. A part not here sits where the format puts it. */
  place?: Partial<Record<Part, Spot>> & { product?: Box };
  /** What the renderer picked from the background (text color, logo backing), kept so the editor shows the same. A one-ink logo is drawn in logoInk. */
  drawn?: { ink: string; logoInk: string; plate: string | null; mono?: boolean };
  /** Copy the marketer typed themselves: revisions keep it. */
  locked: { headline: boolean; description: boolean; cta: boolean };
}

export interface Copy {
  headline: string;
  description: string;
  cta: string;
  scene: string;
  offer?: string;
  /** Words the marketer typed in the brief: revisions keep them. */
  locked?: Layers["locked"];
}

interface Price {
  price: number | null;
  compare_at_price: number | null;
  currency: string | null;
}

const money = (n: number, currency: string | null) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency ?? "USD", maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);

/** The store's price, with the was-price only when the store itself shows a discount. */
export function priceTag({ price, compare_at_price: was, currency }: Price): Layers["price"] {
  if (price === null) return null;
  return { now: money(Number(price), currency), was: was !== null && Number(was) > Number(price) ? money(Number(was), currency) : null };
}

export function planLayers(
  kit: Partial<Kit>,
  copy: Copy,
  product: (Price & { hero: { path: string; kind: "cutout" | "card"; bleed?: boolean; src?: string } | null }) | null,
  logoPath: string | null,
  look: Look = "scene",
  format: Format = "interstitial",
  /** The ad's place in its campaign. */
  i = 0,
  card: Card = "cutout",
): Layers {
  const c = kit.colors?.value;
  const cta = c?.primary ?? c?.accent ?? "#191919";
  return {
    format,
    // A brand ad has no product photo to show.
    background: {
      prompt: copy.scene,
      path: null,
      color: c?.background ?? "#f8f7f4",
      look,
      palette: paletteOf(kit),
      ...(look === "plain" && { backdrop: BACKDROP_ORDER[i % 3] }),
      ...(product?.hero && { card }),
    },
    product: product?.hero ? { path: product.hero.path, kind: product.hero.kind, scale: 1, bleed: product.hero.bleed, src: product.hero.src } : null,
    logo: { path: logoPath, name: kit.name?.value ?? "" },
    copy: { headline: copy.headline, description: copy.description, cta: copy.cta, ...(copy.offer && { offer: copy.offer }) },
    price: product ? priceTag(product) : null,
    style: { heading: kit.fonts?.value?.heading ?? "Inter", body: kit.fonts?.value?.body ?? "Inter", cta, ctaText: readableOn(cta) },
    locked: copy.locked ?? { headline: false, description: false, cta: false },
  };
}

/**
 * Poster's headline: the approved one when it sets in two lines at the poster's size, else its first line, else that
 * line's first sentence, each intact. The marketer's own headline as typed.
 */
export function posterHeadline(l: Pick<Layers, "copy" | "locked">) {
  const f = frameOf({ composition: "poster" });
  const fits = (text: string) => headlineLines(text, f.sizes[0], f) <= 2;
  const [h, first] = [l.copy.headline, l.copy.headline.split("\n")[0]];
  if (l.locked.headline || fits(h)) return h;
  return fits(first) ? first : (first.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? first);
}

/** A model's line break that strands one word ("…your gut\nback.") reads as a mistake: join it. Typed headlines keep theirs. */
export const tidyHeadline = (headline: string) => headline.replace(/\n(?=\S+$)/, " ");

/**
 * A scene painted around the product only works with the product where it was painted and the copy clear of it.
 * Copy the marketer placed is theirs to keep clear.
 */
export function fitsScene(l: Layers, painted: Layers) {
  const f = frameOf(l);
  const moved = !!l.place?.product && !same(l.place.product, painted.product?.box);
  const clear = f.product.top !== null || !!l.place?.copy || textBottom(l, f) + TEXT_GAP <= (l.product?.box?.top ?? Infinity);
  return !painted.background.grounded || (l.product?.scale === painted.product?.scale && !moved && clear);
}

/** The copy block as drawn: where the marketer placed it, or where the format puts it. */
export function copyBlock(l: Layers) {
  const f = frameOf(l);
  const height = textBottom(l, f) - f.textTop;
  const s = l.place?.copy ?? { x: f.margin, y: f.copyArea ? Math.round((f.copyArea[0] + f.copyArea[1] - height) / 2) : f.textTop, scale: 1 };
  return { ...s, width: f.textW * s.scale, bottom: s.y + height * s.scale };
}

/** The background behind the copy and around the logo, which decides the ink they are drawn in; and the logo's height. */
export function inkAreas(l: Layers, f: Frame) {
  const c = copyBlock(l);
  const logo = l.place?.logo ?? { x: f.margin - 8, y: f.logo.top, scale: 1 };
  const logoH = Math.round(f.logo.h * logo.scale);
  return {
    copy: { left: c.x, top: c.y - 20, width: c.width, height: c.bottom - c.y + 40 },
    logo: { left: logo.x - 16, top: logo.y - 16, width: (440 * logoH) / 64, height: logoH + 46 },
    logoH,
  };
}

/** Wrapped headline lines at a size (bold sans ≈ 0.55em per character). */
const headlineLines = (text: string, size: number, f: Frame) =>
  text.split("\n").reduce((n, part) => n + Math.max(1, Math.ceil((part.length * size * 0.55) / f.textW)), 0);

/** A word's width in ems in a heavy sans (Inter ExtraBold, measured): m and w wide, capitals wider, i, l, t and stops narrow. */
const ems = (word: string) => [...word].reduce((n, ch) => n + (/[mwMW@]/.test(ch) ? 1 : /[ijlft.,:;'!|()-]/.test(ch) ? 0.36 : /[A-Z]/.test(ch) ? 0.72 : 0.62), 0);

/** Largest headline size whose wrapped lines fit in 3 lines and the frame's headline height, its longest word (which can't wrap) in the column. */
export function headlineSize(text: string, f: Frame = INTERSTITIAL) {
  const word = Math.max(...text.split(/\s+/).map(ems));
  return f.sizes.find((size) => headlineLines(text, size, f) <= 3 && headlineLines(text, size, f) * size <= f.maxHeadline && word * size <= f.textW) ?? f.sizes.at(-1)!;
}

/** What the text's height depends on: the copy, its typography, and whether the description was placed on its own. */
type Text = Pick<Layers, "copy"> & Partial<Pick<Layers, "type" | "place">>;
/** The headline's size: the marketer's, else the largest that fits. */
export const headlineOf = (t: Text, f: Frame) => t.type?.headline?.size ?? headlineSize(t.copy.headline, f);
/** The description's size: the marketer's, else the format's. */
export const bodyOf = (t: Text, f: Frame) => t.type?.description?.size ?? f.body;

/** Where the text block ends: the product is sized to the space between it and the surface. A description placed on its own isn't in it. */
export function textBottom(t: Text, f: Frame = INTERSTITIAL) {
  const { copy, type } = t;
  const [size, body] = [headlineOf(t, f), bodyOf(t, f)];
  const descLines = copy.description && !f.headlineOnly && !t.place?.description ? Math.ceil((copy.description.length * body * 0.5) / f.textW) : 0;
  const offer = copy.offer ? offerBadge(f).height + offerBadge(f).gap : 0;
  const headline = headlineLines(copy.headline, size, f) * size * (type?.headline?.leading ?? 1);
  return f.textTop + offer + headline + (descLines ? Math.round(body * 0.67) + descLines * Math.round(body * (type?.description?.leading ?? 1.24)) : 0);
}

/** The offer badge above the headline, sized by the format's body text. */
export const offerBadge = (f: Frame) => ({ height: Math.round(f.body * 1.4), gap: Math.round(f.body * 0.6), font: Math.round(f.body * 0.8) });

/** The store's photos shown as prints instead of the product on its own. A brand ad has none. */
export const printed = (l: { product: object | null; background: { card?: Card } }) => !!l.product && !!l.background.card && l.background.card !== "cutout";

/** The scene's blur: the marketer's, otherwise the default for how the product sits in it. A brand color or a brand ad stays sharp. */
export function blurOf(l: Layers) {
  if (l.background.blur !== undefined) return l.background.blur;
  if (l.composition) return 0;
  if (l.background.look === "photo") return l.product?.kind === "cutout" || l.background.card ? 0 : CARD_BLUR;
  if (l.background.look === "plain" || !l.product) return 0;
  return l.product.kind === "card" || printed(l) ? CARD_BLUR : l.product.bleed ? PORTRAIT_BLUR : SCENE_BLUR;
}

/** Where the scene stays sharp: the ground around a product standing in it. None for a card or a model running off the bottom. */
export function focusOf(l: Layers, box: Box) {
  if (l.background.look !== "scene" || l.product?.kind !== "cutout" || l.product.bleed || printed(l)) return null;
  return { cx: box.left + box.width / 2, cy: box.top + box.height, rx: box.width * 0.9, ry: box.height * 0.45 };
}

/**
 * Product box: standing on the frame's surface (a card floats a little higher), as large as the room allows. It never
 * overlaps the text: a larger scale only grows a product that is limited by width.
 */
export function productBox(p: NonNullable<Layers["product"]>, size: { width: number; height: number }, t: Text, f: Frame = INTERSTITIAL) {
  const card = p.kind === "card";
  if (card && f.photo) return f.photo;
  // A model cut off at the thighs runs off the bottom, except where the copy sits below the product (Spotlight): there it stands behind the copy's band.
  const base = p.bleed && !card && f.align !== "start" ? f.h : f.product.base - (card ? 20 : 0);
  const room = base - (f.product.top ?? textBottom(t, f) + TEXT_GAP);
  // Beside the copy, it never reaches into the copy's column.
  const left = f.layout === "side" ? f.margin + f.textW + TEXT_GAP : 0;
  const widest = Math.min(f.product.maxW * (card ? 860 / 760 : 1) * p.scale, 2 * Math.min(f.product.cx - left, f.w - f.product.cx));
  const k = Math.min((room * Math.min(p.scale, 1)) / size.height, widest / size.width);
  const width = Math.round(size.width * k);
  const height = Math.round(size.height * k);
  const lift = f.float && base < f.h ? Math.round((room - height) / 2) : 0;
  return { left: Math.round(f.product.cx - width / 2), top: base - height - lift, width, height };
}
