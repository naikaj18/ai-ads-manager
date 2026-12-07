"use client";
import { Pencil } from "lucide-react";
import { useState, useTransition } from "react";
import { failure, lost } from "@/core/errors";
import type { Field, Kit } from "@/core/kit";
import { saveKit, type KitInput } from "./actions";

const SOURCE = { scraped: "From your site", inferred: "AI inferred", user: "Edited by you" } as const;

function Tag({ f }: { f?: Field<unknown> }) {
  if (!f?.value) return <span className="rounded-full bg-pink px-2 py-0.5 text-xs">Not found</span>;
  return <span className={`text-xs ${f.source === "inferred" ? "rounded-full bg-lime px-2 py-0.5" : "text-subtle"}`}>{SOURCE[f.source]}</span>;
}

const ROWS = [
  ["voice", "Voice"],
  ["audience", "Audience"],
  ["valueProp", "Value"],
  ["tagline", "Tagline"],
  ["proof", "Proof points"],
  ["offers", "Offers on your site"],
] as const;

/** What research found, marked as found on the site or inferred by AI. Anything edited here becomes the marketer's and is never overwritten. */
export function BrandCard({ brandId, kit }: { brandId: string; kit: Partial<Kit> }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const c = kit.colors?.value;
  const swatches = c ? [c.primary, c.secondary, c.accent, c.background, c.text].filter((x): x is string => !!x) : [];

  const submit = (form: FormData) => {
    const s = (k: string) => String(form.get(k) ?? "").trim();
    const input: KitInput = {
      name: s("name"),
      logo: s("logo"),
      valueProp: s("valueProp"),
      voice: s("voice"),
      audience: s("audience"),
      tagline: s("tagline"),
      proof: s("proof"),
      offers: s("offers"),
      colors: { primary: s("primary"), background: s("background"), text: s("text"), secondary: c?.secondary ?? null, accent: c?.accent ?? null },
    };
    start(async () => {
      const error = failure(await saveKit(brandId, input).catch(lost));
      setError(error && `Couldn't save: ${error}`);
      if (!error) setEditing(false);
    });
  };

  const field = "w-full rounded-lg border border-line bg-paper px-3 py-2 outline-none focus:border-ink";
  return (
    <section className="rounded-2xl border border-line bg-card p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-medium uppercase tracking-[0.2em] text-subtle">Your brand</h2>
        {!editing && (
          <button onClick={() => setEditing(true)} className="flex items-center gap-1 text-sm text-subtle hover:text-ink">
            Edit <Pencil className="size-3.5" aria-hidden />
          </button>
        )}
      </div>
      {editing ? (
        <form action={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            Name
            <input name="name" defaultValue={kit.name?.value ?? ""} required className={field} />
          </label>
          <label className="space-y-1 text-sm">
            Logo URL
            <input name="logo" type="url" defaultValue={kit.logo?.value ?? ""} placeholder="https://…/logo.png" className={field} />
          </label>
          <div className="flex gap-4 text-sm sm:col-span-2">
            {(["primary", "background", "text"] as const).map((k) => (
              <label key={k} className="flex items-center gap-2 capitalize">
                <input type="color" name={k} defaultValue={c?.[k] ?? (k === "text" ? "#111111" : "#ffffff")} className="size-8 rounded" />
                {k === "primary" ? "Button" : k}
              </label>
            ))}
          </div>
          {ROWS.map(([k, label]) => (
            <label key={k} className="space-y-1 text-sm sm:col-span-2">
              {label}
              <textarea name={k} defaultValue={kit[k]?.value ?? ""} rows={2} className={field} />
            </label>
          ))}
          {error && <p className="text-sm text-red-700 sm:col-span-2">{error}</p>}
          <div className="flex gap-2 sm:col-span-2">
            <button disabled={pending} className="rounded-full bg-ink px-5 py-2 text-paper hover:bg-black disabled:opacity-60">
              {pending ? "Saving…" : "Save brand"}
            </button>
            <button type="button" onClick={() => setEditing(false)} className="rounded-full border border-line px-5 py-2 hover:border-ink">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-5">
            {kit.logo?.value ? (
              <img src={kit.logo.value} alt="" className="h-10 max-w-44 object-contain" />
            ) : (
              <span className="rounded-full bg-pink px-3 py-1.5 text-sm">No logo found: add one</span>
            )}
            <span className="text-xl font-semibold">{kit.name?.value}</span>
            <span className="flex gap-1.5">
              {[...new Set(swatches)].map((s) => (
                <span key={s} title={s} className="size-5 rounded-full border border-line" style={{ background: s }} />
              ))}
            </span>
            <Tag f={kit.colors} />
          </div>
          <dl className="mt-5 divide-y divide-line">
            {ROWS.map(([k, label]) => (
              <div key={k} className="grid gap-1 py-3 sm:grid-cols-[120px_1fr_auto] sm:gap-4">
                <dt className="text-sm text-subtle">{label}</dt>
                <dd className="whitespace-pre-line">{kit[k]?.value || "—"}</dd>
                <dd>
                  <Tag f={kit[k]} />
                </dd>
              </div>
            ))}
            <div className="grid gap-1 py-3 sm:grid-cols-[120px_1fr_auto] sm:gap-4">
              <dt className="text-sm text-subtle">Fonts</dt>
              <dd>
                {kit.fonts?.value ? `${kit.fonts.value.heading} / ${kit.fonts.value.body}` : "Inter (no brand font found)"}
                {kit.fonts?.evidence && <span className="block text-sm text-subtle">{kit.fonts.evidence}</span>}
              </dd>
              <dd>
                <Tag f={kit.fonts} />
              </dd>
            </div>
          </dl>
        </>
      )}
    </section>
  );
}
