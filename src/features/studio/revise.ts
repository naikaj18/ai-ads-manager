import "server-only";
import { generateText, Output } from "ai";
import { z } from "zod";
import { MODELS } from "@/adapters/llm";
import { readableOn } from "@/core/color";
import { onGoogleFonts } from "@/features/composer/fonts";
import { BACKDROPS, blurOf, CARDS, FRAMES, HIDDEN, keys, LOOKS, MAX_BLUR, tidyHeadline, TONES, type Layers } from "@/features/composer/layers";
import { TEXTURES, TYPOGRAPHY, withStyle } from "@/features/composer/style";
import { same } from "@/core/same";
import type { Refinement } from "./generate";

/** The named way the ad's type is set, when it is one. */
const typographyOf = (l: Layers) => keys(TYPOGRAPHY).find((k) => same(withStyle(l, { type: TYPOGRAPHY[k].type }).type, l.type)) ?? "custom";

const unasked = "Empty unless the newest feedback asks for it.";
const hex = z.string().describe(`#rrggbb. ${unasked}`);
const font = z.string().describe(`A Google Fonts family, e.g. "Playfair Display". ${unasked}`);

const Revision = z.object({
  headline: z.string().describe("At most 40 characters, at most one line break (\\n), only between two complete phrases. No emoji."),
  description: z.string().describe("At most 60 characters. No emoji."),
  cta: z.string().describe("1-3 words, at most 18 characters."),
  price: z
    .string()
    .nullable()
    .describe("The price tag, only when the marketer states a new price: formatted like the current tag (e.g. 'make it 143' gives '$143'). Otherwise null."),
  scene: z.string().describe("The background description. Return it unchanged, character for character, unless the feedback is about the background."),
  productScale: z.number().describe("Product size from 0.7 to 1.2, default 1. Change it only when the feedback asks for a larger or smaller product."),
  repaint: z
    .boolean()
    .describe("True only when the background picture must be painted anew: another setting, objects in it, its light or mood, 'try again'. False for anything else, a solid color included."),
  look: z.enum(keys(LOOKS)).nullable().describe("Only when the marketer asks to switch: scene (painted by AI) or plain (the brand's colors, no AI). Otherwise null."),
  backdrop: z
    .enum(keys(BACKDROPS))
    .nullable()
    .describe(
      "A drawn background's style, only when asked: paper (warm ivory sweep), studio (tinted paper sweep), glow (radial light behind the product), aura (soft color blend), deep (midnight, dark), bold (all one color), spot (spotlight beam on a dark stage), block (an arch of solid color), pedestal (the product on a podium), geo (crisp geometric shapes). Otherwise null.",
    ),
  tones: z.enum(keys(TONES)).nullable().describe("Where a drawn background takes its colors, only when asked: brand (the brand kit), photo (the product's own colors), blend (both mixed). Otherwise null."),
  product: z.enum(keys(CARDS)).nullable().describe("How the product shows, only when asked: cutout (on its own), print (one framed photo), tilted (a print slightly turned), fan (up to three photos). Otherwise null."),
  format: z.enum(keys(FRAMES)).nullable().describe("Another placement, only when asked: interstitial (full screen), story, feed (4:5) or landscape (1.91:1). Otherwise null."),
  canvas: z.string().describe(`A solid background color as #rrggbb, or "default" for the ad's own background again. ${unasked}`),
  blur: z.number().nullable().describe(`The background's blur from 0 (sharp) to ${MAX_BLUR}, only when asked. Otherwise null.`),
  texture: z.enum(keys(TEXTURES)).nullable().describe("Grain over the background, only when asked: none, fine (subtle), film (strong). Otherwise null."),
  typography: z
    .enum(keys(TYPOGRAPHY))
    .nullable()
    .describe(`How the headline and description are set in their fonts, only when asked: ${Object.entries(TYPOGRAPHY).map(([k, t]) => `${k} (${t.label})`).join(", ")}. Otherwise null.`),
  colors: z.object({ text: hex, button: hex, buttonText: hex, logoName: hex.describe(`The logo's color: the brand name's, or a one-ink logo file's; never a logo file in its own colors. ${unasked}`) }),
  fonts: z.object({ headline: font, body: font.describe(`For the description and button. ${unasked}`) }),
  offer: z.string().nullable().describe("The badge above the headline: its new words when asked, empty to remove it. Otherwise null."),
  hide: z
    .array(z.enum(keys(HIDDEN)))
    .describe("The parts left out of the ad: the current list, plus what the marketer asks to remove, minus what they want back. shadow is every drop shadow: under the product and the button."),
  changes: z
    .array(z.string())
    .describe(
      "0-4 lines on what you changed in the words, the background description and the product size, each at most 8 words, e.g. 'Softer studio lighting'. Nothing about the other settings: the app notes those itself. Describe the brief, never claim pixel results. When the newest feedback asks for what can't be done here, one line on where: moving or resizing the logo, copy or button by dragging in the editor, another product photo in the photo picker.",
    ),
});

