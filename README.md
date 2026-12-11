# AI Ads Manager

Paste an online store's URL and get full-screen ads for one of its real products, in the brand's own logo, colors and fonts.
The marketer reviews the brief, edits the ads by hand or by chat, approves a version and downloads the PNG.

**Live:** https://ai-ads-manager-lime.vercel.app (sign up with an email and password)

The product and engineering decisions behind it are in [Ploy decisions.pdf](Ploy%20decisions.pdf).

## What a marketer does

1. **Research.** Enter a store URL. The app reads the store:
   - its products and photos, from Shopify's product feed when there is one, and through Firecrawl when there isn't;
   - its brand: logo, colors, fonts, voice, positioning and current offers.

   The brand kit is editable. Fields the marketer locks are kept when the store is read again.
2. **Brief.** Claude writes a campaign brief: the product, the reason to buy, the headline, the description, the call to action and the art direction (the "look").
   - The marketer can swap the product, its photo, the reason to buy or the look before approving.
   - Near a retail moment (Christmas, Black Friday, Mother's Day…) the campaign can be made seasonal, with the marketer's offer in a badge.
3. **Ads.** One message, shown three ways:
   - **Studio:** the product, cut out of its own photo, on a studio backdrop.
   - **Detail:** the store's close-up in a band across a brand-color field. A store with no close-up gets **Poster**, the headline set large.
   - **Editorial:** the store's photo, framed.
4. **Creative Studio.** Every ad is a stack of editable layers. Each change saves a new version, and earlier versions stay.
   - **Edit Creative:** select a layer, then move it, resize it, recolor it or change its font.
   - **Style:** eight looks drawn in code, film grain, brand styles saved for reuse, and one style applied to the other ads.
   - **Creative director chat:** say what to change, e.g. "make the background a beach at sunset" or "shorter headline".
   - **Formats:** Interstitial 9:16, Story 9:16, Feed 4:5 and Landscape 1.91:1.
   - **Approve and download** the exact PNG shown.

## System architecture

<img src="docs/system-architecture.svg" alt="System architecture: the marketer uses a Next.js frontend (Research, Campaign, Creative Studio); a Next.js backend on Vercel runs store research, AI planning, creative generation and a layered renderer, calls Claude and Gemini through the Vercel AI Gateway, and keeps auth, data and images in Supabase." width="100%">

Source: [System_Architecture.excalidraw](System_Architecture.excalidraw) (open it at [excalidraw.com](https://excalidraw.com) to edit).

| Part | What it does |
|---|---|
| **Frontend** | Next.js 16 App Router, React 19 and Tailwind 4, in Ploy's look. Pages: `/` (store URL), `/discover/[id]` (research and brief), `/studio/[id]` (the ads), `/campaigns`. The chat uses AI Elements. |
| **Backend** | Server Actions for every step, plus one streaming route (`/api/agent`) for the creative director chat. Painting keeps running after the response returns, via `after()`, for up to 300 s. |
| **Store research** | Shopify's `/products.json`, read through Firecrawl when the store rate-limits or blocks it. Firecrawl also reads the brand details, and the products when there is no feed. Every fetch of a URL the user typed goes through `safeFetch`: public hosts only, checked again on each redirect. |
| **AI planning** | Claude Opus 5.5 with Zod schemas: brand reading, the brief, copy rewrites, revisions from feedback, and choosing the best product photo. Scraped text is treated as data. It reaches only one schema-only call with no tools, so it is never used as a prompt. |
| **Creative generation** | Backgrounds are drawn in code from the brand's colors, or painted by Gemini 3.1 Flash Image (Gemini 3 Pro Image as fallback). The product is always the store's own photo, cut out in code, never generated. A vision critic reviews each ad; its review is advisory only. |
| **Layered renderer** | An ad is a JSON stack of layers (background, product, logo, headline, description, offer, price, button) drawn by Satori, resvg and Sharp. Editing one layer redraws it without another AI call. |
| **Vercel AI Gateway** | One key for Claude and Gemini, with spend tracking and a budget. |
| **Supabase** | Email and password sign-in. Postgres with row-level security per workspace. Private Storage for photos, backgrounds and PNGs. |

## Tech stack

Next.js 16.5 · React 19.3 · TypeScript · Tailwind CSS 4 · AI SDK 7 · Vercel AI Gateway · Zod 4 · Supabase (Auth, Postgres, Storage) · Firecrawl · Satori · resvg · Sharp · Vitest · Vercel (Node 24, `sfo1`)

## Project layout

```
src/
  app/                 pages, the chat route (api/agent) and the auth proxy
  features/
    research/          reading a store: products, brand kit, progress
    brief/             the brief: product, angle, look, season, photo choice
    image/             hero photo, cut-outs, backgrounds, prints, logo, critic
    composer/          layers, looks and styles, backdrops, the renderer
    studio/            generating, revising and saving versions; the layer editor
    agent/             the creative director chat and its tools
  core/                pure helpers: colors, brand kit merge, season calendar, URLs
  adapters/            Supabase, Shopify, Firecrawl, model ids, safe fetch, storage
supabase/migrations/   tables, row-level security and storage policies
docs/                  architecture diagram, first build plan, image model bake-off
```

### Data model

`workspaces` → `brands` (kit, saved styles) → `products` → `campaigns` (brief) → `ads` → `variants` (one per version, append-only: layers, PNG, critic notes, approval). Chat history is kept in `messages`, feedback in `feedback` and user actions in `events`. Each table is limited to its own workspace by row-level security.

## Run it locally

You need Node 24, a Supabase project, a Vercel AI Gateway key and a Firecrawl key.

```bash
npm install
cp .env.example .env.local        # fill in the values; the backup Firecrawl key is optional
supabase link --project-ref <your-project-ref>
supabase db push                  # tables, policies and the private "ads" bucket
npm run dev                       # http://localhost:3000
```

```bash
npm test                          # unit tests (Vitest)
npm run build                     # production build
```

## Deploy

The app is a Vercel project in region `sfo1`. A push to `main` deploys production; other branches get preview URLs. Set the variables from `.env.example` in the Vercel project. `FIRECRAWL_BACKUP_API_KEY` is optional: when the main Firecrawl key runs out of credit, requests switch to it.

## More

- [Ploy decisions.pdf](Ploy%20decisions.pdf): key product, UX and engineering decisions, trade-offs and future growth
- [docs/build-plan.md](docs/build-plan.md): the first build plan
- [docs/bakeoff](docs/bakeoff/README.md): how the image model was chosen (five models compared on product fidelity, time and cost)
