import "server-only";
import { env } from "@/env";

export type Branding = {
  brandName?: string;
  logo?: string;
  colors?: Record<string, string>;
  fonts?: { family: string; role?: string }[];
  images?: { logo?: string; favicon?: string; ogImage?: string };
};

export type Page = {
  markdown?: string;
  rawHtml?: string;
  branding?: Branding;
  json?: { products?: { title: string; url?: string; price?: number; image?: string }[]; categories?: { name: string; url: string }[]; images?: string[] };
  /** url: where the page was read, after redirects. */
  metadata?: { title?: string; description?: string; language?: string; statusCode?: number; url?: string };
};

export const productsFormat = {
  type: "json",
  prompt:
    "List the products for sale shown on this page, with their page URL, price and main image URL. Also list up to 8 of the store's category pages linked from its navigation, one per kind of product (such as jackets, footwear, backpacks), not audiences (men, women, kids), sales, gift guides or new arrivals.",
  schema: {
    type: "object",
    properties: {
      products: {
        type: "array",
        items: {
          type: "object",
          properties: { title: { type: "string" }, url: { type: "string" }, price: { type: "number" }, image: { type: "string" } },
          required: ["title"],
        },
      },
      categories: {
        type: "array",
        items: { type: "object", properties: { name: { type: "string" }, url: { type: "string" } }, required: ["name", "url"] },
      },
    },
  },
};

/** A product page's own photos, at full size: listing pages show only thumbnails. */
export const galleryFormat = {
  type: "json",
  prompt:
    "The photos of this page's product in its image gallery, in order, as image URLs at the largest size the page offers. Only photos of this product: no other products, icons, color swatches or banners.",
  schema: { type: "object", properties: { images: { type: "array", items: { type: "string" } } } },
};

/** The backup key, when set, takes over a request the main key has no credit left for (402). */
export async function scrape(url: string, formats: unknown[], timeoutMs = 60_000): Promise<Page> {
  const call = (key: string) =>
    fetch("https://api.firecrawl.dev/v2/scrape", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ url, formats, onlyMainContent: false, timeout: timeoutMs - 5_000 }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  let res = await call(env.FIRECRAWL_API_KEY);
  if (res.status === 402 && env.FIRECRAWL_BACKUP_API_KEY) res = await call(env.FIRECRAWL_BACKUP_API_KEY);
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.success) throw new Error(`Firecrawl ${res.status}: ${body.error ?? "scrape failed"}`);
  return body.data;
}

/** Fetch a JSON URL through Firecrawl, for stores that rate-limit or block direct requests. */
export async function fetchJsonVia(url: string) {
  const { rawHtml = "" } = await scrape(url, ["rawHtml"]);
  return JSON.parse(rawHtml.slice(rawHtml.indexOf("{"), rawHtml.lastIndexOf("}") + 1));
}
