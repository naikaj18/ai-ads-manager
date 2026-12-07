import "server-only";
import { generateText, Output } from "ai";
import { z } from "zod";
import { MODELS } from "@/adapters/llm";
import { GRADE_NAMES } from "@/features/composer/grade";
import { tidyHeadline, type Layers } from "@/features/composer/layers";

const Revision = z.object({
  headline: z.string().describe("At most 40 characters, at most one line break (\\n), only between two complete phrases. No emoji."),
  description: z.string().describe("At most 60 characters. No emoji."),
  cta: z.string().describe("1-3 words, at most 18 characters."),
  price: z
    .string()
    .nullable()
    .describe("The price tag, only when the marketer states a new price: formatted like the current tag (e.g. 'make it 143' gives '$143'). Otherwise null."),
  scene: z.string().describe("The background description. Return it unchanged, character for character, unless the feedback is about the look or where the product sits."),
  grade: z
    .enum(GRADE_NAMES)
    .describe("The color grade. Return it unchanged unless the feedback is about mood or color: 'cinematic' teal or moody, 'warmer' golden, 'brighter' airy, 'true colors' natural."),
  productScale: z.number().describe("Product size from 0.7 to 1.2, default 1. Change it only when the feedback asks for a larger or smaller product."),
  repaint: z
    .boolean()
    .describe("True only when the background must change: setting, colors, light, mood, 'more premium', 'try again'. False for feedback about the words or the product size."),
  changes: z.array(z.string()).describe("2-4 lines on what you changed, each at most 8 words, e.g. 'Softer studio lighting'. Describe the brief, never claim pixel results."),
});
export type Revision = z.infer<typeof Revision>;

const amount = (tag: string) => Number.parseFloat(tag.replace(/[^\d.]/g, ""));

/**
 * Feedback changes the next version: it rewrites the copy, the background brief, the product size and, only when the
 * marketer names one, the price (keeping the was-price while it is still higher). Locked copy stays as typed.
 */
export async function revise(l: Layers, feedback: string[], voice: string | null): Promise<Omit<Revision, "price"> & { price: Layers["price"] }> {
  const { output } = await generateText({
    model: MODELS.smart,
    instructions: [
      "You revise one full-screen portrait ad made of layers: a background photo (described by the scene), the real product photo, a headline, a description and a button.",
      "Address the newest feedback first, keep earlier feedback that still applies, and change nothing the feedback doesn't ask for.",
      "The scene describes only the background photo, as a shot in three parts: 'Rests on:' (only the surface or fixture where someone would keep this product as its photo shows it, never naming the product: never draped, folded or worn), 'Behind, out of focus:' (setting, props, colors) and 'Light:'. Never products, people or text.",
      "When the marketer wants a larger product, also shorten the description so the product has more room.",
      "Never invent prices, discounts or claims. Never put a price in the headline, description or button: the ad has its own price tag.",
      ...(["headline", "description", "cta"] as const).filter((k) => l.locked[k]).map((k) => `The ${k} is locked by the marketer: return it unchanged.`),
      voice ? `Brand voice: ${voice}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    prompt: JSON.stringify({ ...l.copy, price: l.price?.now ?? null, scene: l.background.prompt, grade: l.background.grade ?? "natural", productScale: l.product?.scale ?? 1, feedback }),
    output: Output.object({ schema: Revision }),
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(45_000),
  });
  const keep = (k: "headline" | "description" | "cta") => (l.locked[k] ? l.copy[k] : output[k]);
  return {
    ...output,
    headline: l.locked.headline ? l.copy.headline : tidyHeadline(output.headline),
    description: keep("description"),
    cta: keep("cta"),
    price: output.price ? { now: output.price, was: l.price?.was && amount(l.price.was) > amount(output.price) ? l.price.was : null } : l.price,
    productScale: Math.min(1.2, Math.max(0.7, output.productScale)),
  };
}
