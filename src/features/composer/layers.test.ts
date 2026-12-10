import { describe, expect, it } from "vitest";
import {
  blurOf,
  CARD_BLUR,
  COMPOSITIONS,
  posterHeadline,
  copyBlock,
  fitsScene,
  focusOf,
  frameOf,
  FRAMES,
  headlineSize,
  offerBadge,
  planLayers,
  priceTag,
  productBox,
  SCENE_BLUR,
  textBottom,
  tidyHeadline,
  type Composition,
  type Layers,
} from "./layers";

describe("priceTag", () => {
  it("shows the was-price only for a real discount", () => {
    expect(priceTag({ price: 37.99, compare_at_price: 42.99, currency: "USD" })).toEqual({ now: "$37.99", was: "$42.99" });
    expect(priceTag({ price: 40, compare_at_price: 40, currency: "USD" })).toEqual({ now: "$40", was: null });
    expect(priceTag({ price: null, compare_at_price: 10, currency: "USD" })).toBeNull();
  });
});

describe("layout", () => {
  const copy = { headline: "Get a grip.", description: "A comfy finger loop that stops the drop.", cta: "Shop Now" };

  it("shrinks long headlines to fit three lines", () => {
    expect(headlineSize("Get a grip.")).toBe(128);
    expect(headlineSize("Made for every coffee run, commute and weekend away")).toBeLessThan(100);
  });

  it("keeps a Poster's longest word in its column: a word can't wrap", () => {
    // "commute." set at 216px in Inter ExtraBold measures 1053px; the column is 936px.
    const size = headlineSize("Weekday commute.", frameOf({ composition: "poster" }));
    expect(size).toBeLessThanOrEqual(168);
    expect(size).toBeGreaterThanOrEqual(148);
  });

  it("never lets the product overlap the text, the button or leave the frame, in every format", () => {
    for (const f of Object.values(FRAMES))
      for (const kind of ["cutout", "card"] as const)
        for (const scale of [0.7, 1, 1.2])
          for (const size of [{ width: 600, height: 1000 }, { width: 1200, height: 500 }]) {
            const box = productBox({ path: "p", kind, scale }, size, { copy }, f);
            if (f.layout === "side") expect(box.left).toBeGreaterThan(f.margin + f.textW);
            else expect(box.top).toBeGreaterThan(textBottom({ copy }, f));
            expect(box.top).toBeGreaterThanOrEqual(0);
            expect(box.top + box.height).toBeLessThan(f.cta.row && f.layout === "side" ? f.h : f.cta.top);
            expect(box.left).toBeGreaterThanOrEqual(0);
            expect(box.left + box.width).toBeLessThanOrEqual(f.w);
          }
  });

  it("runs a cut-off product off the bottom of the frame, below the copy, in every format; a framed photo never bleeds", () => {
    for (const f of Object.values(FRAMES)) {
      const box = productBox({ path: "p", kind: "cutout", scale: 1, bleed: true }, { width: 800, height: 1000 }, { copy }, f);
      expect(box.top + box.height).toBe(f.h);
      if (f.layout === "side") expect(box.left).toBeGreaterThan(f.margin + f.textW);
      else expect(box.top).toBeGreaterThan(textBottom({ copy }, f));
      const card = productBox({ path: "p", kind: "card", scale: 1, bleed: true }, { width: 800, height: 1000 }, { copy }, f);
      expect(card.top + card.height).toBe(f.product.base - 20);
    }
  });

  it("keeps a story's copy and button out of the app's top and bottom UI", () => {
    expect(FRAMES.story.logo.top).toBeGreaterThanOrEqual(250);
    expect(FRAMES.story.cta.top + 80 + 26 + FRAMES.story.cta.h).toBeLessThanOrEqual(FRAMES.story.h - 340);
  });

  it("grows a wide product when asked for a larger one", () => {
    const wide = { width: 1200, height: 500 };
    expect(productBox({ path: "p", kind: "cutout", scale: 1.2 }, wide, { copy }).width).toBeGreaterThan(productBox({ path: "p", kind: "cutout", scale: 1 }, wide, { copy }).width);
  });
});

