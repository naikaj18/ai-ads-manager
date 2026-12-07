"use client";
import { Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import { failure, lost } from "@/core/errors";
import type { Moment } from "@/core/season";
import type { Brief } from ".";
import { setSeason } from "./actions";

interface Props {
  campaignId: string;
  /** The moment ahead, if one is near. */
  upcoming: Moment | null;
  active: Brief["moment"];
  /** Offers the store advertises: one click fills the offer. */
  suggestions: string[];
}

/** "Christmas is in 18 days": one click themes the campaign for it, with an optional offer shown on each ad. */
export function SeasonOption({ campaignId, upcoming, active, suggestions }: Props) {
  const [offer, setOffer] = useState(active?.offer ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!upcoming && !active) return null;
  const name = active?.name ?? upcoming!.name;
  const days = upcoming?.days ?? 0;
  const run = (on: boolean) =>
    start(async () => {
      const error = failure(await setSeason(campaignId, on, offer).catch(lost));
      setError(error && `Couldn't rewrite the angles: ${error}`);
    });

  return (
    <section className="space-y-3 rounded-2xl border border-signal/30 bg-signal/5 p-5">
      <p className="flex items-center gap-2 font-medium">
        <Sparkles className="size-4 text-signal" aria-hidden />
        {active ? `This is a ${name} campaign.` : `${name} is ${days === 0 ? "today" : `${days} day${days === 1 ? "" : "s"} away`}.`}
      </p>
      <p className="text-sm text-subtle">
        {active ? "The angles, punchlines and scenes are written for it." : `Make this a ${name} campaign: seasonal angles and punchlines, scenes dressed for ${name}.`}
      </p>
      <label className="block max-w-md space-y-1 text-sm">
        Offer <span className="text-subtle">(optional, shown in a badge on each ad)</span>
        <input
          value={offer}
          onChange={(e) => setOffer(e.target.value)}
          maxLength={32}
          disabled={pending}
          placeholder="e.g. 20% off with code JOY20"
          className="w-full rounded-lg border border-line bg-paper px-3 py-2 outline-none focus:border-ink"
        />
      </label>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-subtle">On your site:</span>
          {suggestions.map((s) => (
            <button key={s} type="button" disabled={pending} onClick={() => setOffer(s.slice(0, 32))} className="rounded-full border border-line bg-card px-3 py-1 hover:border-ink">
              {s}
            </button>
          ))}
        </div>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button disabled={pending} onClick={() => run(true)} className="rounded-full bg-ink px-5 py-2 text-paper hover:bg-signal disabled:opacity-60">
          {pending ? "Rewriting… about 20 seconds" : active ? "Save the offer" : `Make it a ${name} campaign`}
        </button>
        {active && (
          <button disabled={pending} onClick={() => run(false)} className="rounded-full border border-line px-5 py-2 hover:border-ink disabled:opacity-60">
            Back to everyday angles
          </button>
        )}
      </div>
    </section>
  );
}
