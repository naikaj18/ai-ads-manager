"use client";
import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { lost } from "@/core/errors";
import { same } from "@/core/same";
import { backdropSvg } from "@/features/composer/backdrop";
import { toned, type Layers, type Palettes } from "@/features/composer/layers";
import { PRESETS, styleOf, withStyle, type AdStyle } from "@/features/composer/style";
import { brandPresets, savePreset, type SavedPreset } from "../actions";
import type { Change } from "./geometry";
import { fontStack } from "./stage";

interface Props {
  l: Layers;
  palettes: Palettes | null;
  change: Change;
  campaignId: string;
  /** How many other ads the campaign has, and putting this ad's style on them. */
  others: number;
  applyToOthers: () => void;
  busy: boolean;
}

/** A look on a swatch: its backdrop as Studio draws it in this ad's colors, its name set as its headlines are. */
function Swatch({ l, palettes, s, label, hint, on, pick }: { l: Layers; palettes: Palettes | null; s: AdStyle; label: string; hint?: string; on: boolean; pick: () => void }) {
  const look = toned(withStyle({ ...l, composition: "studio" }, s), l, palettes);
  const t = look.type?.headline;
  return (
    <button type="button" onClick={pick} aria-pressed={on} className={`overflow-hidden rounded-xl border text-left transition ${on ? "border-ink ring-2 ring-signal" : "border-line hover:border-ink"}`}>
      <img src={`data:image/svg+xml,${encodeURIComponent(backdropSvg(look))}`} alt="" className="aspect-[4/3] w-full object-cover" />
      <span className="block px-2.5 py-2">
        <span className="block truncate text-[15px]" style={{ fontFamily: fontStack(look.style.heading), fontWeight: t?.weight ?? 800, letterSpacing: `${t?.tracking ?? 0}em` }}>
          {label}
        </span>
        {hint && <span className="block text-xs leading-snug text-subtle">{hint}</span>}
      </span>
    </button>
  );
}

/** Looks drawn in code from the brand's fonts and colors, the styles saved for the brand, and this ad's style on the others. */
export function StylePanel({ l, palettes, change, campaignId, others, applyToOthers, busy }: Props) {
  const [saved, setSaved] = useState<SavedPreset[] | string | null>(null);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const pick = (s: AdStyle, key: string) => change((cur) => withStyle(cur, s), `style:${key}`);
  const keep = async (n: string, s: AdStyle | null) => {
    setSaving(true);
    const r = await savePreset(campaignId, n, s).catch(lost);
    setSaved(Array.isArray(r) ? r : `That didn't save: ${r.error}`);
    setSaving(false);
    if (s && Array.isArray(r)) setName("");
  };

  useEffect(() => {
    brandPresets(campaignId)
      .catch(lost)
      .then((r) => setSaved(Array.isArray(r) ? r : `Saved styles couldn't load: ${r.error}`));
  }, [campaignId]);

  return (
    <section aria-label="Style" className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Looks</h3>
        {l.composition && l.composition !== "studio" && <p className="text-xs text-subtle">This ad keeps its photo layout: a look sets its type and grain, and Dark luxury, Bold brand or Spotlight its color too.</p>}
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(PRESETS).map(([key, p]) => (
            <Swatch key={key} l={l} palettes={palettes} s={p.style} label={p.label} hint={p.hint} on={same(withStyle(l, p.style), l)} pick={() => pick(p.style, key)} />
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Saved for this brand</h3>
        {saved === null ? (
          <p className="text-xs text-subtle">Loading…</p>
        ) : typeof saved === "string" ? (
          <p className="text-xs text-red-700">{saved}</p>
        ) : saved.length === 0 ? (
          <p className="text-xs text-subtle">Save this ad&apos;s style to reuse it on any campaign for the brand.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {saved.map((p) => (
              <div key={p.name} className="relative">
                <Swatch l={l} palettes={palettes} s={p.style} label={p.name} on={same(withStyle(l, p.style), l)} pick={() => pick(p.style, `saved:${p.name}`)} />
                <button type="button" disabled={saving} onClick={() => keep(p.name, null)} aria-label={`Delete ${p.name}`} className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-md bg-card/90 text-subtle hover:text-ink">
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) keep(name.trim(), styleOf(l));
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="Style name" placeholder="Name this style" className="min-w-0 flex-1 rounded-lg border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-ink" />
          <button disabled={saving || !name.trim() || typeof saved === "string"} className="rounded-full border border-line px-3 text-sm hover:border-ink disabled:opacity-40">
            Save
          </button>
        </form>
      </div>

      {others > 0 && (
        <div className="space-y-2 border-t border-line pt-4">
          <button type="button" disabled={busy} onClick={applyToOthers} className="w-full rounded-full bg-ink py-2.5 text-sm font-medium text-paper hover:bg-black disabled:opacity-40">
            Use this style on the other {others} ads
          </button>
          <p className="text-xs text-subtle">Saves this ad, then gives each other ad a new version in its style: backdrop, fonts, colors, grain and type. Layouts and words stay, and earlier versions stay in Version.</p>
        </div>
      )}
    </section>
  );
}
