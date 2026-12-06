import "server-only";
import { generateText } from "ai";
import { MODELS } from "@/adapters/llm";
import type { Prepared } from "./photo";

const FRAME =
  "Fill the entire 9:16 frame edge to edge: no grey areas, no borders, no blurred bands. No text, letters, numbers, logos or watermarks. The product appears exactly once: never draw another copy of it or any other product.";
const TASK: Record<Prepared["kind"], string> = {
  packshot:
    "Professional vertical product ad photo. The product in the middle must stay exactly as it is: same position, size, shape, pattern and colors, nothing added on top of it. Replace the flat grey background with this scene:",
  lifestyle:
    "Extend the photo in the middle outward in every direction until it fills the whole vertical frame, as if the camera had pulled back. It is not a framed picture: no frame, border or card around it, its edges must disappear into the extension. Do not change anything inside the existing photo. Continue the same setting naturally, matching light and perspective. The surroundings should feel like:",
  none: "Professional vertical brand ad background photo with no product in it. Scene:",
};

export function scenePrompt(kind: Prepared["kind"], scene: string, feedback: string[], retry = false) {
  return [
    TASK[kind],
    scene,
    "Keep the top third calm and simple, it sits behind a headline.",
    FRAME,
    retry ? "Important: the previous attempt left flat grey areas. Paint every part of the frame." : "",
    feedback.length ? `The marketer asked for these changes to earlier versions:\n- ${feedback.join("\n- ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** One image-edit call. Gemini image models are language models on the Gateway: the image comes back in `files`. */
export async function paint(canvas: Buffer, prompt: string, model: string = MODELS.image): Promise<Buffer> {
  const result = await generateText({
    model,
    providerOptions: { google: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "9:16" } } },
    messages: [{ role: "user", content: [{ type: "file", data: canvas, mediaType: "image/png" }, { type: "text", text: prompt }] }],
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(90_000),
  });
  const image = result.files.find((f) => f.mediaType.startsWith("image/"));
  if (!image) throw new Error(`${model} returned no image`);
  return Buffer.from(image.uint8Array);
}
