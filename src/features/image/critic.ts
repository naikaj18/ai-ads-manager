import "server-only";
import { generateText, Output } from "ai";
import sharp from "sharp";
import { z } from "zod";
import { MODELS } from "@/adapters/llm";

export const Critique = z.object({
  productIntact: z.boolean().describe("The product looks like the reference: same shape, colors and pattern."),
  textReadable: z.boolean().describe("Headline, price and button are fully readable and not covered."),
  sceneIssues: z.array(z.string()).describe("Up to 3 visible problems, one short sentence each: extra products, stray text, artifacts, odd seams."),
  score: z.number().int().min(1).max(5).describe("1 = unusable, 5 = ready to run."),
});

// A transparent store photo would turn black in a JPEG: it goes on white, as the store shows it.
const small = (png: Buffer) => sharp(png).flatten({ background: "#ffffff" }).resize({ width: 540 }).jpeg({ quality: 80 }).toBuffer();

/** Advisory only: a second opinion logged next to the ad. The product pixels are already restored by code. */
export async function critique(ad: Buffer, reference: Buffer | null, design: string | null = null) {
  const content = [
    { type: "text" as const, text: "Image 1 is a finished social ad." + (reference ? " Image 2 is the original product photo." : "") },
    { type: "file" as const, data: await small(ad), mediaType: "image/jpeg" },
    ...(reference ? [{ type: "file" as const, data: await small(reference), mediaType: "image/jpeg" }] : []),
    { type: "text" as const, text: ["Review the ad as a strict creative director.", design].filter(Boolean).join(" ") },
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
