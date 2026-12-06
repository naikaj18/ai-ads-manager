import { readableOn, textOn } from "@/core/color";
import type { Kit } from "@/core/kit";

/** Everything the renderer needs besides the scene image. Stored per variant, so a version re-renders identically. */
export interface Layout {
  headline: string;
  cta: string;
  /** Only from real store prices: never invented. */
  badge: { price: string; was: string | null } | null;
  brandName: string;
  logoPath: string | null;
  colors: { panel: string; logoPanel: string; text: string; cta: string; ctaText: string; background: string };
  /** Background prompt for the image model, kept with the version so feedback revises it. */
  scene: string;
  fonts: { heading: string; body: string };
  /** Copy the marketer typed themselves: regeneration keeps it. */
  locked: { headline: boolean; cta: boolean };
}

interface Price {
  price: number | null;
  compareAtPrice: number | null;
  currency: string | null;
}

const money = (n: number, currency: string | null) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency ?? "USD", maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);

/** A badge only when the store itself shows a discount (compare-at price above the price). */
export function priceBadge({ price, compareAtPrice, currency }: Price): Layout["badge"] {
  if (price === null || compareAtPrice === null || compareAtPrice <= price) return null;
  return { price: money(price, currency), was: money(compareAtPrice, currency) };
}

export interface Logo {
  path: string;
  /** A white/very light logo needs a dark chip behind it. */
  light: boolean;
}

export function planLayout(
  kit: Partial<Kit>,
  copy: { headline: string; cta: string; scene: string },
  product: Price | null,
  logo: Logo | null,
): Layout {
  const c = kit.colors?.value;
  const background = c?.background ?? "#ffffff";
  const cta = c?.primary ?? c?.accent ?? "#111111";
  return {
    headline: copy.headline,
    cta: copy.cta,
    badge: product ? priceBadge(product) : null,
    brandName: kit.name?.value ?? "",
    logoPath: logo?.path ?? null,
    colors: {
      panel: background,
      logoPanel: logo?.light && readableOn(background) !== "#ffffff" ? "#111111" : background,
      text: textOn(background, c?.text ?? null),
      cta,
      ctaText: readableOn(cta),
      background,
    },
    scene: copy.scene,
    fonts: { heading: kit.fonts?.value?.heading ?? "Inter", body: kit.fonts?.value?.body ?? "Inter" },
    locked: { headline: false, cta: false },
  };
}

const SIZES = [96, 84, 72, 62, 54];
/** Largest headline size whose wrapped lines fit the headline panel (bold sans ≈ 0.56em per character). */
export function headlineSize(text: string, width = 800, height = 190) {
  return SIZES.find((size) => Math.ceil((text.length * size * 0.56) / width) * size * 1.04 <= height) ?? SIZES.at(-1)!;
}
