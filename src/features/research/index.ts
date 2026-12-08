import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { admin } from "@/adapters/db/admin";
import type { Database, Json } from "@/adapters/db/types";
import { productsFormat, scrape, type Branding, type Page } from "@/adapters/firecrawl";
import { safeFetch } from "@/adapters/safe-fetch";
import { fetchShopify } from "@/adapters/shopify";
import type { StoreProduct } from "@/core/catalog";
import { explain } from "@/core/errors";
import { completeness, field, mergeKit, type Field, type Fonts, type Kit } from "@/core/kit";
import { draftCampaign } from "@/features/brief";
import { extractProfile, freeFonts, type Profile } from "./extract";

const CACHE_MS = 24 * 3600_000;

/** What couldn't be read or worked out, and why. */
type Note = [what: string, why: string];
/** Store data cached before problems were kept has none. */
type Raw = { shopify: Awaited<ReturnType<typeof fetchShopify>>; page: Page | null; products: StoreProduct[]; problems?: Note[] };

/** One line per reason: an outage that stopped three steps is said once. */
const summary = (notes: Note[]) =>
  [...new Set(notes.map(([, why]) => why))].map((why) => `${notes.flatMap(([what, w]) => (w === why ? [what] : [])).join(" ")} ${why}`).join("\n");
type BrandRow = { id: string; domain: string; url: string; kit: Json };

function productsFromPage(page: Page | null, origin: string, type: string | null): StoreProduct[] {
  const abs = (u?: string) => (u ? new URL(u, origin).href : null);
  // One product in another color is another URL query, not another product.
  const key = (u: string) => new URL(u, origin).origin + new URL(u, origin).pathname;
  return (page?.json?.products ?? []).map((p) => ({
    externalId: p.url ? key(p.url) : p.title,
    title: p.title,
    description: null,
    url: abs(p.url),
    productType: type,
    tags: [],
    // A promotion tile ("Buy 2, get 1 free") comes back priced 0: not a real price.
    price: p.price ? p.price : null,
    compareAtPrice: null,
    available: true,
    images: p.image ? [{ src: abs(p.image)! }] : [],
  }));
}

/** Category pages read for a store with no product feed, and how long one may wait for Firecrawl's browsers (5 run at once). */
const CATEGORIES = 6;
const CATEGORY_MS = 100_000;

/**
 * A store with no product feed: the products on a few of its category pages, typed by category, then the
 * homepage's. The homepage alone shows a dozen featured items, often the same model for men and women.
 */
async function crawlProducts(page: Page | null, origin: string) {
  // Where the store lives after redirects: patagonia.com links its categories on www.patagonia.com.
  const site = new URL(page?.metadata?.url ?? origin).origin;
  const host = new URL(site).host;
  const categories = (page?.json?.categories ?? []).filter((c) => URL.canParse(c.url, site) && new URL(c.url, site).host === host).slice(0, CATEGORIES);
  let failed: unknown;
  const pages = await Promise.all(
    categories.map((c) => scrape(new URL(c.url, site).href, [productsFormat], CATEGORY_MS).catch((e) => (console.error("category page failed", c.url, e), (failed ??= e), null))),
  );
  const all = [...pages.flatMap((p, i) => productsFromPage(p, site, categories[i].name.trim().slice(0, 60))), ...productsFromPage(page, site, null)];
  const seen = new Set<string>();
  // A page with no products counts too: Patagonia shows automated visitors a "system maintenance" page, with status 200.
  const missed = pages.filter((p) => !p?.json?.products?.length).length;
  const why = failed ? explain(failed) : "They showed no products to our reader: some stores block automated visits.";
  return {
    products: all.filter((p) => !seen.has(p.externalId) && seen.add(p.externalId)),
    problem: missed ? ([`${missed} of ${categories.length} category pages couldn't be read, so some products may be missing.`, why] as Note) : null,
  };
}

