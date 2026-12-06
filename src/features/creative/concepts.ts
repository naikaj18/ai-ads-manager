import "server-only";
import { generateText, Output } from "ai";
import { z } from "zod";
import { MODELS } from "@/adapters/llm";
import type { Db } from "@/adapters/db/server";

export const Concept = z.object({
  productId: z.string().uuid().nullable().describe("A product id from the product list, or null for a brand ad without a product."),
  angle: z.string().min(3).max(140).describe("The idea in one line, at most 140 characters: who it speaks to and why it works."),
  headline: z.string().min(3).max(48).describe("At most 48 characters. Short, punchy, in the brand voice. No invented claims, prices or discounts."),
  cta: z.string().min(2).max(22).describe("Button text, 1-3 words, at most 22 characters."),
  scene: z
    .string()
    .min(10)
    .max(400)
    .describe("At most 400 characters. Background setting only (surface, light, props, mood) that suits the product and brand. No text, no other products."),
});
export type Concept = z.infer<typeof Concept>;

/** Saves concepts as ads. Every product id must belong to this campaign's brand: the agent can't invent a product. */
export async function saveConcepts(supabase: Db, campaign: { id: string; brand_id: string }, concepts: Concept[]) {
  const ids = [...new Set(concepts.map((c) => c.productId).filter((id) => id !== null))];
  const { data: owned, error: readError } = await supabase
    .from("products")
    .select("id, title")
    .eq("brand_id", campaign.brand_id)
    .in("id", ids);
  if (readError) throw new Error(readError.message);
  const titles = new Map(owned.map((p) => [p.id, p.title]));
  const unknown = ids.filter((id) => !titles.has(id));
  if (unknown.length) throw new Error(`Unknown product ids ${unknown.join(", ")}: use ids from the product list.`);
  const { data, error } = await supabase
    .from("ads")
    .insert(concepts.map((c) => ({ campaign_id: campaign.id, product_id: c.productId, concept: c })))
    .select("id");
  if (error) throw new Error(error.message);
  return data.map((ad, i) => ({ adId: ad.id, headline: concepts[i].headline, product: titles.get(concepts[i].productId ?? "") ?? "brand ad" }));
}

/** Removes concepts that were never generated. Ads with versions stay: they're the marketer's work. */
export async function discardConcepts(supabase: Db, campaignId: string, adIds: string[]) {
  const { data, error } = await supabase.from("ads").select("id, variants(id)").eq("campaign_id", campaignId).in("id", adIds);
  if (error) throw new Error(error.message);
  const ids = data.filter((a) => !a.variants.length).map((a) => a.id);
  if (ids.length) {
    const { error: deleteError } = await supabase.from("ads").delete().in("id", ids);
    if (deleteError) throw new Error(deleteError.message);
  }
  return ids.length;
}

const Revision = z.object({
  headline: z.string().min(3).max(48).describe("At most 48 characters."),
  cta: z.string().min(2).max(22).describe("1-3 words, at most 22 characters."),
  scene: z.string().min(10),
  changeSummary: z.string().describe("What changed, at most 12 words, for the version history."),
  repaint: z.boolean().describe("False only when the feedback is purely about the words (headline or button). Visual feedback, 'try again' or 'another take' means true."),
});

/** Feedback changes the next generation: rewrites copy and scene to address it, keeping what the marketer locked. */
export async function revise(
  current: { headline: string; cta: string; scene: string; locked: { headline: boolean; cta: boolean } },
  feedback: string[],
  voice: string | null,
) {
  const { output } = await generateText({
    model: MODELS.smart,
    instructions: [
      "You revise one social ad. Address the newest feedback first, keep earlier feedback that still applies, and change nothing the feedback doesn't ask for.",
      "The scene is a background description for an image model: setting, light, props, mood. Never text, never other products.",
      "If the feedback is only about the words, return the scene exactly as given, character for character.",
      "Never invent prices, discounts or claims.",
      current.locked.headline ? "The headline is locked by the marketer: return it unchanged." : "",
      current.locked.cta ? "The button text is locked by the marketer: return it unchanged." : "",
      voice ? `Brand voice: ${voice}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    prompt: JSON.stringify({ headline: current.headline, cta: current.cta, scene: current.scene, feedback }),
    output: Output.object({ schema: Revision }),
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(45_000),
  });
  return {
    ...output,
    headline: current.locked.headline ? current.headline : output.headline,
    cta: current.locked.cta ? current.cta : output.cta,
  };
}