const amount = (tag: string) => Number.parseFloat(tag.replace(/[^\d.]/g, ""));
const color = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : undefined);

/**
 * Feedback changes the next version, whichever layer it is about: the copy, the background brief, the product size, the
 * price only when the marketer names one (keeping the was-price while it is still higher), and the layer settings the
 * newest feedback asks for (look, product style, format, a solid color, blur, colors, fonts, offer, parts left out).
 * Locked copy stays as typed; a font Google doesn't serve is left out, with a note.
 */
export async function revise(l: Layers, feedback: string[], voice: string | null) {
  const { output } = await generateText({
    model: MODELS.smart,
    instructions: [
      "You revise one ad made of layers: a background (a scene painted by AI from the scene description, the brand's colors, or a solid color), the real product photo, the logo, a headline, a description, an offer badge, a price tag and a button.",
      "Address the newest feedback first, keep earlier feedback that still applies, and change nothing the feedback doesn't ask for.",
      "The state gives every layer's current setting. Return a setting only when the newest feedback asks to change it: earlier feedback is already in the state.",
      "The scene describes only the background photo: setting, surface, light, colors, props, mood. Never products, people or text.",
      "When the marketer wants a larger product, also shorten the description so the product has more room.",
      "Never invent prices, discounts or claims. Never put a price in the headline, description or button: the ad has its own price tag.",
      ...(["headline", "description", "cta"] as const).filter((k) => l.locked[k]).map((k) => `The ${k} is locked by the marketer: return it unchanged.`),
      voice ? `Brand voice: ${voice}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    prompt: JSON.stringify({
      ...l.copy,
      price: l.price?.now ?? null,
      scene: l.background.prompt,
      productScale: l.product?.scale ?? 1,
      look: l.background.look ?? "scene",
      backdrop: l.background.backdrop ?? null,
      tones: l.background.tones ?? "brand",
      product: l.product ? (l.background.card ?? "cutout") : null,
      format: l.format ?? "interstitial",
      canvas: l.background.canvas ?? "default",
      blur: blurOf(l),
      grain: l.background.grain ?? 0,
      typography: typographyOf(l),
      colors: { text: l.style.ink ?? "automatic", button: l.style.cta, buttonText: l.style.ctaText, logoName: l.logo.path && !l.drawn?.mono ? "a logo file in its own colors" : (l.style.logoInk ?? "automatic") },
      fonts: { headline: l.style.heading, body: l.style.body },
      hide: l.hide ?? [],
      feedback,
    }),
    output: Output.object({ schema: Revision }),
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(45_000),
  });
  const keep = (k: "headline" | "description" | "cta") => (l.locked[k] ? l.copy[k] : output[k]);
  const [heading, body] = await Promise.all([output.fonts.headline, output.fonts.body].map(async (f) => (f && (await onGoogleFonts(f)) ? f : undefined)));
  const button = color(output.colors.button);
  const settings: Refinement = {
    look: output.look ?? undefined,
    backdrop: output.backdrop ?? undefined,
    tones: output.tones ?? undefined,
    card: output.product ?? undefined,
    format: output.format ?? undefined,
    canvas: output.canvas === "default" ? null : color(output.canvas),
    blur: output.blur === null ? undefined : Math.round(Math.min(MAX_BLUR, Math.max(0, output.blur))),
    grain: output.texture ? TEXTURES[output.texture].grain : undefined,
    type: output.typography ? (withStyle(l, { type: TYPOGRAPHY[output.typography].type }).type ?? {}) : undefined,
    offer: output.offer ?? undefined,
    hide: output.hide,
    colors: Object.fromEntries(
      Object.entries({ ink: color(output.colors.text), cta: button, ctaText: color(output.colors.buttonText) ?? (button && readableOn(button)), logoInk: color(output.colors.logoName), heading, body }).filter(([, v]) => v),
    ),
  };
  const missing = [output.fonts.headline, output.fonts.body].filter((f, i) => f && ![heading, body][i]).map((f) => `${f} isn't on Google Fonts: font kept`);
  return {
    ...output,
    headline: l.locked.headline ? l.copy.headline : tidyHeadline(output.headline),
    description: keep("description"),
    cta: keep("cta"),
    price: output.price ? { now: output.price, was: l.price?.was && amount(l.price.was) > amount(output.price) ? l.price.was : null } : l.price,
    productScale: Math.min(1.2, Math.max(0.7, output.productScale)),
    changes: [...output.changes, ...missing],
    settings,
  };
}
