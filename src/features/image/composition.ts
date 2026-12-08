import "server-only";
import { generateText, Output } from "ai";
import sharp from "sharp";
import { z } from "zod";
import { MODELS } from "@/adapters/llm";
import { clean } from "@/features/brief";
import type { Box, Composition } from "@/features/composer/layers";
import { isPackshot, isWhole } from "./photo";

/** Studio's backdrop: the only pixels image generation makes in the first batch. Without the last line models paint the quiet areas as flat panels. */
export const STUDIO_PROMPT = [
  "Vertical 9:16 studio backdrop only. Soft warm ivory tonal gradient, diffuse lighting, restrained texture, quiet upper and lower areas for typography. Empty scene. No objects, apparel, people, furniture, lettering, logos, or graphic elements.",
  "One continuous seamless backdrop from edge to edge, like a paper sweep: no bands, panels, seams, stripes or blocks of different tone.",
].join("\n");
/** Studio's canvas when the backdrop can't be painted. */
export const IVORY = "#f3eee6";
/** Editorial's canvas. */
export const WARM = "#e8e1d5";
/** A close-up photo narrower than this would be blown up past 1.7x in Detail's band: soft, so not used. */
export const MIN_DETAIL = 640;

/** What the reviewer is told each composition is meant to look like. */
export const DESIGNS: Record<Composition, string> = {
  studio: "By design this is a studio shot: the store's product cut out on an empty ivory backdrop, copy centered above it.",
  detail: "By design the band is the store's own close-up photo (not the reference photo) on a solid brand-color field, copy above it.",
  editorial: "By design the store's own photo is shown whole in a thin frame on a plain warm canvas, everything aligned to the left edge.",
  spotlight: "By design the store's product is cut out on a solid brand-color field, the copy below it.",
};

/** Editorial's print: the whole store photo, never cropped, on a mat of its own edge color (a packshot's white) inside a thin keyline. */
export async function editorialPrint(photo: Buffer, box: Box) {
  const flat = await sharp(photo).flatten({ background: "#ffffff" }).png().toBuffer();
  const { channels: c } = await sharp(await sharp(flat).extract({ left: 0, top: 0, width: 8, height: 8 }).toBuffer()).stats();
  const mat = (await isPackshot(photo)) ? { r: c[0].mean, g: c[1].mean, b: c[2].mean } : "#ffffff";
  return sharp(flat)
    .resize(box.width, box.height, { fit: "contain", background: mat })
    .composite([
      {
        input: Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${box.width}" height="${box.height}"><rect x="1" y="1" width="${box.width - 2}" height="${box.height - 2}" fill="none" stroke="#000" stroke-opacity="0.16" stroke-width="2"/></svg>`,
        ),
      },
    ])
    .png()
    .toBuffer();
}

/** A backdrop painted in flat bands anyway: brightness jumps between neighboring rows, away from its top and bottom edges. */
export async function banded(img: Buffer) {
  const rows = await sharp(img).resize(1, 480, { fit: "fill" }).greyscale().raw().toBuffer();
  return rows.subarray(20, 460).some((v, i, mid) => i > 0 && Math.abs(v - mid[i - 1]) > 3);
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** The model's region grown to the band's shape around its own center and kept inside the photo. */
export function detailCrop(r: Box, size: { width: number; height: number }, aspect: number): Box {
  const width = Math.floor(Math.min(Math.max(r.width, r.height * aspect), size.width, size.height * aspect));
  const height = Math.floor(width / aspect);
  return {
    left: Math.round(clamp(r.left + r.width / 2 - width / 2, 0, size.width - width)),
    top: Math.round(clamp(r.top + r.height / 2 - height / 2, 0, size.height - height)),
    width,
    height,
  };
}

const Pick = z.object({
  photo: z.number().int().describe("The number of the photo that is itself a close-up of the product, or -1 when none is"),
  x: z.number().describe("The center of its most telling detail, as a share of the photo's width (0 to 1)"),
  y: z.number().describe("The center of its most telling detail, as a share of the photo's height (0 to 1)"),
  faceBottom: z.number().describe("Just below the chin of the lowest face in that photo, as a share of its height; 0 when it shows no face"),
});

/**
 * Detail's band: a photo the store shot as a close-up (a collar and zipper, a texture), chosen by a vision model and
 * shown nearly whole. Null when the store has none: never invented, and never a crop of a wider photo.
 */
export async function findDetail(stored: Buffer[], band: Box, message: string) {
  // Transparent photos go on white, as the store shows them (a JPEG would turn them black).
  const photos = await Promise.all(stored.map((p) => sharp(p).flatten({ background: "#ffffff" }).png().toBuffer()));
  const sizes = await Promise.all(photos.map(async (p) => sharp(p).metadata()));
  const small = await Promise.all(photos.map((p) => sharp(p).resize({ width: 512, withoutEnlargement: true }).jpeg().toBuffer()));
  const { output } = await generateText({
    model: MODELS.smart,
    output: Output.object({ schema: Pick }),
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: [
              "Photos of one product from its store, with their sizes in pixels. For an ad's close-up band, choose a photo that is itself a close-up of the product: a detail or texture shot where one part of how it's made fills the frame (a jacket's collar and zipper, a shoe's stitching or sole, the weave of a fabric).",
              `Prefer the detail that supports the ad's message: "${clean(message, 160)}".`,
              "Never a photo that shows the whole product, a person wearing it from the waist up or more, or text added to the photo. If no photo is such a close-up, answer photo -1.",
            ].join(" "),
          },
          ...small.flatMap((data, i) => [{ type: "text" as const, text: `Photo ${i} (${sizes[i].width}×${sizes[i].height}):` }, { type: "file" as const, data, mediaType: "image/jpeg" }]),
        ],
      },
    ],
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(60_000),
  });
  const size = sizes[output.photo];
  if (!size?.width || !size.height) return null;
  // Models pick a whole product anyway: that is the Studio and Editorial shot, not a close-up.
  if (await isWhole(photos[output.photo])) return null;
  // The largest crop at the band's shape around the detail, from below any face (models put a chin in anyway).
  const below = Math.round(clamp(output.faceBottom, 0, 0.9) * size.height);
  const [width, height] = [size.width, size.height - below];
  const crop = detailCrop({ left: output.x * width - width / 2, top: output.y * size.height - below - height / 2, width, height }, { width, height }, band.width / band.height);
  if (crop.width < MIN_DETAIL) return null;
  return sharp(photos[output.photo]).extract({ ...crop, top: crop.top + below }).resize(band.width, band.height).png().toBuffer();
}
