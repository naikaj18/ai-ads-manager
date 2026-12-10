import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/adapters/db/server";
import { signedUrls } from "@/adapters/storage";
import { explain } from "@/core/errors";
import type { ProductImage } from "@/core/catalog";
import type { Kit } from "@/core/kit";
import { LiveRefresh } from "@/components/live-refresh";
import { CreativeDirector } from "@/features/agent/chat";
import { loadChat } from "@/features/agent/chat-store";
import type { Angle } from "@/features/brief";
import { NewBriefButton } from "@/features/brief/new-brief-button";
import { paletteOf, type Layers } from "@/features/composer/layers";
import type { Hero } from "@/features/image/hero";
import { AdTile } from "@/features/studio/ad-tile";
import { PhotoStrip } from "@/features/studio/photo-strip";
import { EditCreative } from "@/features/studio/editor/edit-creative";
import { busy, nameOf, shown, type AdView } from "@/features/studio/types";
import { AppHeader } from "../../app-header";

// A revision started from here (feedback or the agent) keeps painting after the response (after()).
export const maxDuration = 300;

async function Studio({ params, searchParams }: PageProps<"/studio/[id]">) {
  const { id } = await params;
  const { ad: open, filter } = await searchParams;
  const supabase = await db();
  const { data: c, error } = await supabase
    .from("campaigns")
    .select("id, name, status, brand_id, created_at, brands!inner(kit), products(title, hero, images)")
    .eq("id", id)
    .neq("status", "archived")
    .maybeSingle();
  if (error) return <p className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900">This campaign couldn&apos;t load: {explain(error)}</p>;
  if (!c || c.status === "brief") notFound();
  const [{ data: rows, error: adsError }, messages] = await Promise.all([
    supabase
      .from("ads")
      .select("id, angle, variants(id, parent_id, status, error, png_path, approved_at, change_summary, layers, style, critic, created_at, feedback(text))")
      .eq("campaign_id", id)
      .order("created_at"),
    loadChat(supabase, id),
  ]);
  if (adsError) return <p className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900">The ads couldn&apos;t load: {explain(adsError)}</p>;
  const paths = (rows ?? []).flatMap((a) => a.variants.flatMap((v) => (v.png_path ? [v.png_path] : [])));
  const [view, download] = await Promise.all([signedUrls(supabase, paths), signedUrls(supabase, paths, true)]);

  const main = (c.products?.hero as Hero | null)?.src ?? null;
  const ads: AdView[] = (rows ?? []).map((a) => {
    const sorted = [...a.variants].sort((x, y) => x.created_at.localeCompare(y.created_at));
    return {
      id: a.id,
      angle: a.angle as unknown as Angle,
      versions: sorted.map((v, i) => {
        const l = v.layers as unknown as Layers;
        return {
          id: v.id,
          n: i + 1,
          status: v.status,
          url: v.png_path ? (view.get(v.png_path) ?? null) : null,
          downloadUrl: v.png_path ? (download.get(v.png_path) ?? null) : null,
          approved: !!v.approved_at,
          changes: (v.change_summary ?? "").split("\n").filter(Boolean),
          feedback: (sorted.find((p) => p.id === v.parent_id)?.feedback ?? []).map((f) => f.text),
          copy: l.copy,
          price: l.price,
          // A store-photo version (made before prints) shows as its prints on the brand color.
          look: l.background.look === "photo" ? "plain" : (l.background.look ?? "scene"),
          backdrop: l.background.backdrop,
          tones: l.background.tones,
          // Versions made before palettes were kept have the brand's.
          scheme: { composition: l.composition, format: l.format, background: { palette: l.background.palette ?? paletteOf(c.brands.kit as Partial<Kit>), canvas: l.background.canvas, backdrop: l.background.backdrop, card: l.background.card, look: l.background.look }, style: { cta: l.style.cta }, product: l.product && { kind: l.product.kind, bleed: l.product.bleed } },
          card: l.background.card ?? (l.background.look === "photo" ? "print" : undefined),
          composition: l.composition,
          hasProduct: !!l.product,
          // Detail and Poster show their source photo; versions made before ads kept their own photo show the product's.
          photo: l.product ? ((l.composition === "detail" || l.composition === "poster" ? l.background.source : undefined) ?? l.product.src ?? main) : null,
          format: l.format ?? "interstitial",
          issues: ((v.critic as { sceneIssues?: string[] } | null)?.sceneIssues ?? []).slice(0, 3),
          error: v.error,
        };
      }),
    };
  });

  const kit = c.brands.kit as Partial<Kit>;
  const product = c.products?.title ?? "your brand";
  const approved = ads.filter((a) => shown(a)?.approved);
  const working = ads.some(busy);
  const firstDone = ads.every((a) => a.versions.some((v) => v.status !== "queued" && v.status !== "generating"));
  const composed = ads.some((a) => a.versions.some((v) => v.composition));
  const names = ads.map((a) => nameOf(a).label.toLowerCase()).join(", ");
  const intro =
    approved.length === ads.length && ads.length
      ? "All three are approved. Download them, or let's promote another product."
      : firstDone
        ? `Your campaign is ready. ${composed ? "One message, three compositions" : "I explored three angles"}: ${names}. I'd start with the ${names.split(", ")[0]} ad.`
        : `I'm creating three distinct ads for ${product}, ${composed ? "one message as a studio shot, a close-up detail (a headline poster when the store has no close-up) and an editorial frame" : "one for each reason to buy"}. Each appears as soon as it's done, in about 30 seconds.`;
  const listed = filter === "approved" ? ads.filter((a) => shown(a)?.approved) : ads;
  const openAd = typeof open === "string" ? ads.find((a) => a.id === open) : undefined;
  const photos = [...new Set(((c.products?.images ?? []) as ProductImage[]).map((i) => i.src))];
  const base = `/studio/${id}${filter === "approved" ? "?filter=approved" : ""}`;
  const href = (adId: string) => `/studio/${id}?${new URLSearchParams({ ...(filter === "approved" && { filter }), ad: adId })}`;

  return (
    <>
      <AppHeader trail={`${kit.name?.value ?? ""} / ${c.name}`} />
      {working && <LiveRefresh table="variants" />}
      <div className="grid min-h-0 flex-1 lg:grid-cols-[1fr_360px]">
        <main className="min-w-0 space-y-8 overflow-y-auto px-6 py-8 lg:px-10">
          {approved.length === ads.length && ads.length > 0 && (
            <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-ink p-6 text-paper">
              <div>
                <h2 className="text-2xl font-semibold">Your campaign is ready ✓</h2>
                <p className="text-paper/70">{approved.length} approved creatives. Your brand kit is saved for the next one.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {approved.map((a) => (
                  <a key={a.id} href={shown(a)!.downloadUrl ?? undefined} className="rounded-full border border-paper/30 px-4 py-2 text-sm hover:border-paper">
                    ↓ {nameOf(a).label}
                  </a>
                ))}
                <NewBriefButton brandId={c.brand_id} label="Promote another product" quiet />
              </div>
            </section>
          )}
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-subtle">{product}</p>
              <h1 className="display mt-2 text-5xl">{composed ? "One message, three ways." : "Three reasons to buy."}</h1>
              <p className="mt-1 text-sm text-subtle">
                {working ? `Creating your campaign · ${ads.filter((a) => shown(a)).length} of ${ads.length} complete` : "Ready for review"}
              </p>
            </div>
            <nav className="flex items-center gap-2 text-sm">
              <Link href={`/studio/${id}`} className={`rounded-full px-3 py-1.5 ${filter !== "approved" ? "bg-ink text-paper" : "border border-line"}`}>
                All {ads.length}
              </Link>
              <Link href={`/studio/${id}?filter=approved`} className={`rounded-full px-3 py-1.5 ${filter === "approved" ? "bg-ink text-paper" : "border border-line"}`}>
                Approved {approved.length}
              </Link>
              <Link href={`/discover/${c.brand_id}`} className="ml-2 text-subtle hover:text-ink">
                Brand kit ↗
              </Link>
            </nav>
          </header>
          <PhotoStrip
            photos={photos}
            main={main}
            ads={ads.filter((a) => shown(a)?.hasProduct).map((a) => ({ id: a.id, label: nameOf(a).label, photo: shown(a)!.photo }))}
          />
          <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {listed.map((ad) => (
              <AdTile key={ad.id} ad={ad} index={ads.indexOf(ad)} href={href(ad.id)} />
            ))}
          </div>
          {!listed.length && <p className="text-subtle">Nothing approved yet.</p>}
        </main>
        <aside className="border-line bg-card px-6 py-8 lg:sticky lg:top-0 lg:h-[calc(100dvh-4rem)] lg:border-l">
          <CreativeDirector
            campaignId={id}
            initialMessages={messages}
            intro={intro}
            steps={[
              { label: "Creative plan", done: true },
              { label: `Product selected: ${product}`, done: true },
              { label: "Generating ads", done: firstDone && !working },
            ]}
          />
        </aside>
      </div>
      {openAd && (
        <EditCreative
          ad={openAd}
          close={base}
          nav={{ n: ads.indexOf(openAd) + 1, of: ads.length, prev: href(ads.at(ads.indexOf(openAd) - 1)!.id), next: href(ads[(ads.indexOf(openAd) + 1) % ads.length].id) }}
          photos={photos}
          campaignId={id}
          others={ads.filter((a) => a !== openAd).map((a) => a.id)}
        />
      )}
    </>
  );
}

export default function StudioPage(props: PageProps<"/studio/[id]">) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Suspense fallback={<p className="p-10 text-subtle">Loading…</p>}>
        <Studio {...props} />
      </Suspense>
    </div>
  );
}