export async function collect(origin: string): Promise<Raw> {
  const shopify = await fetchShopify(origin);
  let failed: unknown;
  const page = await scrape(origin, ["branding", "markdown", ...(shopify ? [] : [productsFormat])]).catch((e) => {
    console.error("firecrawl scrape failed", origin, e);
    failed = e;
    return null;
  });
  if (!shopify && !page) throw new Error(`Couldn't read this site. ${explain(failed)}`);
  const crawled = shopify ? null : await crawlProducts(page, origin);
  const products = shopify?.products ?? crawled!.products;
  const problems = [
    page ? null : (["Couldn't read the homepage, so the logo, colors and fonts are missing.", explain(failed)] as Note),
    crawled?.problem ?? null,
    products.length ? null : (["No products were found on the store's homepage or its category pages.", ""] as Note),
  ];
  return { shopify, page, products, problems: problems.filter((p) => p !== null) };
}

/** Raw research is shared across workspaces per domain for a day; it holds only public store data. */
async function collectCached(domain: string, origin: string): Promise<Raw> {
  const cache = admin();
  const { data, error } = await cache.from("store_cache").select("data, fetched_at").eq("domain", domain).maybeSingle();
  if (error) console.error("store cache unavailable", domain, error.message);
  if (data && Date.now() - Date.parse(data.fetched_at) < CACHE_MS) return data.data as unknown as Raw;
  const raw = await collect(origin);
  const { error: saveError } = await cache
    .from("store_cache")
    .upsert({ domain, data: raw as unknown as NonNullable<Json>, fetched_at: new Date().toISOString() });
  if (saveError) console.error("store cache not saved", domain, saveError.message);
  return raw;
}

/** A logo is flat (real ones measured 1 to 41 colors, a campaign banner 398) and big enough to print (a favicon is not). */
const LOGO_COLORS = 100;
const LOGO_MIN_PX = 120;

