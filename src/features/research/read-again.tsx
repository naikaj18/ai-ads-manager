"use client";
import { useActionState } from "react";
import { startResearch } from "./actions";

/** Researches the store again; if that can't start, says why. */
export function ReadAgain({ url, label, className }: { url: string; label: string; className: string }) {
  const [error, action, pending] = useActionState(startResearch, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="url" value={url} />
      <input type="hidden" name="force" value="1" />
      <button disabled={pending} className={className}>
        {pending ? "Starting…" : label}
      </button>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </form>
  );
}
