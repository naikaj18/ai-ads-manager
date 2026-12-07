import "server-only";
import { generateText } from "ai";
import sharp from "sharp";
import { MODELS } from "@/adapters/llm";
import type { Box, Frame } from "@/features/composer/layers";
import { relight } from "./relight";

/** Where the headline and the product go in the frame. */
const spots = (f: Frame) => (f.layout === "side" ? { copy: "The left part", product: "on the right" } : { copy: "The upper part", product: "in the middle" });
/** The headline's area: softer, yet the same scene (asked as "out of focus", models painted a blurred band). */
const quiet = (f: Frame) =>
  `${spots(f).copy} of the same photograph is calmer and softer (sky, a wall, distant background) because a headline sits there: the scene simply continues, never a separate strip.`;

/** Real photographs, not renders: the cues that separate the two. */
const PHOTO =
  "Shot on a full-frame camera with an 85 mm lens at f/2.8: true-to-life light, real textures and small natural imperfections, like an editorial product photograph. Not a 3D render, not CGI, not an illustration.";
/** Changes the marketer asked for, or the reviewer's note on where the product sat in the last painting. */
const asked = (feedback: string[]) => (feedback.length ? `Changes asked for after earlier versions:\n- ${feedback.join("\n- ")}` : "");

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
    `Shallow depth of field. ${PHOTO}`,
    "No products, no phones, no devices, no packaging, no people, no hands, no text, no letters, no logos.",
    asked(feedback),
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Layer 1 painted around the real product, so the scene's surface, shadow, light and colors are made for it. The
 * product's photo decides the camera: the brief never sees it, so a scene that needs it draped would get a second one.
 */
export function aroundPrompt(scene: string, feedback: string[], f: Frame, box: Box) {
  return [
    `The image is a real product photo placed on a blank grey canvas, at its final position and size in a ${f.paint.shape} ad.`,
    "Turn the blank canvas into a real photograph built around this exact product:",
    scene,
    `The product fills about ${Math.round((100 * box.height) / f.h)}% of the frame's height: everything around it is at true scale.`,
    "Keep the product exactly as it is: same position, size, angle, shape, colors and printing. Do not redraw, move, resize, recolor, crop or duplicate it, and put nothing in front of it. Only the scene's light falls on it: its highlights, shading and reflected color come from this scene.",
    "There is exactly one of it: nothing else like it anywhere in the photo.",
    "If a model wears the product, keep them exactly as they are too: they stand naturally in the scene with their feet on the ground, and where the photo cuts their body off, continue it below.",
    "Match the camera to how the product was photographed, over anything the scene says: clothing shot flat from the front makes a flat lay, the whole photo looking straight down at the surface it lies on (bed linen, a table top) from edge to edge, the scene's props lying around it, no walls, no horizon, no depth; an item shot from above (a wallet) lies flat, seen from above; an item shot from the side stands on a surface that runs toward the camera, the setting further back and out of focus. Adapt the setting to that camera.",
    "It rests on that surface with a soft, realistic contact shadow, lit by the same light as the scene: one light direction, color temperature and perspective for everything. Choose colors that flatter it.",
    quiet(f),
    PHOTO,
    "One continuous photograph from edge to edge: no bands, seams, borders, panels or blurred strips. No text, letters or logos, no other people or hands, no other products and no second copy of this product.",
    asked(feedback),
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

/**
 * Below this share of the product lining up with the painting (under its light), the model moved or redrew it and
 * our pixels on top would leave its copy showing: kept ones measure 0.74-1, a 40 px shift mostly 0.5-0.7.
 */
const MIN_AGREEMENT = 0.7;

/**
 * The product placed at its box on a blank canvas, and the scene painted around it: Pro first (richer scenes),
 * then Flash. The original pixels go back on top, under the scene's light (lit).
 */
export async function paintAround(product: Buffer, box: Box, prompt: string, f: Frame) {
  const sized = await sharp(product).resize(box.width, box.height).png().toBuffer();
  const placed = await sharp({ create: { width: f.w, height: f.paint.h, channels: 3, background: "#cfccc6" } })
    .composite([{ input: sized, left: box.left, top: box.top + offset(f) }])
    .png()
    .toBuffer();
  const attempt = async (model: string) => {
    const scene = await paint(prompt, model, f, placed);
    const { png: lit, agreement } = await relight(sized, await sharp(scene).extract(box).png().toBuffer());
    if (agreement < MIN_AGREEMENT) throw new Error(`${model} moved the product (${Math.round(agreement * 100)}% of it lines up)`);
    return { scene, lit };
  };
  return attempt(MODELS.imageBackup).catch((e) => {
    console.error("painting around the product with Pro failed, trying Flash", e);
    return attempt(MODELS.image);
  });
}

/** The no-AI background: a soft gradient in the brand's background color. */
export const plainBackground = (color: string, f: Frame) =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${f.w}" height="${f.h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="0.55"/><stop offset="1" stop-color="${color}"/></linearGradient></defs><rect width="100%" height="100%" fill="#ffffff"/><rect width="100%" height="100%" fill="url(#g)"/></svg>`,
    ),
  )
    .png()
    .toBuffer();
