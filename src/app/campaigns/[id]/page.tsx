import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/adapters/db/server";
import { signedUrls } from "@/adapters/storage";
import { LiveRefresh } from "@/components/live-refresh";
import type { ProductImage } from "@/core/catalog";
import { CampaignChat } from "@/features/agent/chat";
import { loadChat } from "@/features/agent/chat-store";
import { loadCampaign } from "@/features/agent/state";
import type { Layout } from "@/features/composer/layout";
import type { Concept } from "@/features/creative/concepts";
import type { Critique } from "@/features/image/critic";
import { AdCard, type Version } from "@/features/studio/ad-card";
import { ConceptCard } from "@/features/studio/concept-card";
import type { z } from "zod";
import { AppHeader } from "../../app-header";

// Server actions on this page start image generation that finishes after the response (after()).
export const maxDuration = 300;

const PHASE: Record<string, string> = {
  setup: "Checking the brand kit",
  concepts: "Picking concepts",
  generating: "Generating",
  reviewing: "Ready for review",
  done: "Done",
};

async function Campaign({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await db();
  const campaign = await loadCampaign(supabase, id);
  if (!campaign) notFound();
  const [messages, { data: ads }] = await Promise.all([
    loadChat(supabase, id),
    supabase
      .from("ads")
      .select("id, concept, products(title, images), variants(id, status, approved_at, change_summary, style, png_path, layout, critic, created_at)")
      .eq("campaign_id", id)
      .order("created_at"),
  ]);
  const paths = (ads ?? []).flatMap((a) => a.variants.flatMap((v) => (v.png_path ? [v.png_path] : [])));
  const [view, download] = await Promise.all([signedUrls(supabase, paths), signedUrls(supabase, paths, true)]);
  const cards = (ads ?? []).map((a) => {
    const concept = a.concept as Concept;
    const versions: Version[] = [...a.variants]
      .sort((x, y) => y.created_at.localeCompare(x.created_at))
      .map((v) => {
        const layout = v.layout as unknown as Layout;
        return {
          id: v.id,
          status: v.status,
          url: v.png_path ? (view.get(v.png_path) ?? null) : null,
          downloadUrl: v.png_path ? (download.get(v.png_path) ?? null) : null,
          approved: !!v.approved_at,
          summary: v.change_summary,
          style: v.style,
          headline: layout.headline,
          cta: layout.cta,
          issues: (v.critic as z.infer<typeof Critique> | null)?.sceneIssues ?? [],
        };
      });
    const image = (a.products?.images as ProductImage[] | undefined)?.[0]?.src ?? null;
    return { id: a.id, concept, product: a.products?.title ?? "Brand ad", image, versions };
  });
  const concepts = cards.filter((c) => !c.versions.length);
  const working = cards.some((c) => c.versions.some((v) => v.status === "queued" || v.status === "generating"));
  const approved = cards.filter((c) => c.versions.some((v) => v.approved)).length;

  return (
    <main className="mx-auto grid max-w-[1600px] gap-6 px-6 pb-6 lg:h-[calc(100dvh-88px)] lg:grid-cols-[400px_1fr]">
      {working && <LiveRefresh table="variants" />}
      <section className="flex min-h-[70dvh] flex-col rounded-3xl border border-line bg-card/60 p-4 lg:min-h-0">
        <header className="mb-3 border-b border-line pb-3">
          <Link href={`/brands/${campaign.brand_id}`} className="text-xs text-subtle hover:text-ink">
            ← {campaign.kit.name?.value ?? campaign.brands.domain}
          </Link>
          <h1 className="font-display text-3xl tracking-tight">{campaign.name}</h1>
        </header>
        <CampaignChat
          campaignId={id}
          initialMessages={messages}
          kit={campaign.kit}
          concepts={concepts.map((c) => ({ adId: c.id, headline: c.concept.headline, angle: c.concept.angle, product: c.product }))}
        />
      </section>
      <section className="min-h-0 overflow-y-auto pb-10">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-4xl tracking-tight">Canvas</h2>
          <p className="text-sm text-subtle">
            {working ? PHASE.generating : campaign.phase === "generating" ? PHASE.reviewing : PHASE[campaign.phase]}
            {cards.some((c) => c.versions.length) && ` · ${approved} of ${cards.filter((c) => c.versions.length).length} approved`}
          </p>
        </div>
        {cards.length === 0 ? (
          <div className="flex h-80 items-center justify-center rounded-3xl border border-dashed border-line text-center text-subtle">
            <p className="max-w-xs">Confirm the brand kit in the chat. Concepts and ads appear here.</p>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-6">
            {cards.map((c) =>
              c.versions.length ? (
                <AdCard key={c.id} adId={c.id} product={c.product} versions={c.versions} />
              ) : (
                <ConceptCard key={c.id} adId={c.id} headline={c.concept.headline} cta={c.concept.cta} angle={c.concept.angle} product={c.product} image={c.image} />
              ),
            )}
          </div>
        )}
      </section>
    </main>
  );
}

export default function CampaignPage({ params }: PageProps<"/campaigns/[id]">) {
  return (
    <>
      <AppHeader />
      <Suspense fallback={<p className="mx-auto max-w-6xl px-6 py-10 text-subtle">Loading…</p>}>
        <Campaign params={params} />
      </Suspense>
    </>
  );
}
