"use client";
import { ArrowUpRight } from "lucide-react";
import { useState, useTransition } from "react";
import { OptionPicker } from "@/components/option-picker";
import { failure, lost } from "@/core/errors";
import { CARDS, FRAMES, LOOKS, type Card, type Format, type Look } from "@/features/composer/layers";
import { adjustDirection, approveBrief } from "./actions";

export function BriefActions({ campaignId }: { campaignId: string }) {
  const [adjusting, setAdjusting] = useState(false);
  const [direction, setDirection] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [look, setLook] = useState<Look>("scene");
  const [card, setCard] = useState<Card>("cutout");
  const [format, setFormat] = useState<Format>("interstitial");
  const [rewriting, startRewrite] = useTransition();
  const [creating, startCreate] = useTransition();
  const busy = rewriting || creating;

  const rewrite = () =>
    startRewrite(async () => {
      const error = failure(await adjustDirection(campaignId, direction).catch(lost));
      setError(error && `Couldn't rewrite the brief: ${error}`);
      if (error) return;
      setAdjusting(false);
      setDirection("");
    });

  return (
    <div className="space-y-4 border-t border-line pt-8">
      <section className="space-y-3">
        <h2 className="text-sm font-medium">
          <span className="text-subtle">03 /</span> Background
        </h2>
        <div className="max-w-xl">
          <OptionPicker label="Background" options={LOOKS} defaultValue="scene" onChange={setLook} disabled={busy} />
        </div>
      </section>
      <section className="space-y-3">
        <h2 className="text-sm font-medium">
          <span className="text-subtle">04 /</span> Product
        </h2>
        <div className="max-w-xl">
          <OptionPicker label="Product" options={CARDS} defaultValue="cutout" onChange={setCard} disabled={busy} />
        </div>
      </section>
      <section className="space-y-3">
        <h2 className="text-sm font-medium">
          <span className="text-subtle">05 /</span> Format
        </h2>
        <div className="max-w-xl">
          <OptionPicker label="Format" options={FRAMES} defaultValue="interstitial" onChange={setFormat} disabled={busy} />
        </div>
      </section>
      {adjusting && (
        <div className="space-y-3">
          <textarea
            value={direction}
            onChange={(e) => setDirection(e.target.value)}
            rows={3}
            autoFocus
            placeholder="What should change? e.g. focus on gifting, more premium, lead with the warranty"
            className="w-full rounded-xl border border-line bg-card p-4 outline-none focus:border-ink"
          />
          <button disabled={busy || direction.trim().length < 3} onClick={rewrite} className="rounded-full bg-ink px-5 py-2 text-paper hover:bg-black disabled:opacity-50">
            {rewriting ? "Rewriting the brief… about 30 seconds" : "Rewrite the brief"}
          </button>
        </div>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button disabled={busy} onClick={() => setAdjusting(!adjusting)} className="rounded-full border border-line bg-card px-5 py-3 hover:border-ink disabled:opacity-50">
          {adjusting ? "Keep this direction" : "Adjust direction"}
        </button>
        <button
          disabled={busy}
          onClick={() =>
            startCreate(async () => {
              const error = failure(await approveBrief(campaignId, look, format, card).catch(lost));
              setError(error && `Couldn't start the ads: ${error}`);
            })
          }
          className="flex items-center gap-2 rounded-full bg-ink px-6 py-3 font-medium text-white hover:bg-black disabled:opacity-60"
        >
          {creating ? "Starting your campaign…" : "Create my three ads"} <ArrowUpRight className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
