import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { planLayers } from "./layers";
import { render } from "./render";

vi.mock("server-only", () => ({}));

describe("render", () => {
  it("picks the brand name's color from behind the logo, apart from the copy's", async () => {
    // A dark roof behind the logo, a light sky behind the copy: the Thursday Boots ad that drew the name dark on dark.
    const background = await sharp({ create: { width: 1080, height: 1920, channels: 3, background: "#eeeeee" } })
      .composite([{ input: { create: { width: 1080, height: 175, channels: 3, background: "#2a1d14" } }, top: 0, left: 0 }])
      .png()
      .toBuffer();
    const copy = { headline: "Santa's boots are getting jealous.", description: "Work-boot durability.", cta: "Shop boots", scene: "" };
    const l = planLayers({ name: { value: "Thursday Boot Company", source: "scraped", locked: false, evidence: null } }, copy, null, null);

    const auto = await render(l, { background, product: null, logo: null });
    expect(auto.drawn).toMatchObject({ ink: "#141414", logoInk: "#ffffff" });

    const recolored = await render({ ...l, style: { ...l.style, ink: "#cc0000" } }, { background, product: null, logo: null });
    expect(recolored.drawn).toMatchObject({ ink: "#cc0000", logoInk: "#ffffff" });
  }, 20000);

  it("draws a one-ink logo in the color that reads on the ad, with no backing", async () => {
    const background = await sharp({ create: { width: 1080, height: 1920, channels: 3, background: "#202024" } }).png().toBuffer();
    const logo = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="64"><rect width="200" height="64" fill="#000"/></svg>`)).png().toBuffer();
    const copy = { headline: "Weekday commute.", description: "", cta: "Shop", scene: "" };
    const l = planLayers({ name: { value: "The North Face", source: "scraped", locked: false, evidence: null } }, copy, null, "logo.png");
    const { png, drawn } = await render({ ...l, price: null }, { background, product: null, logo });
    expect(drawn).toMatchObject({ logoInk: "#ffffff", plate: null, mono: true });
    const { data, info } = await sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true });
    // Inside the logo's rectangle, at the frame's logo spot.
    expect(data[(64 + 32) * info.width + 64 + 60]).toBeGreaterThan(240);
  }, 20000);

  it("fades the product's shadow softly, with no hard-edged band under it", async () => {
    const background = await sharp({ create: { width: 1080, height: 1920, channels: 3, background: "#ffffff" } }).png().toBuffer();
    const product = await sharp({ create: { width: 600, height: 400, channels: 4, background: "#202020ff" } }).png().toBuffer();
    const copy = { headline: "Sharp boots.", description: "", cta: "Shop", scene: "" };
    const l = planLayers({}, copy, { price: null, compare_at_price: null, currency: null, hero: { path: "p", kind: "cutout" } }, null, "plain");
    const { png } = await render({ ...l, price: null }, { background, product, logo: null });
    // Down the middle and across, from the product's base outward: no step between neighbouring pixels.
    const { data, info } = await sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => data[y * info.width + x];
    // Down to just above the button.
    const steps = [...Array(75).keys()].map((d) => Math.abs(at(540, 1491 + d) - at(540, 1492 + d)));
    const across = [...Array(538).keys()].map((d) => Math.abs(at(540 + d, 1500) - at(541 + d, 1500)));
    expect(Math.max(...steps, ...across)).toBeLessThanOrEqual(10);
  }, 20000);

  it("leaves out the shadows, logo and price the marketer removed", async () => {
    const background = await sharp({ create: { width: 1080, height: 1920, channels: 3, background: "#ffffff" } }).png().toBuffer();
    const product = await sharp({ create: { width: 600, height: 400, channels: 4, background: "#202020ff" } }).png().toBuffer();
    const copy = { headline: "Sharp boots.", description: "", cta: "Shop", scene: "" };
    const l = planLayers({ name: { value: "Thursday", source: "scraped", locked: false, evidence: null } }, copy, { price: 99, compare_at_price: null, currency: "USD", hero: { path: "p", kind: "cutout" } }, null, "plain");
    const { png } = await render({ ...l, hide: ["shadow", "logo", "price"] }, { background, product, logo: null });
    const { data, info } = await sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true });
    const dark = (left: number, top: number, w: number, h: number) =>
      [...Array(h).keys()].some((y) => [...Array(w).keys()].some((x) => data[(top + y) * info.width + left + x] < 240));
    // Just below the product's base, where its shadow falls; the logo's corner; the left of the button row, where the price sat.
    expect(dark(300, 1495, 480, 40)).toBe(false);
    expect(dark(40, 40, 400, 110)).toBe(false);
    expect(dark(0, 1580, 300, 116)).toBe(false);
  }, 20000);
});