describe("fitsScene", () => {
  const copy = { headline: "Get a grip.", description: "A comfy finger loop.", cta: "Shop Now" };
  const product = { path: "p", kind: "cutout" as const, scale: 1, box: productBox({ path: "p", kind: "cutout", scale: 1 }, { width: 600, height: 1000 }, { copy }) };
  const painted = { background: { prompt: "", path: null, color: "#fff", grounded: true }, product, copy } as Layers;

  it("keeps a scene painted around the product while the product stays put and the copy stays above it", () => {
    expect(fitsScene({ ...painted, copy: { ...copy, cta: "Buy now" } }, painted)).toBe(true);
    expect(fitsScene({ ...painted, product: { ...product, scale: 1.2 } }, painted)).toBe(false);
    expect(fitsScene({ ...painted, copy: { ...copy, headline: "A much longer headline that wraps onto three full lines here" } }, painted)).toBe(false);
  });

  it("keeps a landscape scene when the copy changes, since the copy sits beside the product", () => {
    const wide = { ...painted, format: "landscape" as const, copy: { ...copy, headline: "A much longer headline that wraps onto three full lines here" } };
    expect(fitsScene(wide, { ...painted, format: "landscape" })).toBe(true);
  });

  it("keeps the scene when the product box comes back with its keys in another order", () => {
    const { left, top, width, height } = product.box;
    expect(fitsScene({ ...painted, place: { product: { height, width, top, left } } }, painted)).toBe(true);
  });

  it("repaints when the marketer moves the product, not when they move or resize the copy", () => {
    expect(fitsScene({ ...painted, place: { product: { ...product.box, left: product.box.left + 40 } } }, painted)).toBe(false);
    expect(fitsScene({ ...painted, place: { product: product.box, copy: { x: 72, y: 900, scale: 1.4 } } }, painted)).toBe(true);
  });

  it("keeps the scene when an offer badge still clears the product, repaints when it pushes the copy into it", () => {
    expect(textBottom({ copy: { ...copy, offer: "20% off" } })).toBe(textBottom({ copy }) + offerBadge(FRAMES.interstitial).height + offerBadge(FRAMES.interstitial).gap);
    const tight = { ...painted, product: { ...product, box: { ...product.box, top: textBottom({ copy }) + 40 } } };
    expect(fitsScene({ ...tight, copy: { ...copy, offer: "20% off" } }, tight)).toBe(false);
  });

  it("always fits a scene painted without the product", () => {
    const loose = { ...painted, background: { ...painted.background, grounded: false } };
    expect(fitsScene({ ...loose, product: { ...product, scale: 1.2 } }, loose)).toBe(true);
  });
});

describe("blurOf and focusOf", () => {
  const product = { path: "p", kind: "cutout" as const, scale: 1 };
  const scene = { background: { prompt: "", path: "s", color: "#fff", look: "scene" as const, grounded: true }, product } as Layers;
  const box = { left: 100, top: 800, width: 400, height: 600 };

  it("blurs a scene by default, a framed photo or prints more, a brand-color ad never, and the marketer's value wins", () => {
    expect(blurOf(scene)).toBe(SCENE_BLUR);
    expect(blurOf({ ...scene, product: { ...product, kind: "card" } })).toBe(CARD_BLUR);
    expect(blurOf({ ...scene, background: { ...scene.background, card: "fan" } })).toBe(CARD_BLUR);
    expect(blurOf({ ...scene, background: { ...scene.background, look: "plain" } })).toBe(0);
    expect(blurOf({ ...scene, background: { ...scene.background, blur: 0 } })).toBe(0);
  });

  it("keeps the ground under a standing cut-out sharp, and only there", () => {
    expect(focusOf(scene, box)).toEqual({ cx: 300, cy: 1400, rx: 360, ry: 270 });
    expect(focusOf({ ...scene, product: { ...product, bleed: true } }, box)).toBeNull();
    expect(focusOf({ ...scene, product: { ...product, kind: "card" } }, box)).toBeNull();
    expect(focusOf({ ...scene, background: { ...scene.background, card: "print" } }, box)).toBeNull();
  });
});

describe("planLayers", () => {
  const copy = { headline: "Get a grip.", description: "", cta: "Shop", scene: "A desk" };
  const product = { price: 10, compare_at_price: null, currency: "USD", hero: { path: "p", kind: "cutout" as const } };

  it("keeps the chosen look and product, on either look; a brand ad has no product to show", () => {
    expect(planLayers({}, copy, product, null, "scene", "interstitial", 0, "fan").background).toMatchObject({ look: "scene", card: "fan" });
    expect(planLayers({}, copy, product, null, "plain", "interstitial", 0, "print").background).toMatchObject({ look: "plain", card: "print" });
    expect(planLayers({}, copy, null, null, "plain", "interstitial", 0, "print").background).not.toHaveProperty("card");
  });

  it("records the store photo each ad's product was prepared from", () => {
    expect(planLayers({}, copy, { ...product, hero: { ...product.hero, src: "https://shop.test/a.jpg" } }, null).product).toMatchObject({ path: "p", src: "https://shop.test/a.jpg" });
  });

  it("keeps the words the marketer typed in the brief locked, and none otherwise", () => {
    const locked = { headline: true, description: false, cta: true };
    expect(planLayers({}, { ...copy, locked }, product, null).locked).toEqual(locked);
    expect(planLayers({}, copy, product, null).locked).toEqual({ headline: false, description: false, cta: false });
  });

  it("gives a campaign's three brand-color ads different backdrops, and an AI scene none", () => {
    const made = [0, 1, 2].map((i) => planLayers({}, copy, product, null, "plain", "interstitial", i).background.backdrop);
    expect(made).toEqual(["studio", "aura", "bold"]);
    expect(planLayers({}, copy, product, null, "scene").background).not.toHaveProperty("backdrop");
  });
});