async function isLogo(url: string) {
  const res = await safeFetch(url, {}, 10_000);
  if (!res.ok) return false;
  const img = sharp(Buffer.from(await res.arrayBuffer()), { density: 72 });
  const { format, width = 0, height = 0 } = await img.metadata();
  const { data } = await img.resize(96, 96, { fit: "inside" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const colors = new Set<number>();
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 128) colors.add(((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4));
  return (format === "svg" || Math.max(width, height) >= LOGO_MIN_PX) && colors.size <= LOGO_COLORS;
}

/** Firecrawl's branding sometimes names a homepage banner as the logo: the first candidate that is one. None makes the checkpoint ask. */
async function pickLogo(b?: Branding) {
  const https = (u?: string) => (u?.startsWith("http") ? u.replace(/^http:/, "https:") : null);
  for (const url of new Set([b?.logo, b?.images?.logo, b?.images?.favicon].map(https))) if (url && (await isLogo(url).catch(() => false))) return url;
  return null;
}

function brandFonts(b?: Branding) {
  const font = (role: string) => b?.fonts?.find((f) => f.role === role)?.family;
  const heading = font("heading") ?? font("body");
  return heading ? { heading, body: font("body") ?? heading } : null;
}

/** The model is asked for a few short items; a longer list or line is cut here, not trusted. */
/** Up to n items, one per line, each cut at a word so no fact ends mid-word. */
const lines = (items: string[] | undefined, n: number) => (items?.length ? items.slice(0, n).map((s) => (s = s.trim()).length > 80 ? s.slice(0, 81).replace(/\s+\S*$/, "") : s).join("\n") : null);

/** The scraper sometimes names a brand by its handle ("thenorthface-us"): then the page title's last part ("… | The North Face") reads better. */
function brandName(raw: Raw) {
  const named = raw.page?.branding?.brandName ?? raw.shopify?.meta.name;
  const titled = raw.page?.metadata?.title?.split(/\s[|–—-]\s/).pop()?.trim();
  return named && !/^[a-z0-9-]+$/.test(named) ? named : titled || named;
}

function buildKit(raw: Raw, p: Profile | null, logo: string | null, fonts: Field<Fonts>): Kit {
  const b = raw.page?.branding;
  const hex = (c?: string) => (c && /^#[0-9a-f]{3,8}$/i.test(c) ? c : null);
  const primary = hex(b?.colors?.primary);
  return {
    name: field(brandName(raw), "scraped"),
    logo: field(logo, "scraped"),
    colors: field(
      primary ? {
        primary,
        secondary: hex(b?.colors?.secondary),
        accent: hex(b?.colors?.accent),
        background: hex(b?.colors?.background) ?? "#FFFFFF",
        text: hex(b?.colors?.textPrimary) ?? "#111111",
      } : null,
      "scraped",
    ),
    fonts,
    category: field(p?.category, "inferred"),
    valueProp: field(p?.valueProp, "inferred", p?.evidence.valueProp),
    voice: field(p?.voice, "inferred", p?.evidence.voice),
    audience: field(p?.audience, "inferred", p?.evidence.audience),
    tagline: field(p?.tagline, "scraped"),
    proof: field(lines(p?.proof, 4), "scraped"),
    offers: field(lines(p?.offers, 3), "scraped"),
  };
}

const PRODUCT_BATCH = 100;

export const STEPS = ["store", "identity", "products", "positioning", "strategy"] as const;

/**
 * Each step is saved as it completes, so the marketer watches the brand appear (logo, colors, products, the creative
 * director's first observation) instead of a spinner. The first creative brief is drafted at the end.
 */
export async function research(db: SupabaseClient<Database>, brand: BrandRow) {
  const step = async (n: number, patch: Database["public"]["Tables"]["brands"]["Update"] = {}) => {
    const { error } = await db.from("brands").update({ progress: [...STEPS.slice(0, n)], ...patch }).eq("id", brand.id);
    if (error) throw new Error(`Saving research failed: ${error.message}`);
  };
  try {
    await step(0);
    const raw = await collectCached(brand.domain, brand.url);
    const notes: Note[] = [...(raw.problems ?? [])];
    const scraped = brandFonts(raw.page?.branding);
    const [logo, fonts] = await Promise.all([
      pickLogo(raw.page?.branding),
      freeFonts(scraped).catch((e) => (notes.push(["No free stand-ins for the brand's fonts, so ads use Inter.", explain(e)]), field(scraped, "scraped"))),
    ]);
    let kit = mergeKit(brand.kit as Partial<Kit>, buildKit(raw, null, logo, fonts));
    await step(2, { kit: kit as unknown as NonNullable<Json> });
    // Products the store no longer lists (or listed under another id) drop out of suggestions and search; campaigns keep theirs.
    if (raw.products.length) {
      const { error } = await db.from("products").update({ available: false }).eq("brand_id", brand.id);
      if (error) throw new Error(`Saving products failed: ${error.message}`);
    }
    // ~270 KB batches, each tried twice: requests of a few megabytes to the database drop under load.
    for (let i = 0; i < raw.products.length; i += PRODUCT_BATCH) {
      const rows = raw.products.slice(i, i + PRODUCT_BATCH).map((p) => ({
        brand_id: brand.id,
        external_id: p.externalId,
        title: p.title,
        description: p.description,
        url: p.url,
        product_type: p.productType,
        tags: p.tags,
        price: p.price,
        compare_at_price: p.compareAtPrice,
        currency: raw.shopify?.meta.currency ?? null,
        available: p.available,
        images: p.images,
        // Found again from the store's current photos when next needed; ads already made keep their own file.
        hero: null,
      }));
      const save = () => db.from("products").upsert(rows, { onConflict: "brand_id,external_id" });
      const { error } = await save().then((r) => (r.error ? save() : r));
      if (error) throw new Error(`Saving products failed: ${error.message}`);
    }
    await step(3);
    const profile = await extractProfile({
      name: brandName(raw),
      description: raw.shopify?.meta.description ?? raw.page?.metadata?.description,
      markdown: raw.page?.markdown,
      products: raw.products.map((p) => p.title),
    }).catch((e) => {
      console.error("profile extraction failed", e);
      notes.push(["Couldn't work out the brand's voice, audience, tagline and offers.", explain(e)]);
      return null;
    });
    kit = mergeKit(brand.kit as Partial<Kit>, buildKit(raw, profile, logo, fonts));
    await step(4, { kit: kit as unknown as NonNullable<Json>, insight: profile?.insight ?? null, report: completeness(kit, raw.products) });
    await draftCampaign(db, { id: brand.id, kit: kit as unknown as NonNullable<Json> }).catch((e) => {
      console.error("brief failed", brand.domain, e);
      notes.push(["Couldn't plan the first campaign (\"Plan a new campaign\" tries again).", explain(e)]);
    });
    await step(5, { status: "ready", error: summary(notes) || null });
  } catch (e) {
    console.error("research failed", brand.domain, e);
    await db.from("brands").update({ status: "failed", error: explain(e) }).eq("id", brand.id);
  }
}
