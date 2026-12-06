"use client";
import { useState, useTransition } from "react";
import { generateSelected } from "@/features/studio/actions";

export interface PickableConcept {
  adId: string;
  headline: string;
  angle: string;
  product: string;
}

interface Props {
  campaignId: string;
  concepts: PickableConcept[];
  open: boolean;
  onDone: (summary: string) => void;
}

/** Pause #2 (guided mode): the marketer picks which concepts become ads. Concepts stay editable on the canvas. */
export function ConceptPicker({ campaignId, concepts, open, onDone }: Props) {
  const [picked, setPicked] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const selected = picked ?? concepts.map((c) => c.adId);

  if (!open) return <p className="text-sm text-subtle">Concepts picked.</p>;
  if (!concepts.length) return <p className="text-sm text-subtle">Loading concepts…</p>;

  const toggle = (id: string) => setPicked(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const submit = () =>
    start(async () => {
      try {
        onDone(await generateSelected(campaignId, selected));
      } catch {
        setError("Couldn't start generating. Try again.");
      }
    });

  return (
    <div className="mt-2 space-y-2 rounded-2xl border border-line bg-card p-3 shadow-sm">
      {concepts.map((c) => (
        <label key={c.adId} className="flex cursor-pointer gap-3 rounded-xl p-2 hover:bg-paper">
          <input type="checkbox" checked={selected.includes(c.adId)} onChange={() => toggle(c.adId)} className="mt-1" />
          <span className="min-w-0">
            <span className="block font-medium">{c.headline}</span>
            <span className="block text-xs text-subtle">
              {c.product} · {c.angle}
            </span>
          </span>
        </label>
      ))}
      {error && <p className="text-sm text-red-800">{error}</p>}
      <button
        onClick={submit}
        disabled={pending || !selected.length}
        className="w-full rounded-full bg-signal px-4 py-2.5 text-sm font-medium text-white transition hover:bg-signal/90 disabled:opacity-50"
      >
        {pending ? "Starting…" : `Make ${selected.length} ad${selected.length === 1 ? "" : "s"}`}
      </button>
    </div>
  );
}
