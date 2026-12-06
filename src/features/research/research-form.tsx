"use client";
import { useActionState } from "react";
import { startResearch } from "./actions";

export function ResearchForm() {
  const [error, action, pending] = useActionState(startResearch, null);
  return (
    <form action={action} className="space-y-2">
      <div className="flex rounded-full border border-ink bg-card p-1.5 focus-within:ring-4 focus-within:ring-signal/20">
        <input
          name="url"
          required
          placeholder="loopycases.com"
          aria-label="Store URL"
          className="min-w-0 flex-1 bg-transparent px-4 text-lg outline-none placeholder:text-subtle/60"
        />
        <button disabled={pending} className="rounded-full bg-ink px-6 py-3 text-paper transition hover:bg-signal disabled:opacity-60">
          {pending ? "Starting…" : "Research"}
        </button>
      </div>
      {error && <p role="alert" className="px-4 text-sm text-signal">{error}</p>}
    </form>
  );
}
