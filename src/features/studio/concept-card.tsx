"use client";
import { useState, useTransition } from "react";
import { discardConcept, updateConcept } from "./actions";

interface Props {
  adId: string;
  headline: string;
  cta: string;
  angle: string;
  product: string;
  image: string | null;
}

/** A concept not generated yet: edit its copy in place before it becomes an ad. */
export function ConceptCard({ adId, headline, cta, angle, product, image }: Props) {
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const save = (form: FormData) =>
    start(async () => {
      await updateConcept(adId, { headline: String(form.get("headline")).trim(), cta: String(form.get("cta")).trim() });
      setSaved(true);
    });
  return (
    <form action={save} onChange={() => setSaved(false)} className="flex flex-col gap-3 rounded-2xl border border-dashed border-line bg-card p-4">
      <div className="flex items-center gap-3">
        {image && <img src={image} alt="" className="size-14 rounded-lg border border-line object-cover" />}
        <div className="min-w-0 text-xs text-subtle">
          <p className="truncate font-medium text-ink">{product}</p>
          <p>{angle}</p>
        </div>
      </div>
      <input name="headline" defaultValue={headline} minLength={3} maxLength={48} className="rounded-lg border border-line bg-paper px-3 py-2 font-display text-xl" />
      <input name="cta" defaultValue={cta} minLength={2} maxLength={22} className="rounded-lg border border-line bg-paper px-3 py-2 text-sm" />
      <div className="flex gap-2">
        <button disabled={pending} className="rounded-full border border-line px-3.5 py-1.5 text-xs hover:border-ink disabled:opacity-50">
          {pending ? "Saving…" : saved ? "Saved" : "Save concept"}
        </button>
        <button type="button" disabled={pending} onClick={() => start(() => discardConcept(adId))} className="rounded-full px-3 py-1.5 text-xs text-subtle hover:text-red-800">
          Remove
        </button>
      </div>
    </form>
  );
}
