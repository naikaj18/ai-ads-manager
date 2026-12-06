# Build plan — Tier 1

Goal: one flow that works end to end on any store, deployed after every step.
**URL → research → brand-kit checkpoint → concepts → 9:16 ads → edit / regenerate with feedback / approve → download PNG.**

## Verified stack (2026-12-06)

| Piece | Version / note |
|---|---|
| Next.js | 16.5 (App Router), Tailwind 4 |
| AI SDK | `ai` 7.1, `@ai-sdk/react` 4: Node ≥ 22, ESM only. v7 names: `instructions` (was `system`), `isStepCount` (was `stepCountIs`), `activeTools`, `generateImage` (stable), `addToolOutput` |
| AI Elements | 1.9 (shadcn-style components copied into the repo) |
| Image edit | `generateImage({ prompt: { images, text }, mask })`. Models advertise `supportsFileInputs` / `supportsMaskInputs`; the bake-off only keeps models where these are `true` |
| Render | `satori` 0.64 → `@resvg/resvg-js` 2.6 → PNG; `sharp` 0.35 for resizing, compositing and thumbnails |
| Supabase | `@supabase/ssr` 0.12 (email + password auth), `supabase-js` 2.120 |
| Background | `waitUntil` from `@vercel/functions` 3.12 |
| Runtime | Node 24, Vercel region `sfo1` |

Found while verifying: Loopy's `/products.json` returned **429 rate-limited** on a plain request. Shopify throttles it, so research needs backoff + a per-domain `store_cache` + a Firecrawl fallback. `/meta.json` gives country + currency (used later by the season calendar).

## Tier 1 tables (one migration)

All of them have `workspace_id`, with RLS `workspace_id in (select id from workspaces where owner_id = auth.uid())`.

- `workspaces` (owner_id): one is created on sign-up
- `brands` (domain, status researching|ready|stale, kit jsonb of overridable fields `{value, source, locked, evidence}`)
- `products` (brand_id, title, type, tags, price, compare_at_price, images jsonb, available)
- `campaigns` (brand_id, phase setup|concepts|generating|reviewing|done, mode guided)
- `ads` (campaign_id, product_id, concept jsonb: angle, headline, cta, scene)
- `variants` (ad_id, parent_id, ratio, status queued|generating|ready|failed, scene_path, png_path, layout jsonb, critic jsonb, change_summary). **Append-only.**
- `feedback` (variant_id, text): feeds the next generation
- `messages` (campaign_id, ui_message jsonb): chat persistence
- `events` (type, payload): for "what would you measure"
- `store_cache` (domain, raw research jsonb, fetched_at): **no RLS**, server-only

Tier 2 adds `offer_rules`, `memories` and `review_themes` as separate migrations.

## Code layout

```
src/app/            login, /brands/[id], /campaigns/[id], api/agent/route.ts
src/agent/          phases.ts (phase → activeTools), tools/, context.ts (compact DB state → prompt)
src/features/
  research/         detect store → products → branding → extract kit (tool-less, schema-only call)
  creative/         concepts (angle, headline, CTA, scene prompt)
  image/            scene generation, product paste-back, advisory critic
  composer/         template.tsx, render.ts (satori+resvg), safe-zones.ts, fonts/
  studio/           ad cards, editor, versions, approve
src/core/           pure: safe zones geometry, url normalize, kit merge (locked fields win)
src/adapters/       shopify, firecrawl, llm, image, db, storage, safe-fetch
supabase/migrations/
env.ts              zod-validated env
```

## Build order (risk first; deploy after each step)

1. **Scaffold + deploy** (~30m)
   - Next 16 + Tailwind + AI SDK + Supabase SSR. `vercel.ts` with region sfo1 and Node 24.
   - Login page and a protected app shell.
   - GitHub repo, Vercel project, env vars. First deploy.
2. **Image bake-off script** (~30m, the biggest risk, so it goes early)
   - 3 Loopy products × candidate models.
   - Input: product pre-placed on a 1080×1920 canvas + mask.
   - Compare the product's fidelity, the scene's look, and cost/latency. Pick a primary and a fallback.
3. **Migration + research** (~60m)
   - safe-fetch: blocks private IPs, timeout, 1 retry.
   - Shopify detection, then `/products.json` with backoff, cached per domain.
   - Firecrawl `branding + markdown`.
   - One **tool-less** Haiku call turns quoted scraped text into the schema-validated kit. Raw text never reaches the agent.
   - Non-Shopify: Firecrawl JSON extraction of product pages.
   - A completeness report records what's missing.
4. **Agent + two-pane UI** (~60m)
   - `/api/agent`: `streamText`; tools per phase via `activeTools`; context rebuilt from compact DB state; tools return ids + summaries.
   - `askUser` (no `execute`) = **the pause**. It renders the brand-kit checkpoint card: edit anything, confirm.
   - Left pane: AI Elements chat + steps. Right pane: canvas reading DB rows via Supabase Realtime.
5. **Concepts** (~30m)
   - `proposeConcepts`: 3–4 ideas (product, angle, headline, CTA, scene).
   - Edit in place; pick ideas; "skip, just generate".
6. **Composer** (~60m)
   - One template, with safe zones for Reels/TikTok/Stories (top bar, bottom caption, right rail).
   - `render(layout, scenePng) → PNG`, using the same function for the preview and the export.
   - Brand fonts as files, with a fallback.
   - Geometry check: text and product boxes ∉ unsafe zones.
7. **Generation** (~45m)
   - The tool creates `variants` rows (`queued`) and returns. Then `waitUntil` runs:
     1. place the product
     2. edit model paints the scene (masked)
     3. paste the original product pixels back
     4. compose text
     5. upload
     6. `ready`
   - Failure: retry once, then fall back to Studio style (template only), marked as such.
   - Advisory critic, logged.
8. **Studio actions** (~45m)
   - Editing the headline/CTA re-renders only (no image call).
   - **Regenerate with feedback:** the text is saved to `feedback` and injected into the next scene/copy prompt. This is the "feedback changes the next generation" requirement.
   - Version history (append-only variants), approve, download.
9. **Five sites + polish + deploy** (~30m)
   - Loopy plus 4 varied stores: a big Shopify catalog, a non-Shopify store, a weak-images site, a non-apparel category.
   - Record the results for the Loom.

Total ≈ 6h of focused work. Tier 2 (memory, seasonal, offers, extra ratios on demand) starts only once Tier 1 is solid on all 5 sites.

## Human-in-the-loop (brief requirement)

- **Pause:** the brand-kit checkpoint (`askUser`). Concept picking is a second, optional pause.
- **Feedback shapes the next generation:** feedback rows plus locked custom fields go into every regenerate.

## Out of Tier 1 (designed for, not built)

Memory, seasonal touch, offer rules, 4:5 / 1:1 on demand, review-inspired copy, autopilot, critic auto-retry, campaign board, multiple templates.
