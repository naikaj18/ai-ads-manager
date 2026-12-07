import "server-only";
import { generateText } from "ai";
import sharp from "sharp";
import { MODELS } from "@/adapters/llm";
import { CANVAS, type Box } from "@/features/composer/layers";

const STAGE: Record<"cutout" | "card" | "none", string> = {
  cutout:
    "An empty flat surface (tabletop, plinth or floor) fills the bottom third of the frame. A product will be placed standing in the middle of that surface later, so the center of the surface must stay completely empty.",
  card: "The middle of the frame stays simple and uncluttered, because a product photo will be placed there later.",
  none: "The middle of the frame can carry the mood of the scene, with nothing that competes with a headline.",
};

/** Layer 1: a scene with no product in it, so the real product can sit on top and move or resize freely. */
export function backgroundPrompt(scene: string, stage: keyof typeof STAGE, feedback: string[]) {
  return [
    "Vertical 9:16 advertising photograph used as the background plate of a product ad.",
    scene,
    STAGE[stage],
    "The upper part shows the same setting, softly out of focus and uncluttered (a plain wall, curtain, sky or window light), because a headline sits on it.",
    "It is one continuous photograph: no bands, borders, panels or flat blocks of color.",
    "Shallow depth of field, soft natural light, high-end commercial photography.",
    "No products, no phones, no devices, no packaging, no people, no hands, no text, no letters, no logos.",
    feedback.length ? `The marketer asked for these changes to earlier versions:\n- ${feedback.join("\n- ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Layer 1 painted around the real product, so the scene's surface, shadow, light and colors are made for it. */
export function aroundPrompt(scene: string, feedback: string[]) {
  return [
    "The image is a real product photo placed on a blank grey canvas, at its final position and size in a vertical 9:16 ad.",
    "Turn the blank canvas into a high-end commercial product photograph built around this exact product:",
    scene,
    "Keep the product exactly as it is: same position, size, angle, shape, colors and printing. Do not redraw, move, resize, recolor, crop or duplicate it, and put nothing in front of it.",
    "Match the camera to how the product was photographed: an item shot from above (clothing laid flat, a wallet) lies flat on a surface seen from above; an item shot from the side stands on a surface seen from the side. Adapt the setting to that camera angle.",
    "It rests on a real surface with a soft, realistic contact shadow, and the scene's light direction, color temperature and perspective match the light already on the product. Choose colors that flatter it.",
    "The upper part shows the same setting, softly out of focus and uncluttered, because a headline sits there.",
    "One continuous photograph. No text, letters or logos, no people or hands, no other products and no second copy of this product.",
    feedback.length ? `The marketer asked for these changes to earlier versions:\n- ${feedback.join("\n- ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Geometry must line up with the layout, so the model's 9:16 output is stretched (about 2%), never cropped. */
async function paint(prompt: string, model: string, image?: Buffer) {
  const result = await generateText({
    model,
    providerOptions: { google: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "9:16" } } },
    messages: [{ role: "user", content: [{ type: "text", text: prompt }, ...(image ? [{ type: "file" as const, data: image, mediaType: "image/png" }] : [])] }],
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(90_000),
  });
  const out = result.files.find((f) => f.mediaType.startsWith("image/"));
  if (!out) throw new Error(`${model} returned no image`);
  return sharp(Buffer.from(out.uint8Array)).resize(CANVAS.w, CANVAS.h, { fit: "fill" }).png().toBuffer();
}

/** Gemini Flash, then Pro if Flash fails. */
export const paintBackground = (prompt: string) => paint(prompt, MODELS.image).catch(() => paint(prompt, MODELS.imageBackup));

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
export async function paintAround(product: Buffer, box: Box, prompt: string) {
  const sized = await sharp(product).resize(box.width, box.height).png().toBuffer();
  const placed = await sharp({ create: { width: CANVAS.w, height: CANVAS.h, channels: 3, background: "#cfccc6" } })
    .composite([{ input: sized, left: box.left, top: box.top }])
    .png()
    .toBuffer();
  const attempt = async (model: string) => {
    const scene = await paint(prompt, model, placed);
    const d = await drift(scene, sized, box);
    if (d > MAX_DRIFT) throw new Error(`${model} moved the product (drift ${Math.round(d)})`);
    return scene;
  };
  return attempt(MODELS.imageBackup).catch((e) => {
    console.error("painting around the product with Pro failed, trying Flash", e);
    return attempt(MODELS.image);
  });
}

/** The no-AI fallback: a soft gradient in the brand's background color. */
export const plainBackground = (color: string) =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS.w}" height="${CANVAS.h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="0.55"/><stop offset="1" stop-color="${color}"/></linearGradient></defs><rect width="100%" height="100%" fill="#ffffff"/><rect width="100%" height="100%" fill="url(#g)"/></svg>`,
    ),
  )
    .png()
    .toBuffer();
