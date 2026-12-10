import "server-only";
import { stripHtml, type StoreProduct } from "@/core/catalog";
import { fetchJsonVia } from "./firecrawl";
import { safeFetch } from "./safe-fetch";

type ShopifyProduct = {
  id: number;
  title: string;
  handle: string;
  body_html: string | null;
  product_type: string;
  tags: string[] | string;
  images: { src: string; width: number; height: number }[];
  variants: { price: string; compare_at_price: string | null; available: boolean }[];
};

export type StoreMeta = { name?: string; description?: string; currency?: string; country?: string };

async function getJson(url: string) {
  try {
    const res = await safeFetch(url, { headers: { Accept: "application/json" } });
    if (res.ok && res.headers.get("content-type")?.includes("json")) return await res.json();
    if (res.status !== 429 && res.status !== 403) return null;
  } catch {
    // Network errors and timeouts fall through to Firecrawl.
  }
  return fetchJsonVia(url).catch(() => null);
}

function toProduct(origin: string, p: ShopifyProduct): StoreProduct {
  const variant = p.variants.find((v) => v.available) ?? p.variants[0];
  const price = variant ? Number(variant.price) : null;
  const compare = variant?.compare_at_price ? Number(variant.compare_at_price) : null;
  return {
    externalId: String(p.id),
    title: p.title,
    description: p.body_html ? stripHtml(p.body_html).slice(0, 800) : null,
    url: `${origin}/products/${p.handle}`,
    productType: p.product_type || null,
    tags: Array.isArray(p.tags) ? p.tags : p.tags.split(",").map((t) => t.trim()).filter(Boolean),
    price,
    compareAtPrice: compare && price && compare > price ? compare : null,
    available: p.variants.some((v) => v.available),
    // Every photo is kept as a link for the marketer to choose from; only the first few are ever downloaded and analysed.
    images: p.images.slice(0, 40).map(({ src, width, height }) => ({ src, width, height })),
  };
}

/** The feed serves 250 products a page: up to 2,000. */
const PAGES = 8;

/** Null when the site isn't a Shopify store. */
export async function fetchShopify(origin: string) {
  const meta = await getJson(`${origin}/meta.json`);
  if (!meta?.myshopify_domain) return null;
  const products: ShopifyProduct[] = [];
  for (let page = 1; page <= PAGES; page++) {
    const batch: ShopifyProduct[] = (await getJson(`${origin}/products.json?limit=250&page=${page}`))?.products ?? [];
    products.push(...batch);
    if (batch.length < 250) break;
  }
  return {
    meta: { name: meta.name, description: meta.description, currency: meta.currency, country: meta.country } as StoreMeta,
    products: products.map((p) => toProduct(origin, p)),
  };
}
