"use client";
import { useState, useTransition } from "react";
import { failure, lost } from "@/core/errors";
import type { Look, Preset } from "@/features/composer/style";
import { setLook } from "./actions";
import { useLocked } from "./lock";

interface Props {
  campaignId: string;
  /** Each look drawn in this brand's colors. */
  options: { key: Preset; label: string; hint: string; svg: string }[];
  /** The planner's art direction, and the look the ads will be made in. */
  planned: Look | undefined;
  current: Preset;
}

/** The campaign's art direction: the agent's look and why, or another one the marketer picks. All are drawn in code. */
export function LookPicker({ campaignId, options, planned, current }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const off = useLocked(pending) || pending;
  const pick = (preset: Preset) =>
    start(async () => {
      const error = failure(await setLook(campaignId, preset).catch(lost));
      setError(error && `Couldn't change the look: ${error}`);
    });

  return (
    <div className="space-y-4">
      {planned && (
        <p className="max-w-2xl leading-relaxed">
          <span className="font-medium capitalize">{planned.mood}.</span> {planned.why}
        </p>
      )}
      <div role="radiogroup" aria-label="Look" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            role="radio"
            aria-checked={o.key === current}
            disabled={off}
            onClick={() => o.key !== current && pick(o.key)}
            className={`overflow-hidden rounded-2xl border text-left transition disabled:cursor-wait ${o.key === current ? "border-ink ring-2 ring-signal" : "border-line hover:border-ink"}`}
          >
            <img src={`data:image/svg+xml,${encodeURIComponent(o.svg)}`} alt="" className="aspect-[4/3] w-full object-cover" />
            <span className="block px-3 py-2.5">
              <span className="flex items-center justify-between gap-2 text-sm font-medium">
                {o.label}
                {o.key === planned?.preset && <span className="text-xs font-normal text-subtle">Agent pick</span>}
              </span>
              <span className="block text-xs text-subtle">{o.hint}</span>
            </span>
          </button>
        ))}
      </div>
      <p className="text-xs text-subtle">Drawn in code from your brand colors: fonts, colors, texture and type can all be changed per ad in the studio.</p>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
