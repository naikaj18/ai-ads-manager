"use client";
import { useState, useTransition } from "react";
import { failure, lost } from "@/core/errors";
import { thumb } from "@/features/brief/candidate";
import { applyPhoto } from "./actions";

interface Props {
  photos: string[];
  /** The product's own photo, the one new ads start from. */
  main: string | null;
  ads: { id: string; label: string; photo: string | null }[];
}

/** The product's store photos above its ads: pick one, then the ads to show it in. Each ad keeps its own photo. */
export function PhotoStrip({ photos, main, ads }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (!photos.length) return null;
  const apply = (ids: string[]) =>
    start(async () => {
      const error = failure(await applyPhoto(ids, picked!).catch(lost));
      setError(error && `Couldn't use this photo: ${error}`);
      if (!error) setPicked(null);
    });
  return (
    <section aria-label="Product photos" className="space-y-3">
      <p className="text-sm">
        <span className="font-medium">Product photos</span>{" "}
        <span className="text-subtle">
          · {photos.length} from the store. Pick one to use it in an ad: a clean shot is cut out, any other is shown whole.
        </span>
      </p>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {photos.map((src, i) => {
          const used = ads.flatMap((a, n) => (a.photo === src ? [n + 1] : []));
          const on = picked === src;
          return (
            <button
              key={src}
              aria-pressed={on}
              aria-label={`Photo ${i + 1}${used.length ? `, in ad ${used.join(" and ")}` : ""}`}
              disabled={pending}
              onClick={() => setPicked(on ? null : src)}
              className={`relative size-24 shrink-0 overflow-hidden rounded-xl border bg-white transition disabled:cursor-wait ${on ? "border-ink ring-2 ring-ink" : "border-line hover:border-subtle"}`}
            >
              <img src={thumb(src)} alt="" loading="lazy" className="size-full object-contain p-1" />
              {src === main && <span className="absolute top-1 left-1 rounded-full bg-paper/90 px-1.5 text-[10px] text-subtle">Main</span>}
              {used.length > 0 && <span className="absolute bottom-1 left-1 rounded-full bg-ink px-1.5 text-[10px] text-paper">Ad {used.join(", ")}</span>}
            </button>
          );
        })}
      </div>
      {picked && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-subtle">Use it in</span>
          {ads.map((a, n) => (
            <button key={a.id} disabled={pending || a.photo === picked} onClick={() => apply([a.id])} className="rounded-full border border-line px-3 py-1.5 hover:border-ink disabled:opacity-50">
              {String(n + 1).padStart(2, "0")} {a.label}
            </button>
          ))}
          {ads.length > 1 && (
            <button disabled={pending || ads.every((a) => a.photo === picked)} onClick={() => apply(ads.filter((a) => a.photo !== picked).map((a) => a.id))} className="rounded-full bg-ink px-3 py-1.5 text-paper hover:bg-black disabled:opacity-50">
              All ads
            </button>
          )}
          <a href={picked} target="_blank" rel="noreferrer" className="text-subtle hover:text-ink">
            Full size ↗
          </a>
        </div>
      )}
      {pending && <p className="text-sm text-subtle">Putting the photo in…</p>}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </section>
  );
}
