import "server-only";
import { generateText } from "ai";
import sharp from "sharp";
import { MODELS } from "@/adapters/llm";
import { CANVAS } from "@/features/composer/layers";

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

async function paint(prompt: string, model: string) {
  const result = await generateText({
    model,
    providerOptions: { google: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "9:16" } } },
    prompt,
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(90_000),
  });
  const image = result.files.find((f) => f.mediaType.startsWith("image/"));
  if (!image) throw new Error(`${model} returned no image`);
  return sharp(Buffer.from(image.uint8Array)).resize(CANVAS.w, CANVAS.h, { fit: "cover" }).png().toBuffer();
}

/** Gemini Flash, then Pro if Flash fails. */
export const paintBackground = (prompt: string) => paint(prompt, MODELS.image).catch(() => paint(prompt, MODELS.imageBackup));

/** The no-AI fallback: a soft gradient in the brand's background color. */
export const plainBackground = (color: string) =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS.w}" height="${CANVAS.h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="0.55"/><stop offset="1" stop-color="${color}"/></linearGradient></defs><rect width="100%" height="100%" fill="#ffffff"/><rect width="100%" height="100%" fill="url(#g)"/></svg>`,
    ),
  )
    .png()
    .toBuffer();
