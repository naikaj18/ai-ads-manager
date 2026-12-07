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
});
