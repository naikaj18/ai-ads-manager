"use client";
import { Pencil, Sparkles } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";
import { failure, lost } from "@/core/errors";
import type { Brief, Line, Other } from ".";
import { chooseAngle, editAngle, rewriteWords } from "./actions";
import { useLocked } from "./lock";

const field = "w-full rounded-lg border border-line bg-paper px-3 py-2 outline-none focus:border-ink";

/** The campaign's message. The marketer can rewrite its words, or advertise another reason to buy, before anything is made. */
export function AngleCard({ campaignId, angle: a, others }: { campaignId: string; angle: Brief["angles"][number]; others: Other[] }) {
  const [editing, setEditing] = useState(false);
  const [words, setWords] = useState({ headline: a.headline, description: a.description, cta: a.cta });
  const [rewriting, setRewriting] = useState<Line | null>(null);
  const [choosing, setChoosing] = useOptimistic<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const off = useLocked(pending || !!rewriting) || pending || !!rewriting;

  const open = () => {
    setWords({ headline: a.headline, description: a.description, cta: a.cta });
    setError(null);
    setEditing(true);
  };

  const submit = () =>
    start(async () => {
      const error = failure(await editAngle(campaignId, 0, words).catch(lost));
      setError(error && `Couldn't save: ${error}`);
      if (!error) setEditing(false);
    });

  const choose = (reason: string) =>
    start(async () => {
      setChoosing(reason);
      const error = failure(await chooseAngle(campaignId, reason).catch(lost));
      setError(error && `Couldn't write that message: ${error}`);
    });

  const rewrite = async (line: Line) => {
    setRewriting(line);
    const r = await rewriteWords(campaignId, line, words).catch(lost);
    const error = failure(r);
    setError(error && `Couldn't rewrite: ${error}`);
    if (typeof r === "string") setWords((w) => ({ ...w, [line]: r }));
    setRewriting(null);
  };

  const label = (line: Line, text: string) => (
    <div className="flex items-center justify-between">
      <label htmlFor={line}>{text}</label>
      <button
        type="button"
        onClick={() => rewrite(line)}
        disabled={off}
        aria-label={`Write a new ${line} with AI`}
        className="flex items-center gap-1 text-xs text-subtle hover:text-ink disabled:opacity-60"
      >
        <Sparkles className={`size-3.5 ${rewriting === line ? "animate-pulse" : ""}`} aria-hidden />
        {rewriting === line ? "Writing…" : "Rewrite"}
      </button>
    </div>
  );

  return (
    <div className="flex max-w-2xl flex-col gap-3 rounded-2xl border border-line bg-card p-5">
      <div className="flex items-center justify-end">
        {!editing && (
          <button onClick={open} disabled={off} className="flex items-center gap-1 text-sm text-subtle hover:text-ink">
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
          <div className="space-y-1">
            {label("headline", "Headline")}
            <textarea id="headline" rows={2} value={words.headline} onChange={(e) => setWords({ ...words, headline: e.target.value })} required minLength={2} maxLength={60} className={field} />
          </div>
          <div className="space-y-1">
            {label("description", "Description")}
            <input id="description" value={words.description} onChange={(e) => setWords({ ...words, description: e.target.value })} maxLength={90} className={field} />
          </div>
          <label className="block space-y-1">
            Button
            <input value={words.cta} onChange={(e) => setWords({ ...words, cta: e.target.value })} required minLength={2} maxLength={24} className={field} />
          </label>
          {error && <p className="text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button disabled={off} className="rounded-full bg-ink px-4 py-2 text-paper hover:bg-black disabled:opacity-60">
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
          <div className="space-y-2 border-t border-line pt-3 text-sm">
            <p className="text-subtle">Advertise something else</p>
            <div className="flex flex-wrap gap-2">
              {others.map((o) => (
                <button key={o.name} onClick={() => choose(o.name)} disabled={off} className="rounded-full border border-line px-3 py-1 hover:border-ink disabled:opacity-60">
                  {o.name} <span className="text-subtle">· {o.tagline}</span>
                </button>
              ))}
            </div>
            <form action={(f) => choose(String(f.get("reason") ?? ""))} className="flex gap-2">
              <input name="reason" required minLength={2} maxLength={80} placeholder="Or your own, e.g. warm without the bulk" aria-label="Your own reason to buy" className={field} />
              <button disabled={off} className="shrink-0 rounded-full border border-line px-4 py-2 hover:border-ink disabled:opacity-60">
                Write it
              </button>
            </form>
            {choosing && <p className="text-subtle">Writing a message about “{choosing}”…</p>}
            {error && <p className="text-red-700">{error}</p>}
          </div>
        </>
      )}
    </div>
  );
}