describe("compositions", () => {
  const product = { price: 10, compare_at_price: null, currency: "USD", hero: { path: "p", kind: "cutout" as const } };
  const longest = { headline: "Made for every coffee run, commute and weekend away", description: "A supporting line that runs as long as the brief allows it.", cta: "Shop now", scene: "", offer: "20% off" };
  const as = (composition: Composition, copy: Parameters<typeof planLayers>[1] = longest) => ({ ...planLayers({}, copy, product, null), composition });

  it("keeps the copy clear of the photo or product and above the button row, at the longest copy, in every composition", () => {
    for (const c of Object.keys(COMPOSITIONS) as Composition[]) {
      const l = as(c);
      const f = frameOf(l);
      const copy = copyBlock(l);
      const box = productBox({ ...l.product!, kind: f.photo ? "card" : "cutout" }, { width: 800, height: 1000 }, l, f);
      const [above, below] = box.top > copy.y ? [copy, { y: box.top }] : [box, copy];
      expect("bottom" in above ? above.bottom : above.top + above.height).toBeLessThan(below.y);
      expect(Math.max(copy.bottom, box.top + box.height)).toBeLessThan(f.cta.top);
      expect(f.w).toBe(1080);
      expect(f.h).toBe(1920);
    }
  });

  it("puts Detail's and Editorial's prepared photo in its band or frame, the cut-out elsewhere", () => {
    expect(productBox({ path: "p", kind: "card", scale: 1 }, { width: 10, height: 10 }, { copy: longest }, frameOf({ composition: "detail" }))).toEqual({ left: 0, top: 740, width: 1080, height: 920 });
    expect(productBox({ path: "p", kind: "card", scale: 1 }, { width: 10, height: 10 }, { copy: longest }, frameOf({ composition: "editorial" })).left).toBe(frameOf({ composition: "editorial" }).margin);
  });

  it("floats Studio's product centered, and never runs a model cut off at the thighs under Spotlight's copy", () => {
    const l = as("studio", { headline: "Short.", description: "", cta: "Shop now", scene: "" });
    const f = frameOf(l);
    const box = productBox({ path: "p", kind: "cutout", scale: 1 }, { width: 1000, height: 500 }, l, f);
    expect(Math.abs(box.top - (textBottom(l, f) + 40) - (f.product.base - box.top - box.height))).toBeLessThanOrEqual(1);
    const spot = productBox({ path: "p", kind: "cutout", scale: 1, bleed: true }, { width: 800, height: 1000 }, { copy: longest }, frameOf({ composition: "spotlight" }));
    expect(spot.top + spot.height).toBe(frameOf({ composition: "spotlight" }).product.base);
  });

  it("sets Poster's headline alone: no description, the approved headline or an intact phrase of it, the marketer's own as typed", () => {
    const f = frameOf({ composition: "poster" });
    expect(textBottom({ copy: longest }, f)).toBe(textBottom({ copy: { ...longest, description: "" } }, f));
    const poster = (headline: string, locked = false) => posterHeadline({ copy: { ...longest, headline }, locked: { headline: locked, description: false, cta: false } });
    expect(poster("Keep the grip.")).toBe("Keep the grip.");
    expect(poster("Keep the grip.\nStop the drop.")).toBe("Keep the grip.");
    expect(poster("Bold. Smooth.\nZero compromise.")).toBe("Bold. Smooth.");
    expect(poster("Keep the grip. Never the phone on the floor.")).toBe("Keep the grip.");
    expect(poster("Keep the grip.\nStop the drop.", true)).toBe("Keep the grip.\nStop the drop.");
  });

  it("never blurs a composition's canvas unless the marketer asks", () => {
    expect(blurOf(as("studio"))).toBe(0);
    const l = as("studio");
    expect(blurOf({ ...l, background: { ...l.background, blur: 6 } })).toBe(6);
  });
});

describe("tidyHeadline", () => {
  it("joins a break that strands one word, keeps a break between phrases", () => {
    expect(tidyHeadline("Soda that loves your gut\nback.")).toBe("Soda that loves your gut back.");
    expect(tidyHeadline("Cute case.\nSerious grip.")).toBe("Cute case.\nSerious grip.");
  });
});
