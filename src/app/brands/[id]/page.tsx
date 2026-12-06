import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/adapters/db/server";
import type { Kit } from "@/core/kit";
import { retryResearch } from "@/features/research/actions";
import { KitPanel } from "@/features/research/kit-panel";
import { LiveBrand } from "@/features/research/live-brand";
import { ProductGrid } from "@/features/research/product-grid";
import { StatusPill } from "@/features/research/status-pill";
import { AppHeader } from "../../app-header";

const STUCK_MS = 3 * 60_000;
const SHOWN = 30;

async function Brand({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await db();
  const [{ data: brand }, { data: products, count }] = await Promise.all([
    supabase.from("brands").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("products")
      .select("id, title, price, compare_at_price, currency, available, images", { count: "exact" })
      .eq("brand_id", id)
      .order("created_at")
      .limit(SHOWN),
  ]);
  if (!brand) notFound();
  const kit = brand.kit as Partial<Kit>;
  const report = brand.report as { missing?: string[] };
  // Server component: rendered once per request, so reading the clock here is fine.
  // eslint-disable-next-line react-hooks/purity
  const stuck = brand.status === "researching" && Date.now() - Date.parse(brand.updated_at) > STUCK_MS;

  return (
    <main className="mx-auto max-w-6xl space-y-10 px-6 pb-24">
      {brand.status === "researching" && !stuck && <LiveBrand id={brand.id} />}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line pt-6 pb-8">
        <div className="flex items-center gap-5">
          {kit.logo?.value && (
            <img src={kit.logo.value} alt="" className="h-14 max-w-40 rounded-lg border border-line bg-card object-contain p-2" />
          )}
          <div>
            <h1 className="font-display text-5xl tracking-tight">{kit.name?.value ?? brand.domain}</h1>
            <a href={brand.url} target="_blank" rel="noreferrer" className="text-sm text-subtle hover:text-ink">
              {brand.domain} ↗
            </a>
          </div>
        </div>
        <StatusPill status={stuck ? "failed" : brand.status} />
      </header>

      {brand.status === "researching" && !stuck && (
        <div className="rounded-2xl border border-line bg-card p-8">
          <p className="font-display text-3xl">Reading the store…</p>
          <p className="mt-2 max-w-prose text-subtle">
            Finding products, logo, colors and how the brand talks. This takes about 30 seconds, and it keeps going if you
            leave this page.
          </p>
          <div className="mt-6 h-1 overflow-hidden rounded-full bg-line">
            <div className="h-full w-1/3 animate-pulse rounded-full bg-signal" />
          </div>
        </div>
      )}

      {(brand.status === "failed" || stuck) && (
        <form action={retryResearch} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 p-6">
          <p className="text-red-900">{stuck ? "Research stopped before finishing." : brand.error}</p>
          <input type="hidden" name="url" value={brand.url} />
          <input type="hidden" name="force" value="1" />
          <button className="rounded-full bg-ink px-5 py-2 text-paper hover:bg-signal">Try again</button>
        </form>
      )}

      {brand.status === "ready" && (
        <>
          <KitPanel kit={kit} missing={report.missing ?? []} />
          <ProductGrid products={products ?? []} total={count ?? 0} />
        </>
      )}
    </main>
  );
}

export default function BrandPage({ params }: PageProps<"/brands/[id]">) {
  return (
    <>
      <AppHeader />
      <Suspense fallback={<p className="mx-auto max-w-6xl px-6 py-10 text-subtle">Loading…</p>}>
        <Brand params={params} />
      </Suspense>
    </>
  );
}
