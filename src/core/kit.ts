export type Source = "scraped" | "inferred" | "user";
export type Field<T> = { value: T | null; source: Source; locked: boolean; evidence: string | null };
export type Colors = { primary: string; secondary: string | null; accent: string | null; background: string; text: string };
export type Fonts = { heading: string; body: string };

export type Kit = {
  name: Field<string>;
  logo: Field<string>;
  colors: Field<Colors>;
  fonts: Field<Fonts>;
  category: Field<string>;
  valueProp: Field<string>;
  voice: Field<string>;
  audience: Field<string>;
  /** The brand's own line, as on its site. */
  tagline: Field<string>;
  /** Facts the site states (guarantees, origin, ratings), one per line: copy may use these and no others. */
  proof: Field<string>;
  /** Promotions and perks the site advertises now, one per line: suggested for a seasonal offer, never added on their own. */
  offers: Field<string>;
};

export const field = <T>(value: T | null | undefined, source: Source, evidence?: string | null): Field<T> => ({
  value: value ?? null,
  source,
  locked: false,
  evidence: evidence ?? null,
});

/** A fresh research run never overwrites what the user locked, nor erases what an earlier run found (a step can fail). */
export function mergeKit(prev: Partial<Kit>, next: Kit): Kit {
  const keys = Object.keys(next) as (keyof Kit)[];
  return Object.fromEntries(keys.map((k) => [k, prev[k]?.locked || (next[k].value === null && prev[k]?.value) ? prev[k] : next[k]])) as Kit;
}

export function completeness(kit: Kit, products: { images: unknown[] }[]) {
  const withImages = products.filter((p) => p.images.length > 0).length;
  const missing: string[] = (Object.keys(kit) as (keyof Kit)[]).filter((k) => kit[k].value === null);
  if (products.length === 0) missing.push("products");
  else if (withImages === 0) missing.push("productPhotos");
  return { products: products.length, withImages, missing };
}
