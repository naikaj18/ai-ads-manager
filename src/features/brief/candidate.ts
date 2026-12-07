import type { Json } from "@/adapters/db/types";
import type { ProductImage } from "@/core/catalog";
import type { Hero } from "@/features/image/hero";

/** Products per "Browse all products" request. */
export const PAGE = 60;

export interface Candidate {
  id: string;
  title: string;
  price: number | null;
  compare_at_price: number | null;
  currency: string | null;
  photo: string | null;
  clean: boolean;
}

/** A product as a choice: its ad photo when ready, else its first store photo. */
export function toCandidate(p: Omit<Candidate, "photo" | "clean"> & { images: Json; hero: Json | null }): Candidate {
  const hero = p.hero as Hero | null;
  return { id: p.id, title: p.title, price: p.price, compare_at_price: p.compare_at_price, currency: p.currency, photo: hero?.src ?? (p.images as ProductImage[])[0]?.src ?? null, clean: hero?.kind === "cutout" };
}
