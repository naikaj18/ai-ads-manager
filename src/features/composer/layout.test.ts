import { describe, expect, it } from "vitest";
import { field } from "@/core/kit";
import { headlineSize, planLayout, priceBadge } from "./layout";

describe("layout", () => {
  it("shows a price badge only for a real store discount", () => {
    expect(priceBadge({ price: 12.99, compareAtPrice: 32.99, currency: "USD" })).toEqual({ price: "$12.99", was: "$32.99" });
    expect(priceBadge({ price: 40, compareAtPrice: 40, currency: "USD" })).toBeNull();
    expect(priceBadge({ price: 40, compareAtPrice: null, currency: "USD" })).toBeNull();
  });

  it("uses brand colors with readable text", () => {
    const kit = { colors: field({ primary: "#8FE8B3", secondary: null, accent: null, background: "#FFFFFF", text: "#000000" }, "scraped") };
    const layout = planLayout(kit, { headline: "Stop the drop", cta: "Shop now", scene: "cafe" }, null, { path: "w/logo.png", light: true });
    expect(layout.colors).toMatchObject({ cta: "#8FE8B3", ctaText: "#111111", text: "#000000", logoPanel: "#111111" });
    expect(layout.badge).toBeNull();
  });

  it("shrinks long headlines to stay within three lines", () => {
    expect(headlineSize("Stop the drop")).toBe(96);
    expect(headlineSize("A comfy finger loop that keeps your phone safe all day long")).toBeLessThan(96);
  });
});
