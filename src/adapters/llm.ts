// Model ids routed through the Vercel AI Gateway (Claude on our Anthropic key via BYOK).
export const MODELS = {
  fast: "anthropic/claude-haiku-5.5",
  smart: "anthropic/claude-sonnet-5.5",
  image: "google/gemini-3.1-flash-image",
  imageBackup: "google/gemini-3-pro-image",
} as const;
