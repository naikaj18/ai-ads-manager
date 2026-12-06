# Image model bake-off (2026-12-06)

`node --env-file=.env.local scripts/bakeoff.mjs <products.json> <outDir>`: 3 Loopy products × 2 inputs × 5 models.

- **Packshot:** the white-background photo, cut out in code, placed on a blank 9:16 canvas; the model paints the scene.
- **Lifestyle:** the photo kept as-is in the middle of the canvas; the model extends it to 9:16.

**Drift** = mean absolute RGB change (0–255) inside the product/photo area the model was told to keep. Lower is better, and it decides whether pasting the original pixels back lines up.

| Model | Avg drift | Avg time | $/image | Notes |
|---|---|---|---|---|
| google/gemini-3.1-flash-image | **6.9** | 11.4s | 0.067 | Keeps position and shape; good scenes |
| google/gemini-3-pro-image | 7.6 | 17.6s | 0.134 | Same quality, 2× cost, slower |
| bfl/flux-kontext-pro | 39.9 | 7.4s | 0.04 | Nice scenes but moves/resizes the product |
| openai/gpt-image-2 | 47.3 | 12.6s | tokens | Ignores 9:16 (needs `size`), shrinks product |
| bytedance/seedream-5.5 | 47.4 | 21.9s | 0.035 | Ignores 9:16, adds an "AI generated" watermark |

Images: `sheet-packshot.jpg`, `sheet-lifestyle.jpg` (rows in table order except gemini flash first), `finals.jpg` (after paste-back).

Found, to fix in the generation step:
- The cut-out keeps a light shadow under the case, which leaves a white halo after paste-back → tighter threshold + 1–2px edge feather.
- Lifestyle paste-back shows a seam at the photo's top and bottom edges → feather the pasted edge.
- Gemini sometimes leaves soft, blurry bands at the top and bottom instead of a full scene → prompt for edge-to-edge, and check for leftover canvas grey to trigger one retry.
- Shopify rate-limited `/products.json` from one IP (429); fetching it through Firecrawl worked.
