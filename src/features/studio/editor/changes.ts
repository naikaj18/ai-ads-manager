import { same } from "@/core/same";
import { blurOf, type Layers } from "@/features/composer/layers";
import type { refineAd } from "../actions";

export type Asked = Parameters<typeof refineAd>[1];
const COLORS = ["ink", "logoInk", "cta", "ctaText", "heading", "body"] as const;

/** What the marketer changed in the editor, as the refinement that draws it: only what differs from the saved version. */
export function changesOf(l: Layers, base: Layers): Asked {
  const copy = Object.fromEntries((["headline", "description", "cta"] as const).filter((k) => l.copy[k].trim() && l.copy[k] !== base.copy[k]).map((k) => [k, l.copy[k].trim()]));
  const colors = Object.fromEntries(COLORS.filter((k) => l.style[k] !== base.style[k]).map((k) => [k, l.style[k]]));
  const [bg, was] = [l.background, base.background];
  return {
    ...(Object.keys(copy).length > 0 && { copy }),
    ...(!same(l.price, base.price) && { price: l.price?.now.trim() ? { now: l.price.now.trim(), was: l.price.was?.trim() || null } : null }),
    ...((l.copy.offer ?? "").trim() !== (base.copy.offer ?? "") && { offer: (l.copy.offer ?? "").trim() }),
    ...(!same(l.place, base.place) && { place: l.place ?? null }),
    ...(Object.keys(colors).length > 0 && { colors }),
    ...(!same(l.type ?? {}, base.type ?? {}) && { type: l.type ?? {} }),
    ...(!same(l.hide ?? [], base.hide ?? []) && { hide: l.hide ?? [] }),
    ...(blurOf(l) !== blurOf(base) && { blur: blurOf(l) }),
    ...((l.background.grain ?? 0) !== (base.background.grain ?? 0) && { grain: l.background.grain ?? 0 }),
    ...(bg.look !== was.look && bg.look !== "photo" && { look: bg.look }),
    ...(bg.backdrop !== was.backdrop && { backdrop: bg.backdrop }),
    ...((bg.tones ?? "brand") !== (was.tones ?? "brand") && { tones: bg.tones ?? "brand" }),
    ...(bg.card !== was.card && { card: bg.card }),
    ...(bg.canvas !== was.canvas && { canvas: bg.canvas ?? null }),
    ...((l.format ?? "interstitial") !== (base.format ?? "interstitial") && { format: l.format }),
  };
}
