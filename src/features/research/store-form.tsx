"use client";
import { ArrowUpRight, Globe } from "lucide-react";
import { useActionState, useEffect, useRef } from "react";
import { startResearch } from "./actions";

interface Props {
  initialUrl?: string;
  examples: { label: string; url: string }[];
}

/** The only required input. After sign-in the visitor lands back here with the URL filled in, and it continues. */
export function StoreForm({ initialUrl, examples }: Props) {
  const [error, action, pending] = useActionState(startResearch, null);
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (initialUrl) form.current?.requestSubmit();
  }, [initialUrl]);
  const tryExample = (url: string) => {
    if (input.current) input.current.value = url;
    form.current?.requestSubmit();
  };
  return (
    <div className="mt-10 w-full max-w-xl">
      <form ref={form} action={action} className="flex items-center gap-2 rounded-full border border-line bg-card p-1.5 pl-5 shadow-sm focus-within:border-ink">
        <Globe className="size-5 shrink-0 text-subtle" aria-hidden />
        <input
          ref={input}
          name="url"
          defaultValue={initialUrl}
          required
          placeholder="Enter your store URL"
          aria-label="Store URL"
          className="min-w-0 flex-1 bg-transparent py-2 text-lg outline-none placeholder:text-subtle autofill:shadow-[inset_0_0_0_100px_var(--color-card)]"
        />
        <button disabled={pending} className="flex items-center gap-1 rounded-full bg-ink px-5 py-3 font-medium text-white transition hover:bg-black disabled:opacity-60">
          {pending ? "Starting…" : "Create ads"} <ArrowUpRight className="size-4" aria-hidden />
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-sm">
        <span className="text-subtle">Try an example</span>
        {examples.map((e) => (
          <button key={e.url} type="button" disabled={pending} onClick={() => tryExample(e.url)} className="rounded-full border border-line bg-card px-3 py-1 hover:border-ink">
            {e.label}
          </button>
        ))}
      </div>
    </div>
  );
}
