import type { Json } from "@/adapters/db/types";
import type { ProductImage } from "@/core/catalog";
import { webLink } from "@/core/url";
import type { Hero } from "@/features/image/hero";

/** Products per "Browse all products" request. */
export const PAGE = 60;

/** Shopify's image CDN serves a small copy for a thumbnail. */
export const thumb = (src: string) => (/cdn\.shopify\.com|\/cdn\/shop\//.test(src) ? `${src}${src.includes("?") ? "&" : "?"}width=360` : src);

export interface Candidate {
  id: string;
  title: string;
  price: number | null;
  compare_at_price: number | null;
  currency: string | null;
  photo: string | null;
  clean: boolean;
  /** All the store's photos of it, for the marketer to choose the ads' one. */
  photos: string[];
  /** The product's page on the store's site. */
  url: string | null;
}

/** A product as a choice: its ad photo when ready, else its first store photo. */
export function toCandidate(p: Omit<Candidate, "photo" | "clean" | "photos"> & { images: Json; hero: Json | null }): Candidate {
  const hero = p.hero as Hero | null;
  const photos = [...new Set((p.images as ProductImage[]).map((i) => i.src))];
  return { id: p.id, title: p.title, price: p.price, compare_at_price: p.compare_at_price, currency: p.currency, url: webLink(p.url), photo: hero?.src ?? photos[0] ?? null, clean: hero?.kind === "cutout", photos };
}
