"use client";
import { ArrowUpRight, Check } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";
import { failure, lost } from "@/core/errors";
import { priceTag } from "@/features/composer/layers";
import { chooseProduct } from "./actions";
import type { Candidate } from "./candidate";
import { useLocked } from "./lock";
import { PhotoChooser } from "./photo-chooser";

export function ProductChooser({ campaignId, products, selected, recommended }: { campaignId: string; products: Candidate[]; selected: string | null; recommended: string | null }) {
  const [current, setCurrent] = useOptimistic(selected);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const locked = useLocked(pending);
  const chosen = products.find((p) => p.id === current);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {products.map((p) => {
          const tag = priceTag(p);
          const on = p.id === current;
          return (
            <button
              key={p.id}
              aria-pressed={on}
              disabled={pending || locked}
              onClick={() =>
                start(async () => {
                  setCurrent(p.id);
                  const error = failure(await chooseProduct(campaignId, p.id).catch(lost));
                  setError(error && `Couldn't use ${p.title}: ${error}`);
                })
              }
              className={`group relative overflow-hidden rounded-2xl border bg-card text-left transition ${on ? "border-ink ring-2 ring-ink" : "border-line hover:border-subtle"}`}
            >
              {p.id === recommended && (
                <span className="absolute top-3 left-3 z-10 rounded-full bg-ink px-2.5 py-1 text-xs text-paper">Recommended</span>
              )}
              {on && <Check className="absolute top-3 right-3 z-10 size-6 rounded-full bg-ink p-1 text-paper" aria-hidden />}
              <div className="aspect-square bg-white">{p.photo && <img src={p.photo} alt="" className="size-full object-contain p-3" />}</div>
              <div className="space-y-1 border-t border-line p-3">
                <p className="line-clamp-1 font-medium">{p.title}</p>
                <p className="text-sm text-subtle">
                  {tag?.now}
                  {tag?.was && <span className="ml-2 line-through">{tag.was}</span>}
                </p>
                <p className="text-xs text-subtle">{p.clean ? "Clean product shot" : "Lifestyle photo, shown as a card"}</p>
              </div>
            </button>
          );
        })}
      </div>
      {chosen && <PhotoChooser key={chosen.id} campaignId={campaignId} product={chosen} />}
      {chosen?.url && (
        <a href={chosen.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-subtle underline-offset-4 hover:text-ink hover:underline">
          See {chosen.title} on {new URL(chosen.url).hostname.replace(/^www\./, "")} <ArrowUpRight className="size-4" aria-hidden />
        </a>
      )}
      {pending && <p className="text-sm text-subtle">Getting this product ready. A different kind of product gets its own three angles…</p>}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
