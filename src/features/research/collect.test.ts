import { describe, expect, it, vi } from "vitest";
import { scrape, type Page } from "@/adapters/firecrawl";
import { collect } from ".";

vi.mock("server-only", () => ({}));
vi.mock("@/adapters/db/admin", () => ({ admin: vi.fn() }));
vi.mock("@/features/brief", () => ({ draftCampaign: vi.fn() }));
vi.mock("./extract", () => ({ extractProfile: vi.fn(), freeFonts: vi.fn() }));
vi.mock("@/adapters/shopify", () => ({ fetchShopify: async () => null }));
vi.mock("@/adapters/firecrawl", () => ({ productsFormat: {}, scrape: vi.fn() }));

const pages: Record<string, Page> = {
  // patagonia.com answers from www.patagonia.com, and links its categories there.
  "https://patagonia.com": {
    metadata: { url: "https://www.patagonia.com/home/" },
    json: { products: [], categories: [{ name: "Jackets", url: "https://www.patagonia.com/shop/category/jackets" }, { name: "Elsewhere", url: "https://other.com/shop" }] },
  },
  "https://www.patagonia.com/shop/category/jackets": { json: { products: [{ title: "Nano Puff", url: "/product/nano-puff.html", price: 249 }] } },
  "https://empty.com": { json: { products: [], categories: [{ name: "Jackets", url: "/shop/jackets" }] } },
  // What a store that blocks automated visits shows instead of its products.
  "https://empty.com/shop/jackets": { markdown: "We're working on it. System maintenance is in progress.", json: { products: [] } },
};
vi.mocked(scrape).mockImplementation(async (url) => pages[url]);

describe("collect", () => {
  it("reads the categories of the address a store redirects to, and no other site's", async () => {
    const raw = await collect("https://patagonia.com");
    expect(vi.mocked(scrape).mock.calls.map(([url]) => url)).toEqual(["https://patagonia.com", "https://www.patagonia.com/shop/category/jackets"]);
    expect(raw.products).toMatchObject([{ title: "Nano Puff", url: "https://www.patagonia.com/product/nano-puff.html", productType: "Jackets" }]);
    expect(raw.problems).toEqual([]);
  });

  it("says so when a category page shows no products, and when none are found", async () => {
    const raw = await collect("https://empty.com");
    expect(raw.products).toEqual([]);
    expect(raw.problems).toEqual([
      ["1 of 1 category pages couldn't be read, so some products may be missing.", "They showed no products to our reader: some stores block automated visits."],
      ["No products were found on the store's homepage or its category pages.", ""],
    ]);
  });
});
