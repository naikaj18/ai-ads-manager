import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/adapters/db/server";
import { upcomingMoment } from "@/core/season";
import type { ProductImage } from "@/core/catalog";
import type { Kit } from "@/core/kit";
import { LiveRefresh } from "@/components/live-refresh";
import { Stepper } from "@/components/stepper";
import { productTypes, type Brief } from "@/features/brief";
import { BrandCard } from "@/features/brief/brand-card";
import { BriefView } from "@/features/brief/brief-view";
import { NewBriefButton } from "@/features/brief/new-brief-button";
import { retryResearch } from "@/features/research/actions";
import { ResearchProgress } from "@/features/research/progress";
import { toCandidate } from "@/features/brief/candidate";
import { AppHeader } from "../../app-header";

// Rewriting the brief and starting the ads run here: the brief call plus product photo checks.
export const maxDuration = 300;
const STUCK_MS = 4 * 60_000;

async function Discover({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await db();
  const [{ data: brand }, { data: campaign }] = await Promise.all([
    supabase.from("brands").select("id, domain, url, status, progress, kit, insight, error, updated_at").eq("id", id).maybeSingle(),
    supabase.from("campaigns").select("id, brief, product_id").eq("brand_id", id).eq("status", "brief").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!brand) notFound();
  const kit = brand.kit as Partial<Kit>;
  // Server component: rendered per request, so reading the clock here is fine.
  // eslint-disable-next-line react-hooks/purity
  const stuck = brand.status === "researching" && Date.now() - Date.parse(brand.updated_at) > STUCK_MS;

  if (brand.status === "failed" || stuck)
    return (
      <form action={retryResearch} className="mx-auto max-w-lg space-y-4 rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
        <p className="text-red-900">{stuck ? "Research stopped before finishing." : brand.error}</p>
        <input type="hidden" name="url" value={brand.url} />
        <input type="hidden" name="force" value="1" />
        <button className="rounded-full bg-ink px-5 py-2 text-paper hover:bg-signal">Try again</button>
      </form>
    );

  if (brand.status === "researching") {
    const { data: products } = await supabase.from("products").select("images").eq("brand_id", id).limit(5);
    const photos = (products ?? []).flatMap((p) => (p.images as ProductImage[]).slice(0, 1).map((i) => i.src));
    return (
      <>
        <Stepper at="Discover" />
        <LiveRefresh table="brands" filter={`id=eq.${brand.id}`} />
        <ResearchProgress domain={brand.domain} kit={kit} progress={brand.progress} insight={brand.insight} photos={photos} />
      </>
    );
  }

  if (!campaign)
    return (
      <div className="space-y-8">
        <h1 className="text-4xl font-semibold tracking-tight">Your brand</h1>
        <BrandCard brandId={brand.id} kit={kit} />
        <NewBriefButton brandId={brand.id} label="Plan a new campaign" />
      </div>
    );

  const brief = campaign.brief as unknown as Brief;
  const [{ data: candidates }, types] = await Promise.all([
    supabase.from("products").select("id, title, price, compare_at_price, currency, hero, images").in("id", brief.candidates),
    productTypes(supabase, brand.id),
  ]);
  const products = brief.candidates.flatMap((cid) => {
    const p = candidates?.find((c) => c.id === cid);
    return p ? [toCandidate(p)] : [];
  });
  return (
    <>
      <Stepper at="Create" />
      <BriefView
        brandId={brand.id}
        storeUrl={brand.url}
        season={upcomingMoment(new Date())}
        campaignId={campaign.id} kit={kit} brief={brief} products={products} selected={campaign.product_id} types={types} />
    </>
  );
}

export default function DiscoverPage({ params }: PageProps<"/discover/[id]">) {
  return (
    <>
      <AppHeader />
      <main className="mx-auto max-w-5xl space-y-12 px-6 pt-8 pb-24">
        <Suspense fallback={<p className="text-center text-subtle">Loading…</p>}>
          <Discover params={params} />
        </Suspense>
      </main>
    </>
  );
}
