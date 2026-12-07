"use client";
import { useTransition } from "react";
import { newBrief } from "./actions";

export function NewBriefButton({ brandId, label, quiet }: { brandId: string; label: string; quiet?: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button
      disabled={pending}
      onClick={() => start(() => newBrief(brandId))}
      className={`rounded-full px-5 py-2.5 disabled:opacity-60 ${quiet ? "border border-line bg-card hover:border-ink" : "bg-ink text-paper hover:bg-signal"}`}
    >
      {pending ? "Planning your campaign… about 30 seconds" : label}
    </button>
  );
}
