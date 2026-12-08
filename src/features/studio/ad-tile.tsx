"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { failure, lost } from "@/core/errors";
import { FRAMES } from "@/features/composer/layers";
import { retryAd, setApproved } from "./actions";
import { busy, nameOf, shown, type AdView } from "./types";

/** One ad in the gallery: the image is the exact PNG that downloads. */
export function AdTile({ ad, index, href }: { ad: AdView; index: number; href: string }) {
  const [why, setWhy] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const act = (work: () => Promise<unknown>) => start(async () => setError(failure(await work().catch(lost))));
  const v = shown(ad);
  const latest = ad.versions.at(-1);
  const working = busy(ad);
  const f = FRAMES[(v ?? latest)?.format ?? "interstitial"];
  return (
    <article className="flex flex-col gap-3">
      <Link
        href={href}
        scroll={false}
        style={{ aspectRatio: `${f.w} / ${f.h}` }}
        className="relative block overflow-hidden rounded-2xl border border-line bg-card shadow-sm transition hover:shadow-md">
        {v?.url ? (
          <img src={v.url} alt={v.copy.headline} className="size-full object-cover" />
        ) : latest?.status === "failed" ? (
          <div className="flex size-full items-center justify-center p-6 text-center text-sm text-subtle">This ad couldn&apos;t be made: {latest.error ?? "no reason was recorded."}</div>
        ) : (
          <div className="flex size-full animate-pulse flex-col items-center justify-center gap-2 bg-gradient-to-b from-line/40 to-line/80 text-sm text-subtle">
            Creating…
          </div>
        )}
        {working && v && <span className="absolute top-3 left-3 animate-pulse rounded-full bg-ink/80 px-3 py-1 text-xs text-paper">Creating version {latest!.n}…</span>}
        {v?.approved && <span className="absolute top-3 right-3 rounded-full bg-ok px-3 py-1 text-xs text-white">✓ Approved</span>}
      </Link>
      <div>
        <p className="text-sm">
          <span className="text-subtle">{String(index + 1).padStart(2, "0")}</span> <span className="font-medium">{nameOf(ad).label}</span>
        </p>
        <p className="text-sm text-subtle">{nameOf(ad).hint}</p>
      </div>
      <p className="flex items-center gap-2 text-xs text-subtle">
        <span className={`size-2 rounded-full ${v?.approved ? "bg-ok" : working ? "animate-pulse bg-signal" : "bg-subtle"}`} />
        {v?.approved ? "Approved" : working ? "Generating" : latest?.status === "failed" ? (v ? "Last revision failed" : "Failed") : "Draft"}
      </p>
      <div className="flex flex-wrap gap-2">
        {v?.approved && v.downloadUrl && (
          <a href={v.downloadUrl} className="rounded-full bg-ink px-4 py-2 text-sm text-paper hover:bg-black">
            ↓ Download
          </a>
        )}
        {latest?.status === "failed" && !v ? (
          <button disabled={pending} onClick={() => act(() => retryAd(ad.id))} className="rounded-full bg-ink px-4 py-2 text-sm text-paper hover:bg-black disabled:opacity-60">
            Try again
          </button>
        ) : (
          v && (
            <button
              disabled={pending}
              onClick={() => act(() => setApproved(v.id, !v.approved))}
              className={`rounded-full px-4 py-2 text-sm disabled:opacity-60 ${v.approved ? "border border-line hover:border-ink" : "bg-ink text-paper hover:bg-ok"}`}
            >
              {v.approved ? "Unapprove" : "✓ Approve"}
            </button>
          )
        )}
        <Link href={href} scroll={false} className="rounded-full border border-line px-4 py-2 text-sm hover:border-ink">
          Refine
        </Link>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      {v?.error && <p className="text-xs text-amber-800">{v.error}</p>}
      <button onClick={() => setWhy(!why)} aria-expanded={why} className="self-start text-sm text-subtle underline-offset-4 hover:text-ink hover:underline">
        Why this ad? {why ? "↑" : "↗"}
      </button>
      {why && (
        <dl className="space-y-3 rounded-xl border border-line bg-card p-4 text-sm">
          <div>
            <dt className="text-xs uppercase tracking-[0.15em] text-subtle">Marketing angle</dt>
            <dd>
              {ad.angle.name}: {ad.angle.tagline}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.15em] text-subtle">Audience</dt>
            <dd>{ad.angle.audience}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.15em] text-subtle">Creative hypothesis</dt>
            <dd>{ad.angle.hypothesis}</dd>
          </div>
        </dl>
      )}
    </article>
  );
}
