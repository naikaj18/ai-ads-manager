import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/adapters/db/server";
import { signedUrls } from "@/adapters/storage";
import { Inflatable } from "@/components/ploy";
import { explain } from "@/core/errors";
import type { Kit } from "@/core/kit";
import { AppHeader } from "../app-header";

const BALLOONS = ["pink", "yellow", "blue"] as const;

const FILTERS = { all: "All campaigns", draft: "Draft", approved: "Approved" } as const;
type Filter = keyof typeof FILTERS;

const updated = (iso: string) => {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  return days === 0 ? "Updated today" : days === 1 ? "Updated yesterday" : `Updated ${days} days ago`;
};

async function Campaigns({ searchParams }: { searchParams: PageProps<"/campaigns">["searchParams"] }) {
  const { filter: f } = await searchParams;
  const filter: Filter = f === "draft" || f === "approved" ? f : "all";
  const supabase = await db();
  const { data, error } = await supabase
    .from("campaigns")
    .select("id, name, status, brand_id, updated_at, brands!inner(kit), ads(variants(png_path, status, approved_at, created_at))")
    .neq("status", "archived")
    .order("updated_at", { ascending: false });
  if (error) return <p className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900">Your campaigns couldn&apos;t load: {explain(error)}</p>;
  const rows = (data ?? []).map((c) => {
    const latest = c.ads.map((a) => {
      const done = a.variants.filter((v) => v.status === "ready").sort((x, y) => y.created_at.localeCompare(x.created_at));
      return done.find((v) => v.approved_at) ?? done[0];
    });
    return { ...c, thumbs: latest.flatMap((v) => (v?.png_path ? [v.png_path] : [])), approved: latest.filter((v) => v?.approved_at).length };
  });
  const listed = rows.filter((c) => (filter === "draft" ? c.status === "brief" || c.approved < c.ads.length : filter === "approved" ? c.ads.length > 0 && c.approved === c.ads.length : true));
  const urls = await signedUrls(supabase, listed.flatMap((c) => c.thumbs));
  const tabs = (
    <nav className="flex gap-2 text-sm">
      {(Object.keys(FILTERS) as Filter[]).map((k) => (
        <Link key={k} href={k === "all" ? "/campaigns" : `/campaigns?filter=${k}`} className={`rounded-full px-3 py-1.5 ${filter === k ? "bg-ink text-paper" : "border border-line hover:border-ink"}`}>
          {FILTERS[k]}
        </Link>
      ))}
    </nav>
  );
  if (!rows.length)
    return (
      <div className="flex flex-col items-center rounded-2xl bg-card p-12 text-center">
        <Inflatable color="blue" className="h-28 w-auto" />
        <p className="display mt-6 text-4xl">No campaigns yet.</p>
        <p className="mt-1 text-subtle">Enter a store URL and your creative director will plan the first one.</p>
        <Link href="/" className="mt-6 inline-block rounded-full bg-ink px-5 py-2.5 text-paper hover:bg-black">
          Create ads
        </Link>
      </div>
    );
  return (
    <>
      {tabs}
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {listed.map((c, n) => (
        <li key={c.id}>
          <Link href={c.status === "brief" ? `/discover/${c.brand_id}` : `/studio/${c.id}`} className="block rounded-2xl border border-line bg-card p-4 transition hover:shadow-md">
            {c.thumbs.length ? (
              <div className="grid h-44 grid-cols-3 gap-2">
                {[0, 1, 2].map((i) =>
                  c.thumbs[i] ? (
                    <img key={i} src={urls.get(c.thumbs[i]) ?? undefined} alt="" className="size-full rounded-lg object-cover" />
                  ) : (
                    <div key={i} className="rounded-lg bg-paper" />
                  ),
                )}
              </div>
            ) : (
              <div className="grid h-44 place-items-center rounded-lg bg-paper">
                <Inflatable color={BALLOONS[n % BALLOONS.length]} className="h-24 w-auto" />
              </div>
            )}
            <p className="mt-4 font-medium">{(c.brands.kit as Partial<Kit>).name?.value}</p>
            <p className="text-subtle">{c.status === "brief" ? "Draft brief" : c.name}</p>
            <p className="mt-2 text-sm text-subtle">
              {c.status === "brief" ? "Not generated yet" : `${c.ads.length} ads · ${c.approved} approved`} · {updated(c.updated_at)}
            </p>
          </Link>
        </li>
      ))}
      </ul>
    </>
  );
}

export default function CampaignsPage({ searchParams }: PageProps<"/campaigns">) {
  return (
    <>
      <AppHeader />
      <main className="mx-auto max-w-6xl space-y-8 px-6 pt-10 pb-24">
        <header>
          <h1 className="display text-5xl sm:text-6xl">Your campaigns</h1>
          <p className="mt-1 text-subtle">All your brands, ideas and approved creatives.</p>
        </header>
        <Suspense fallback={<p className="text-subtle">Loading…</p>}>
          <Campaigns searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
