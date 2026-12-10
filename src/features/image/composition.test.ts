import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/features/brief", () => ({ clean: (s: string) => s }));
const model = vi.hoisted(() => ({ answer: { photo: -1, feature: "", same: false } }));
vi.mock("ai", () => ({ generateText: async () => ({ output: model.answer }), Output: { object: (o: unknown) => o } }));
const { banded, bandFit, detailBand, findDetail } = await import("./composition");

const band = { left: 0, top: 740, width: 1080, height: 920 };
const svg = (w: number, h: number, body: string) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`)).png().toBuffer();

describe("Detail's band", () => {
  it("fills the band only when that trims little, and shows a close-up of another shape whole", () => {
    expect(bandFit({ width: 1080, height: 920 }, band)).toEqual({ fit: "cover", zoom: 1 });
    expect(bandFit({ width: 1000, height: 920 }, band).fit).toBe("cover");
    expect(bandFit({ width: 720, height: 960 }, band)).toEqual({ fit: "contain", zoom: 920 / 960 });
  });

  it("draws a whole close-up on transparent margins, so the brand field shows beside it", async () => {
    const out = sharp(await detailBand(await svg(720, 960, `<rect width="720" height="960" fill="#e0662a"/>`), band));
    const { data, info } = await out.raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([1080, 920]);
    expect(data[3]).toBe(0);
    expect(data[(460 * 1080 + 540) * 4 + 3]).toBe(255);
  });
});

describe("findDetail", () => {
  const texture = (w: number, h: number) => svg(w, h, `<rect width="${w}" height="${h}" fill="#e0662a"/><rect x="${w / 3}" y="${h / 4}" width="${w / 4}" height="${h / 2}" rx="40" fill="#f2c9b0"/>`);
  const photos = async () => [
    { src: "whole", buf: await svg(800, 1000, `<rect width="800" height="1000" fill="#fff"/><rect x="250" y="150" width="300" height="700" rx="60" fill="#e0662a"/>`) },
    { src: "close", buf: await texture(1080, 1200) },
    { src: "tiny", buf: await texture(300, 300) },
  ];
  const pick = async (answer: typeof model.answer) => ((model.answer = answer), (await findDetail(await photos(), band, "Orange Shimmer", "Keep the grip."))?.src ?? null);

  it("takes the store's own close-up of the same product and color", async () => {
    expect(await pick({ photo: 1, feature: "the finger loop", same: true })).toBe("close");
  });

  it("refuses a whole product, an uncertain product or color, a photo too small for the band, and no pick", async () => {
    expect(await pick({ photo: 0, feature: "the finger loop", same: true })).toBeNull();
    expect(await pick({ photo: 1, feature: "the finger loop", same: false })).toBeNull();
    expect(await pick({ photo: 2, feature: "the finger loop", same: true })).toBeNull();
    expect(await pick({ photo: -1, feature: "", same: false })).toBeNull();
  });
});

describe("banded", () => {
  it("rejects a backdrop painted as flat panels, accepts a smooth sweep", async () => {
    const panels = await svg(1080, 1920, `<rect width="1080" height="1920" fill="#efe9df"/><rect y="640" width="1080" height="800" fill="#e2d6c4"/>`);
    const sweep = await svg(1080, 1920, `<defs><linearGradient id="g" x2="0" y2="1"><stop offset="0" stop-color="#f4efe6"/><stop offset="1" stop-color="#e4d9c8"/></linearGradient></defs><rect width="1080" height="1920" fill="url(#g)"/>`);
    expect(await banded(panels)).toBe(true);
    expect(await banded(sweep)).toBe(false);
  });
});
