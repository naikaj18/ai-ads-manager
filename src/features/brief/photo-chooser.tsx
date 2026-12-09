"use client";
import { Check } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";
import { failure, lost } from "@/core/errors";
import { choosePhoto } from "./actions";
import { thumb, type Candidate } from "./candidate";
import { useLocked } from "./lock";

/** All the chosen product's store photos, the ads' one marked: the agent's pick stays unless the marketer picks another. */
export function PhotoChooser({ campaignId, product }: { campaignId: string; product: Candidate }) {
  const [current, setCurrent] = useOptimistic(product.photo);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const locked = useLocked(pending);
  if (product.photos.length < 2) return null;
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">
        Photo for the ads <span className="font-normal text-subtle">· A clean shot is cut out onto each ad; a lifestyle photo is shown whole, as a card.</span>
      </p>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {product.photos.map((src, i) => {
          const on = src === current;
          return (
            <button
              key={src}
              aria-pressed={on}
              aria-label={`Photo ${i + 1}`}
              disabled={pending || locked}
              onClick={() =>
                start(async () => {
                  setCurrent(src);
                  const error = failure(await choosePhoto(campaignId, src).catch(lost));
                  setError(error && `Couldn't use this photo: ${error}`);
                })
              }
              className={`relative size-20 shrink-0 overflow-hidden rounded-lg border bg-white disabled:cursor-wait ${on ? "border-ink ring-2 ring-ink" : "border-line hover:border-subtle"}`}
            >
              <img src={thumb(src)} alt="" loading="lazy" className="size-full object-contain p-1" />
              {on && <Check className="absolute top-1 right-1 size-4 rounded-full bg-ink p-0.5 text-paper" aria-hidden />}
            </button>
          );
        })}
      </div>
      {pending && <p className="text-sm text-subtle">Getting this photo ready for the ads…</p>}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
