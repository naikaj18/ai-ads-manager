import { readableOn } from "@/core/color";
import type { Kit } from "@/core/kit";

/** Full-screen portrait interstitial. The top-right corner stays clear for the app's close button. */
export const CANVAS = { w: 1080, h: 1920 } as const;
export const MARGIN = 72;
export const TEXT_TOP = 200;
export const PRODUCT_BASE = 1490;
export const CTA_TOP = 1580;
/** Space between the last line of copy and the top of the product. */
export const TEXT_GAP = 40;

/** How layer 1 is made: painted by AI around the product, the brand's color, or the store's own photo. */
export type Look = "scene" | "plain" | "photo";
export const LOOKS: Record<Look, string> = { scene: "AI scene", plain: "Brand color", photo: "Store photo" };

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * One ad version as independent layers, back to front. Stored per variant: editing copy re-renders from this document
 * without a new image, and a new background replaces only layer 1.
 */
export interface Layers {
  /**
   * 1. The look the marketer chose (an AI scene when missing). A scene's prompt is kept so feedback can revise it.
   * Grounded: painted around the product, so the scene carries its shadow and light, and the product must stay in
   * the box it was painted in. A store photo is both the backdrop (blurred) and the product card.
   */
  background: { prompt: string; path: string | null; color: string; grounded?: boolean; look?: Look };
  /** 2 + 3. The store's own photo, cut out or shown as a card, and where it sits once placed. Null for a brand ad. */
  product: { path: string; kind: "cutout" | "card"; scale: number; box?: Box } | null;
  /** 4. The brand's own logo file; its name when there is none. */
  logo: { path: string | null; name: string };
  /** 5 + 6. Headline, description and button, drawn in code. */
  copy: { headline: string; description: string; cta: string };
  /** Only from real store prices: never invented. */
  price: { now: string; was: string | null } | null;
  style: { heading: string; body: string; cta: string; ctaText: string };
  /** Copy the marketer typed themselves: revisions keep it. */
  locked: { headline: boolean; description: boolean; cta: boolean };
}

export interface Copy {
  headline: string;
  description: string;
  cta: string;
  scene: string;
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
  product: (Price & { hero: { path: string; kind: "cutout" | "card" } | null }) | null,
  logoPath: string | null,
  look: Look = "scene",
): Layers {
  const c = kit.colors?.value;
  const cta = c?.primary ?? c?.accent ?? "#191919";
  return {
    // A brand ad has no product photo to show.
    background: { prompt: copy.scene, path: null, color: c?.background ?? "#f8f7f4", look: look === "photo" && !product?.hero ? "scene" : look },
    product: product?.hero ? { path: product.hero.path, kind: product.hero.kind, scale: 1 } : null,
    logo: { path: logoPath, name: kit.name?.value ?? "" },
    copy: { headline: copy.headline, description: copy.description, cta: copy.cta },
    price: product ? priceTag(product) : null,
    style: { heading: kit.fonts?.value?.heading ?? "Inter", body: kit.fonts?.value?.body ?? "Inter", cta, ctaText: readableOn(cta) },
    locked: { headline: false, description: false, cta: false },
  };
}

const SIZES = [128, 112, 98, 86, 76];
const TEXT_W = CANVAS.w - 2 * MARGIN;

/** A model's line break that strands one word ("…your gut\nback.") reads as a mistake: join it. Typed headlines keep theirs. */
export const tidyHeadline = (headline: string) => headline.replace(/\n(?=\S+$)/, " ");

/** A scene painted around the product only works with the product where it was painted and the copy above it. */
export const fitsScene = (l: Layers, painted: Layers) =>
  !painted.background.grounded || (l.product?.scale === painted.product?.scale && textBottom(l.copy) + TEXT_GAP <= (l.product?.box?.top ?? Infinity));

/** Largest headline size whose wrapped lines fit in 3 lines and 280px (bold sans ≈ 0.55em per character). */
export function headlineSize(text: string) {
  const lines = (size: number) => text.split("\n").reduce((n, part) => n + Math.max(1, Math.ceil((part.length * size * 0.55) / TEXT_W)), 0);
  return SIZES.find((size) => lines(size) <= 3 && lines(size) * size <= 280) ?? SIZES.at(-1)!;
}

/** Where the text block ends: the product is sized to the space between it and the surface. */
export function textBottom(copy: Layers["copy"]) {
  const size = headlineSize(copy.headline);
  const lines = copy.headline.split("\n").reduce((n, part) => n + Math.max(1, Math.ceil((part.length * size * 0.55) / TEXT_W)), 0);
  const descLines = copy.description ? Math.ceil((copy.description.length * 42 * 0.5) / TEXT_W) : 0;
  return TEXT_TOP + lines * size + (descLines ? 28 + descLines * 52 : 0);
}

/**
 * Product box: centered, standing on the surface (a card floats a little higher), as large as the room under the
 * text allows. It never overlaps the text: a larger scale only grows a product that is limited by width.
 */
export function productBox(p: NonNullable<Layers["product"]>, size: { width: number; height: number }, copy: Layers["copy"]) {
  const base = p.kind === "card" ? PRODUCT_BASE - 20 : PRODUCT_BASE;
  const room = base - (textBottom(copy) + TEXT_GAP);
  const k = Math.min((room * Math.min(p.scale, 1)) / size.height, ((p.kind === "card" ? 860 : 760) * p.scale) / size.width);
  const width = Math.round(size.width * k);
  const height = Math.round(size.height * k);
  return { left: Math.round((CANVAS.w - width) / 2), top: base - height, width, height };
}
