import "server-only";
import { generateText } from "ai";
import sharp, { type Sharp } from "sharp";
import { MODELS } from "@/adapters/llm";
import { far } from "@/core/color";
import { backdropSvg } from "@/features/composer/backdrop";
import { frameOf, type Box, type Frame, type Layers, type Palette } from "@/features/composer/layers";

/** Where the headline and the product go in the frame. */
const spots = (f: Frame) => (f.layout === "side" ? { copy: "The left part", product: "on the right" } : { copy: "The upper part", product: "in the middle" });
/** The headline's area: softer, yet the same scene (asked as "out of focus", models painted a blurred band). */
const quiet = (f: Frame) =>
  `${spots(f).copy} of the same photograph is calmer and softer (sky, a wall, distant background) because a headline sits there: the scene simply continues, never a separate strip.`;

/** Layer 1 for a card or a brand ad: a scene with no product in it, painted from the brief. */
export function backgroundPrompt(scene: string, stage: "card" | "none", feedback: string[], f: Frame) {
  return [
    `An advertising photograph, ${f.paint.shape}, used as the background plate of a product ad.`,
    scene,
    stage === "card"
      ? `The frame stays simple and uncluttered ${spots(f).product}, because a product photo will be placed there later.`
      : "The frame can carry the mood of the scene, with nothing that competes with a headline.",
    quiet(f),
    "It is one continuous photograph from edge to edge: no bands, seams, borders, panels, blurred strips or flat blocks of color.",
    "Shallow depth of field, soft natural light, high-end commercial photography.",
    "No products, no phones, no devices, no packaging, no people, no hands, no text, no letters, no logos.",
    feedback.length ? `The marketer asked for these changes to earlier versions:\n- ${feedback.join("\n- ")}` : "",
    feedback.length && stage === "card" ? `Anything they ask to see stands low in the frame and to one side, where the product photo ${spots(f).product} won't cover it.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Layer 1 painted around the real product, so the scene's surface, shadow, light and colors are made for it. */
export function aroundPrompt(scene: string, feedback: string[], f: Frame, shadow = true) {
  return [
    `The image is a real product photo placed on a blank grey canvas, at its final position and size in a ${f.paint.shape} ad.`,
    "Turn the blank canvas into a high-end commercial product photograph built around this exact product:",
    scene,
    "Keep the product exactly as it is: same position, size, angle, shape, colors and printing. Do not redraw, move, resize, recolor, crop or duplicate it, and put nothing in front of it.",
    "If a model wears the product, keep them exactly as they are too: they stand naturally in the scene with their feet on the ground, and where the photo cuts their body off, continue it below.",
    "Match the camera to how the product was photographed: an item shot from above (clothing laid flat, a wallet) lies flat on a surface seen from above; an item shot from the side stands on a surface seen from the side. Adapt the setting to that camera angle.",
    `It rests on a real surface${shadow ? " with a soft, realistic contact shadow" : ", with no shadow beneath or around it (the marketer asked for none)"}, and the scene's light direction, color temperature and perspective match the light already on the product. Choose colors that flatter it.`,
    quiet(f),
    "One continuous photograph from edge to edge: no bands, seams, borders, panels or blurred strips. No text, letters or logos, no other people or hands, no other products and no second copy of this product.",
    feedback.length ? `The marketer asked for these changes to earlier versions:\n- ${feedback.join("\n- ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Rows painted above the frame: the frame is the vertical middle of the painting. */
const offset = (f: Frame) => Math.round((f.paint.h - f.h) / 2);

/**
 * Geometry must line up with the layout: the model's output is stretched to the painting's size (its native ratio is
 * within 3% of ours), never cropped sideways, then the frame is cut from its middle.
 */
async function paint(prompt: string, model: string, f: Frame, image?: Buffer) {
  const result = await generateText({
    model,
    providerOptions: { google: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: f.paint.ratio } } },
    messages: [{ role: "user", content: [{ type: "text", text: prompt }, ...(image ? [{ type: "file" as const, data: image, mediaType: "image/png" }] : [])] }],
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(90_000),
  });
  const out = result.files.find((file) => file.mediaType.startsWith("image/"));
  if (!out) throw new Error(`${model} returned no image`);
  const painting = await sharp(Buffer.from(out.uint8Array)).resize(f.w, f.paint.h, { fit: "fill" }).png().toBuffer();
  return sharp(painting).extract({ left: 0, top: offset(f), width: f.w, height: f.h }).png().toBuffer();
}

/** Gemini Flash, then Pro if Flash fails. */
export const paintBackground = (prompt: string, f: Frame) => paint(prompt, MODELS.image, f).catch(() => paint(prompt, MODELS.imageBackup, f));

/** Mean difference per channel between the model's product and ours, over our opaque pixels. */
async function drift(scene: Buffer, product: Buffer, box: Box) {
  const a = await sharp(scene).extract(box).removeAlpha().raw().toBuffer();
  const { data: b } = await sharp(product).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let sum = 0;
  let n = 0;
  for (let i = 0, j = 0; j < b.length; i += 3, j += 4)
    if (b[j + 3] > 200) {
      sum += Math.abs(a[i] - b[j]) + Math.abs(a[i + 1] - b[j + 1]) + Math.abs(a[i + 2] - b[j + 2]);
      n += 3;
    }
  return n ? sum / n : 0;
}

/** Above this the model moved or redrew the product, and our pixels on top would leave its copy showing (kept ones measure 8-25). */
const MAX_DRIFT = 40;

/**
 * The product placed at its box on a blank canvas, and the scene painted around it: Pro first (richer scenes),
 * then Flash. The original pixels are drawn back on top by the renderer.
 */
export async function paintAround(product: Buffer, box: Box, prompt: string, f: Frame) {
  const sized = await sharp(product).resize(box.width, box.height).png().toBuffer();
  const placed = await sharp({ create: { width: f.w, height: f.paint.h, channels: 3, background: "#cfccc6" } })
    .composite([{ input: sized, left: box.left, top: box.top + offset(f) }])
    .png()
    .toBuffer();
  const attempt = async (model: string) => {
    const scene = await paint(prompt, model, f, placed);
    const d = await drift(scene, sized, box);
    if (d > MAX_DRIFT) throw new Error(`${model} moved the product (drift ${Math.round(d)})`);
    return scene;
  };
  return attempt(MODELS.imageBackup).catch((e) => {
    console.error("painting around the product with Pro failed, trying Flash", e);
    return attempt(MODELS.image);
  });
}

/** A fine grain over a flat or soft backdrop, so it never bands and reads as paper. */
const grained = async (base: Sharp, f: Frame) =>
  base
    .composite([
      {
        input: await sharp({ create: { width: f.w, height: f.h, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 4 } } }).greyscale().png().toBuffer(),
        blend: "soft-light",
      },
    ])
    .png()
    .toBuffer();

/** The no-AI background: the brand's backdrop, or the solid color the marketer asked for. */
export const plainBackground = (l: Layers) => (l.background.canvas && !l.composition ? canvas(l.background.canvas, frameOf(l)) : grained(sharp(Buffer.from(backdropSvg(l))), frameOf(l)));

/**
 * A product photo's own colors, for a backdrop in them: its most common color, livelier ones counting more, then the
 * most common ones far from it. The transparent or white around a product is left out.
 */
export async function photoPalette(img: Buffer): Promise<Palette> {
  const data = await sharp(img).resize(64, 64, { fit: "inside" }).ensureAlpha().raw().toBuffer();
  const buckets = new Map<number, number[]>();
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, alpha] = data.subarray(i, i + 4);
    if (alpha < 200 || Math.min(r, g, b) > 235) continue;
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const [n = 0, sr = 0, sg = 0, sb = 0] = buckets.get(key) ?? [];
    buckets.set(key, [n + 1, sr + r, sg + g, sb + b]);
  }
  const counted = [...buckets.values()].reduce((sum, [n]) => sum + n, 0);
  // A color on under 2% of the product is edge blending or a speck, not one of its colors.
  const colors = [...buckets.values()]
    .filter(([n]) => n >= counted / 50)
    .map(([n, r, g, b]) => ({ hex: "#" + [r, g, b].map((v) => Math.round(v / n).toString(16).padStart(2, "0")).join(""), n, lively: n * (1 + (2 * (Math.max(r, g, b) - Math.min(r, g, b))) / n / 255) }))
    .toSorted((x, y) => y.lively - x.lively);
  const primary = colors[0]?.hex ?? "#808080";
  const others = colors.filter((c) => far(c.hex, primary) > 90).toSorted((x, y) => y.n - x.n);
  return { primary, accent: others[0]?.hex ?? null, secondary: others.find((c) => far(c.hex, others[0].hex) > 90)?.hex ?? null };
}

/** A composition's solid canvas; with upper, that color down to where the product stands. */
export const canvas = (color: string, f: Frame, upper?: string) =>
  grained(
    sharp(
      Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${f.w}" height="${f.h}"><rect width="100%" height="100%" fill="${color}"/>${upper ? `<rect width="100%" height="${f.product.base}" fill="${upper}"/>` : ""}</svg>`,
      ),
    ),
    f,
  );
