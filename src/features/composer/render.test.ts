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

  it("grades an AI scene, and the product at a lighter strength so it keeps its true color", async () => {
    const grey = (width: number, height: number, channels: 3 | 4) => sharp({ create: { width, height, channels, background: "#404040" } }).png().toBuffer();
    const copy = { headline: "Cinema at home.", description: "", cta: "Shop", scene: "", grade: "teal" as const };
    const hero = { path: "p.png", kind: "cutout" as const };
    const l = planLayers({}, copy, { price: null, compare_at_price: null, currency: null, hero }, null);
    const { png } = await render(l, { background: await grey(1080, 1920, 3), product: await grey(300, 300, 4), logo: null });
    /** Blue minus red, averaged over a 40 px patch (grain averages out). */
    const cast = async (left: number, top: number) => {
      const { channels: c } = await sharp(await sharp(png).extract({ left, top, width: 40, height: 40 }).toBuffer()).stats();
      return c[2].mean - c[0].mean;
    };
    const [scene, product] = await Promise.all([cast(520, 1800), cast(520, 1380)]);
    expect(scene).toBeGreaterThan(8);
    expect(product).toBeGreaterThan(0);
    expect(product).toBeLessThan(scene / 2);
  }, 20000);
});
