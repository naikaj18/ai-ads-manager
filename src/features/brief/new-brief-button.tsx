"use client";
import { useState, useTransition } from "react";
import { failure, lost } from "@/core/errors";
import { newBrief } from "./actions";

export function NewBriefButton({ brandId, label, quiet }: { brandId: string; label: string; quiet?: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const plan = () =>
    start(async () => {
      const error = failure(await newBrief(brandId).catch(lost));
      setError(error && `Couldn't plan a campaign: ${error}`);
    });
  return (
    <div className="space-y-2">
      <button
        disabled={pending}
        onClick={plan}
        className={`rounded-full px-5 py-2.5 disabled:opacity-60 ${quiet ? "border border-line bg-card hover:border-ink" : "bg-ink text-paper hover:bg-signal"}`}
      >
        {pending ? "Planning your campaign… about 30 seconds" : label}
      </button>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
