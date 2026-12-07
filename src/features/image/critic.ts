import "server-only";
import { generateText, Output } from "ai";
import sharp from "sharp";
import { z } from "zod";
import { MODELS } from "@/adapters/llm";

export const Critique = z.object({
  productIntact: z.boolean().describe("The product looks like the reference: same shape, colors and pattern."),
  textReadable: z.boolean().describe("Headline, price and button are fully readable and not covered."),
  sceneIssues: z.array(z.string()).describe("Up to 3 visible problems, one short sentence each: extra products, stray text, artifacts, odd seams."),
  restsOn: z.string().describe("What the product rests on in the photo, in a few words, e.g. 'a wooden porch step', 'a hanger on a wall hook', 'a gravel road', 'nothing, it floats'."),
  copied: z
    .boolean()
    .describe("Besides the product itself, another one of it or something very like it shows anywhere in the ad: a second jacket draped on a chair behind it, a second pair of boots."),
  placed: z
    .boolean()
    .describe("Someone would really keep this product there, at this size: boots on a step or a floor, a jacket laid flat on a bed or a table, or hanging from a hook; a person wearing it stands with their feet on the ground. False for a road, the ground outdoors, water, mid-air, in front of something it doesn't touch, or a product too big for the scene."),
  score: z.number().int().min(1).max(5).describe("1 = unusable, 5 = ready to run."),
});

const small = (png: Buffer) => sharp(png).resize({ width: 540 }).jpeg({ quality: 80 }).toBuffer();

/**
 * A second opinion logged next to the ad. Only placement and copies act on it: a scene with the product somewhere it
 * would never be, or a second one of it, is painted once more. The product pixels are already restored by code.
 */
export async function critique(ad: Buffer, photo: Buffer | null) {
  // An unreadable store photo still leaves a review of the ad itself.
  const reference = photo && (await small(photo).catch(() => null));
  const content = [
    { type: "text" as const, text: "Image 1 is a finished social ad." + (reference ? " Image 2 is the original product photo." : "") },
    { type: "file" as const, data: await small(ad), mediaType: "image/jpeg" },
    ...(reference ? [{ type: "file" as const, data: reference, mediaType: "image/jpeg" }] : []),
    { type: "text" as const, text: "Review the ad as a strict creative director." },
  ];
  const { output } = await generateText({
    model: MODELS.fast,
    messages: [{ role: "user", content }],
    output: Output.object({ schema: Critique }),
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(30_000),
  });
  return output;
}
