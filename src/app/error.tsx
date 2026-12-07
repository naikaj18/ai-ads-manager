"use client";
import { explain } from "@/core/errors";

/** Last resort for a page that failed to render: what went wrong (a server-side reason arrives as a code for the log). */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto max-w-lg space-y-4 px-6 pt-24 text-center">
      <h1 className="text-2xl font-semibold">This page couldn&apos;t load</h1>
      <p className="text-subtle">{explain(error)}</p>
      <button onClick={retry} className="rounded-full bg-ink px-5 py-2 text-paper hover:bg-signal">
        Try again
      </button>
    </main>
  );
}
