"use client";
import { Pencil } from "lucide-react";
import { useState, useTransition } from "react";
import { failure, lost } from "@/core/errors";
import type { Brief } from ".";
import { editAngle } from "./actions";

const field = "w-full rounded-lg border border-line bg-paper px-3 py-2 outline-none focus:border-ink";

/** One of the agent's three angles. The marketer can rewrite its ad's words and setting before anything is made. */
export function AngleCard({ campaignId, i, angle: a }: { campaignId: string; i: number; angle: Brief["angles"][number] }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const submit = (form: FormData) => {
    const s = (k: string) => String(form.get(k) ?? "");
    start(async () => {
      const error = failure(await editAngle(campaignId, i, { headline: s("headline"), description: s("description"), cta: s("cta"), scene: s("scene") }).catch(lost));
      setError(error && `Couldn't save: ${error}`);
      if (!error) setEditing(false);
    });
  };

  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
      <div className="flex items-center justify-between">
        <span className="text-sm text-subtle">{String(i + 1).padStart(2, "0")}</span>
        {!editing && (
          <button onClick={() => setEditing(true)} className="flex items-center gap-1 text-sm text-subtle hover:text-ink">
            Edit <Pencil className="size-3.5" aria-hidden />
          </button>
        )}
      </div>
      <div>
        <h3 className="text-lg font-semibold">{a.name}</h3>
        <p className="text-subtle">{a.tagline}</p>
      </div>
      {editing ? (
        <form action={submit} className="space-y-3 text-sm">
          <label className="block space-y-1">
            Headline
            <textarea name="headline" rows={2} defaultValue={a.headline} required minLength={2} maxLength={60} className={field} />
          </label>
          <label className="block space-y-1">
            Description
            <input name="description" defaultValue={a.description} maxLength={90} className={field} />
          </label>
          <label className="block space-y-1">
            Button
            <input name="cta" defaultValue={a.cta} required minLength={2} maxLength={24} className={field} />
          </label>
          <label className="block space-y-1">
            Setting <span className="text-subtle">(for an AI scene)</span>
            <textarea name="scene" rows={4} defaultValue={a.scene} required minLength={3} maxLength={600} className={field} />
          </label>
          {error && <p className="text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button disabled={pending} className="rounded-full bg-ink px-4 py-2 text-paper hover:bg-black disabled:opacity-60">
              {pending ? "Saving…" : "Save"}
            </button>
            <button type="button" onClick={() => setEditing(false)} className="rounded-full border border-line px-4 py-2 hover:border-ink">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="whitespace-pre-line text-xl font-semibold leading-tight">“{a.headline}”</p>
          <p className="text-sm">
            {a.description} <span className="ml-1 whitespace-nowrap rounded-full border border-line px-2 py-0.5 text-xs">{a.cta}</span>
          </p>
          <p className="mt-auto text-sm text-subtle">{a.hypothesis}</p>
        </>
      )}
    </li>
  );
}
