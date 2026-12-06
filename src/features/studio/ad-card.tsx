"use client";
import { useState, useTransition } from "react";
import { editAdCopy, regenerateWithFeedback, retryAd, setApproved } from "./actions";

export interface Version {
  id: string;
  status: string;
  url: string | null;
  downloadUrl: string | null;
  approved: boolean;
  summary: string | null;
  style: string;
  headline: string;
  cta: string;
  issues: string[];
}

/** One ad: its versions (newest first), with the studio actions. The image shown is the exact PNG that downloads. */
export function AdCard({ adId, product, versions }: { adId: string; product: string; versions: Version[] }) {
  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState<"idle" | "edit" | "feedback">("idle");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const v = versions[Math.min(index, versions.length - 1)];
  const busy = v.status === "queued" || v.status === "generating";

  const run = (action: () => Promise<void>) =>
    start(async () => {
      setError(null);
      try {
        await action();
        setMode("idle");
        setIndex(0);
      } catch {
        setError("That didn't work. Try again.");
      }
    });

  const submitCopy = (form: FormData) => {
    const headline = String(form.get("headline")).trim();
    const cta = String(form.get("cta")).trim();
    run(() => editAdCopy(adId, { headline: headline !== v.headline ? headline : undefined, cta: cta !== v.cta ? cta : undefined }));
  };
  const submitFeedback = (form: FormData) => run(() => regenerateWithFeedback(adId, String(form.get("feedback"))));

  return (
    <article className="flex flex-col gap-3">
      <div className="relative aspect-[9/16] overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
        {v.url && !busy ? (
          <img src={v.url} alt={v.headline} className="size-full object-cover" />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-2 p-6 text-center">
            {v.status === "failed" ? (
              <p className="text-sm text-red-800">This version failed.</p>
            ) : (
              <>
                <span className="size-2 animate-ping rounded-full bg-signal" />
                <p className="text-sm text-subtle">Painting the scene around the real product…</p>
              </>
            )}
          </div>
        )}
        {v.approved && <span className="absolute top-3 right-3 rounded-full bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white">Approved</span>}
        {v.style === "studio" && !busy && (
          <span className="absolute top-3 left-3 rounded-full bg-ink/80 px-2.5 py-1 text-xs text-paper">Studio style</span>
        )}
      </div>

      <div className="flex items-center justify-between text-xs text-subtle">
        <span className="truncate">{product}</span>
        {versions.length > 1 && (
          <span className="flex items-center gap-1">
            <button onClick={() => setIndex(Math.min(index + 1, versions.length - 1))} disabled={index === versions.length - 1} className="px-1 disabled:opacity-30">
              ‹
            </button>
            v{versions.length - index} of {versions.length}
            <button onClick={() => setIndex(Math.max(index - 1, 0))} disabled={index === 0} className="px-1 disabled:opacity-30">
              ›
            </button>
          </span>
        )}
      </div>
      {v.summary && <p className="-mt-2 text-xs text-subtle">{v.summary}</p>}
      {v.issues.length > 0 && <p className="-mt-2 text-xs text-amber-800">Reviewer note: {v.issues.join("; ")}</p>}

      {v.status === "ready" && mode === "idle" && (
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => run(() => setApproved(v.id, !v.approved))}
            disabled={pending}
            className="rounded-full bg-ink px-3.5 py-1.5 text-xs font-medium text-paper hover:bg-ink/85"
          >
            {v.approved ? "Unapprove" : "Approve"}
          </button>
          {v.downloadUrl && (
            <a href={v.downloadUrl} className="rounded-full border border-line px-3.5 py-1.5 text-xs hover:border-ink">
              Download PNG
            </a>
          )}
          <button onClick={() => setMode("edit")} className="rounded-full border border-line px-3.5 py-1.5 text-xs hover:border-ink">
            Edit text
          </button>
          <button onClick={() => setMode("feedback")} className="rounded-full border border-line px-3.5 py-1.5 text-xs hover:border-ink">
            Regenerate with feedback
          </button>
        </div>
      )}
      {v.status === "failed" && index === 0 && mode === "idle" && (
        <div className="flex gap-2">
          <button onClick={() => run(() => retryAd(adId))} disabled={pending} className="rounded-full bg-ink px-3.5 py-1.5 text-xs font-medium text-paper">
            Try again
          </button>
          <button onClick={() => setMode("feedback")} className="rounded-full border border-line px-3.5 py-1.5 text-xs hover:border-ink">
            Regenerate with feedback
          </button>
        </div>
      )}

      {mode === "edit" && (
        <form action={submitCopy} className="space-y-2">
          <input name="headline" defaultValue={v.headline} maxLength={48} minLength={3} className="w-full rounded-lg border border-line bg-card px-3 py-2 text-sm" />
          <input name="cta" defaultValue={v.cta} maxLength={22} minLength={2} className="w-full rounded-lg border border-line bg-card px-3 py-2 text-sm" />
          <FormButtons pending={pending} label="Save text" onCancel={() => setMode("idle")} />
        </form>
      )}
      {mode === "feedback" && (
        <form action={submitFeedback} className="space-y-2">
          <textarea
            name="feedback"
            required
            minLength={3}
            maxLength={500}
            rows={2}
            placeholder="e.g. warmer light, outdoor scene, punchier headline"
            className="w-full resize-none rounded-lg border border-line bg-card px-3 py-2 text-sm"
          />
          <FormButtons pending={pending} label="Regenerate" onCancel={() => setMode("idle")} />
        </form>
      )}
      {error && <p className="text-xs text-red-800">{error}</p>}
    </article>
  );
}

function FormButtons({ pending, label, onCancel }: { pending: boolean; label: string; onCancel: () => void }) {
  return (
    <div className="flex gap-2">
      <button disabled={pending} className="rounded-full bg-ink px-3.5 py-1.5 text-xs font-medium text-paper disabled:opacity-50">
        {pending ? "Working…" : label}
      </button>
      <button type="button" onClick={onCancel} className="rounded-full px-3 py-1.5 text-xs text-subtle hover:text-ink">
        Cancel
      </button>
    </div>
  );
}
