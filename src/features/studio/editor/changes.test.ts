import { describe, expect, it } from "vitest";
import type { Layers } from "@/features/composer/layers";
import { changesOf } from "./changes";

const base = {
  copy: { headline: "Warm all winter", description: "Recycled down", cta: "Shop now" },
  price: { now: "$120", was: null },
  style: { heading: "Inter", body: "Inter", cta: "#111111", ctaText: "#ffffff" },
  background: { prompt: "", path: "bg", color: "#f8f7f4", look: "plain" },
} as unknown as Layers;

describe("changesOf", () => {
  it("is empty when nothing changed", () => {
    expect(changesOf(structuredClone(base), base)).toEqual({});
  });

  it("sends only what the marketer changed", () => {
    const l: Layers = {
      ...base,
      copy: { ...base.copy, headline: " Built for the cold " },
      style: { ...base.style, heading: "Fraunces" },
      type: { headline: { size: 140, align: "center" } },
      hide: ["description"],
      place: { logo: { x: 40, y: 60, scale: 1.2 } },
      background: { ...base.background, canvas: "#0a2540" },
    };
    expect(changesOf(l, base)).toEqual({
      copy: { headline: "Built for the cold" },
      colors: { heading: "Fraunces" },
      type: { headline: { size: 140, align: "center" } },
      hide: ["description"],
      place: { logo: { x: 40, y: 60, scale: 1.2 } },
      canvas: "#0a2540",
    });
  });

  it("removes a cleared price and offer, keeps an emptied headline as it was, resets a layout", () => {
    const placed: Layers = { ...base, copy: { ...base.copy, offer: "20% off" }, place: { cta: { x: 1, y: 2, scale: 1 } } };
    const l: Layers = { ...placed, copy: { ...placed.copy, headline: "  ", offer: undefined }, price: { now: " ", was: null }, place: undefined };
    expect(changesOf(l, placed)).toEqual({ price: null, offer: "", place: null });
  });
});
