import { describe, expect, test } from "vitest";
import { completeness, field, mergeKit, type Kit } from "./kit";

const kit = (overrides: Partial<Kit> = {}): Kit => ({
  name: field("Loopy", "scraped"),
  logo: field("https://x/logo.png", "scraped"),
  colors: field({ primary: "#8FE8B3", secondary: null, accent: null, background: "#FFFFFF", text: "#000000" }, "scraped"),
  fonts: field({ heading: "Exo2", body: "Roboto" }, "scraped"),
  category: field("Phone cases", "inferred"),
  valueProp: field("Stop dropping your phone", "inferred"),
  voice: field("Playful", "inferred"),
  audience: field("Phone users", "inferred"),
  tagline: field("Never drop your phone", "scraped"),
  proof: field("Lifetime warranty", "scraped"),
  offers: field("Free shipping over $50", "scraped"),
  ...overrides,
});

describe("mergeKit", () => {
  test("keeps locked user values and refreshes the rest", () => {
    const prev = { voice: { value: "Bold", source: "user" as const, locked: true, evidence: null }, name: field("Old", "scraped") };
    const merged = mergeKit(prev, kit());
    expect(merged.voice.value).toBe("Bold");
    expect(merged.name.value).toBe("Loopy");
  });

  test("keeps what an earlier run found when this run finds nothing", () => {
    const merged = mergeKit({ voice: field("Bold", "inferred") }, kit({ voice: field<string>(null, "inferred") }));
    expect(merged.voice.value).toBe("Bold");
  });
});

describe("completeness", () => {
  test("lists missing fields and photo gaps", () => {
    expect(completeness(kit({ logo: field<string>(null, "scraped") }), [{ images: [] }])).toEqual({
      products: 1,
      withImages: 0,
      missing: ["logo", "productPhotos"],
    });
    expect(completeness(kit(), []).missing).toEqual(["products"]);
  });
});
