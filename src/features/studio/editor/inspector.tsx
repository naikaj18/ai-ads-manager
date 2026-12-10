"use client";
import { AlignCenter, AlignLeft, AlignRight } from "lucide-react";
import type { ReactNode } from "react";
import { OptionPicker } from "@/components/option-picker";
import { readableOn } from "@/core/color";
import { backdropSvg, buttonOn } from "@/features/composer/backdrop";
import { BACKDROPS, blurOf, CARDS, FONTS, LOOKS, MAX_BLUR, TONES, type Box, type Hidden, type Layers, type TextLayer, type TextStyle } from "@/features/composer/layers";
import { limits, targetOf, type Change, type Geometry, type LayerId } from "./geometry";
import { LAYERS } from "./layers-panel";
import type { Preview } from "./stage";

const input = "w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-ink disabled:opacity-60";
const WEIGHTS = { 400: "Regular", 500: "Medium", 600: "Semibold", 700: "Bold", 800: "Extra bold", 900: "Black" } as const;
const LEADING = [0.9, 1, 1.1, 1.24, 1.4, 1.6];
const TRACKING = [-0.04, -0.02, 0, 0.02, 0.05, 0.1];
const ALIGN = [
  ["start", AlignLeft, "Left"],
  ["center", AlignCenter, "Center"],
  ["end", AlignRight, "Right"],
] as const;

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="text-sm font-medium">{label}</div>
      {children}
      {hint && <p className="text-xs text-subtle">{hint}</p>}
    </div>
  );
}

function Color({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2 rounded-lg border border-line bg-paper p-1.5">
        <input type="color" aria-label={label} value={value.slice(0, 7)} onChange={(e) => onChange(e.target.value)} className="size-8 cursor-pointer rounded border border-line bg-transparent" />
        <input
          aria-label={`${label} hex`}
          defaultValue={value.toUpperCase()}
          key={value}
          onBlur={(e) => /^#[0-9a-f]{6}$/i.test(e.target.value) && onChange(e.target.value.toLowerCase())}
          className="w-24 bg-transparent font-mono text-sm uppercase outline-none"
        />
      </div>
    </Field>
  );
}

function Slider({ label, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void }) {
  const shown = unit === "%" ? Math.round(value * 100) : Math.round(value);
  return (
    <Field label={label}>
      <div className="flex items-center gap-3">
        <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-signal" />
        <span className="w-16 shrink-0 rounded-lg border border-line bg-paper px-2 py-1 text-right text-sm tabular-nums">
          {shown} {unit}
        </span>
      </div>
    </Field>
  );
}

interface Props {
  l: Layers;
  /** The inks the PNG will draw the copy and logo in. */
  drawn: Preview["drawn"];
  id: LayerId;
  change: Change;
  g: Geometry;
  sel: Box | null;
  locked: boolean;
  logoFile: boolean;
}

/** The selected layer's properties. Every change shows on the canvas at once and is drawn for real on Save. */
export function Inspector({ l, drawn, id, change, g, sel, locked, logoFile }: Props) {
  const { f } = g;
  const { label, icon: Icon } = LAYERS[id];
  const target = targetOf(id);
  const hide = (part: Hidden, on: boolean) => change((cur) => ({ ...cur, hide: on ? [...new Set([...(cur.hide ?? []), part])] : cur.hide?.filter((p) => p !== part) }), `hide:${part}`);
  const copy = (k: "headline" | "description" | "cta" | "offer", v: string | undefined) => change((cur) => ({ ...cur, copy: { ...cur.copy, [k]: v } }), `copy:${k}`);
  const style = (s: Partial<Layers["style"]>) => change((cur) => ({ ...cur, style: { ...cur.style, ...s } }), `style:${Object.keys(s)}`);
  const background = (b: Partial<Layers["background"]>) => change((cur) => ({ ...cur, background: { ...cur.background, ...b } }), `bg:${Object.keys(b)}`);
  const size = (min: number, max: number, unit: "px" | "%") => <Slider label={unit === "px" ? "Text size" : "Size"} value={g.sizeOf(id)} min={min} max={max} step={unit === "px" ? 1 : 0.01} unit={unit} onChange={(v) => g.setSize(id, v)} />;
  const position = target && sel && (
    <Field label="Position" hint={locked ? "Locked: unlock it in Layers to move it." : id === "price" ? "Moves with the button." : undefined}>
      <div className="grid grid-cols-2 gap-2">
        {(["X", "Y"] as const).map((axis) => (
          <label key={axis} className="flex items-center gap-2 rounded-lg border border-line bg-paper px-3 py-1.5 text-sm">
            <span className="text-subtle">{axis}</span>
            <input
              type="number"
              disabled={locked}
              value={Math.round(axis === "X" ? sel.left : sel.top)}
              onChange={(e) => g.moveTo(target, sel, axis === "X" ? Number(e.target.value) : sel.left, axis === "Y" ? Number(e.target.value) : sel.top)}
              className="w-full bg-transparent tabular-nums outline-none"
            />
            <span className="text-subtle">px</span>
          </label>
        ))}
      </div>
    </Field>
  );

  const text = (k: TextLayer) => {
    const t: TextStyle = l.type?.[k] ?? {};
    const set = (s: TextStyle) => change((cur) => ({ ...cur, type: { ...cur.type, [k]: { ...cur.type?.[k], ...s } } }), `type:${k}:${Object.keys(s)}`);
    const family = k === "headline" ? l.style.heading : l.style.body;
    const [min, max] = limits(k);
    return (
      <>
        <Field label="Text">
          <textarea rows={2} maxLength={k === "headline" ? 60 : 90} value={l.copy[k]} onChange={(e) => copy(k, e.target.value)} className={`${input} resize-none`} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Font" hint={k === "headline" ? "Also the button and price." : undefined}>
            <select value={family} onChange={(e) => style(k === "headline" ? { heading: e.target.value } : { body: e.target.value })} className={input}>
              {[...new Set([family, l.style.heading, l.style.body, ...FONTS])].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </Field>
          <Field label="Weight">
            <select value={t.weight ?? (k === "headline" ? 800 : 600)} onChange={(e) => set({ weight: Number(e.target.value) as TextStyle["weight"] })} className={input}>
              {Object.entries(WEIGHTS).map(([w, name]) => (
                <option key={w} value={w}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {size(min, max, "px")}
        <div className="grid grid-cols-2 items-end gap-3">
          <Color label="Text color" value={t.ink ?? l.style.ink ?? drawn.ink} onChange={(ink) => set({ ink })} />
          <Field label="Alignment">
            <div role="radiogroup" aria-label="Alignment" className="flex rounded-lg border border-line bg-paper p-1">
              {ALIGN.map(([a, A, name]) => (
                <button
                  key={a}
                  type="button"
                  role="radio"
                  aria-label={name}
                  aria-checked={(t.align ?? (f.align === "center" ? "center" : "start")) === a}
                  onClick={() => set({ align: a })}
                  className="grid h-8 flex-1 place-items-center rounded-md aria-checked:bg-signal/20 aria-checked:text-ink"
                >
                  <A className="size-4" />
                </button>
              ))}
            </div>
          </Field>
        </div>
        {position}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Line height">
            <select value={t.leading ?? ""} onChange={(e) => set({ leading: e.target.value ? Number(e.target.value) : undefined })} className={input}>
              <option value="">Auto</option>
              {LEADING.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Letter spacing">
            <select value={t.tracking ?? ""} onChange={(e) => set({ tracking: e.target.value ? Number(e.target.value) : undefined })} className={input}>
              <option value="">Auto</option>
              {TRACKING.map((v) => (
                <option key={v} value={v}>
                  {Math.round(v * 100)}%
                </option>
              ))}
            </select>
          </Field>
        </div>
      </>
    );
  };

  const drawsBackdrop = l.composition === "studio" || (!l.composition && l.background.look === "plain");
  const body: Record<LayerId, () => ReactNode> = {
    headline: () => text("headline"),
    description: () => text("description"),
    logo: () => (
      <>
        {size(0.4, 2.5, "%")}
        {position}
        {!logoFile || drawn.mono ? (
          <Color label="Color" value={l.style.logoInk ?? drawn.logoInk} onChange={(logoInk) => style({ logoInk })} />
        ) : (
          <p className="text-sm text-subtle">This logo keeps its own colors.</p>
        )}
      </>
    ),
    offer: () => (
      <>
        <Field label="Text" hint="Shown above the headline, in the button's colors.">
          <input maxLength={32} value={l.copy.offer ?? ""} onChange={(e) => copy("offer", e.target.value)} className={input} />
        </Field>
        <button type="button" onClick={() => copy("offer", undefined)} className="text-sm text-red-700 hover:underline">
          Remove the offer
        </button>
      </>
    ),
    price: () => (
      <>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Price">
            <input maxLength={16} value={l.price?.now ?? ""} onChange={(e) => change((cur) => ({ ...cur, price: { now: e.target.value, was: cur.price?.was ?? null } }), "price")} className={input} />
          </Field>
          <Field label="Was">
            <input maxLength={16} value={l.price?.was ?? ""} placeholder="Optional" onChange={(e) => change((cur) => ({ ...cur, price: { now: cur.price?.now ?? "", was: e.target.value || null } }), "price")} className={input} />
          </Field>
        </div>
        {position}
        <button type="button" onClick={() => change((cur) => ({ ...cur, price: null }), "price:off")} className="text-sm text-red-700 hover:underline">
          Remove the price
        </button>
      </>
    ),
    cta: () => (
      <>
        <Field label="Text">
          <input maxLength={24} value={l.copy.cta} onChange={(e) => copy("cta", e.target.value)} className={input} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Color label="Button color" value={buttonOn(l).cta} onChange={(cta) => style({ ...buttonOn(l), ownButton: true, cta, ctaText: readableOn(cta) })} />
          <Color label="Text color" value={buttonOn(l).ctaText} onChange={(ctaText) => style({ ...buttonOn(l), ownButton: true, ctaText })} />
        </div>
        {size(0.4, 2.5, "%")}
        {position}
      </>
    ),
    product: () => (
      <>
        {size(0.4, 1.6, "%")}
        {position}
        {!l.composition && (
          <Field label="Shown as">
            <OptionPicker key={l.background.card ?? "cutout"} label="Shown as" options={CARDS} defaultValue={l.background.card ?? "cutout"} onChange={(card) => background({ card })} />
          </Field>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={!l.hide?.includes("shadow")} onChange={(e) => hide("shadow", !e.target.checked)} className="accent-signal" /> Drop shadows
        </label>
        {l.background.grounded && <p className="text-xs text-subtle">The scene was painted around the product: moving or resizing it paints a new scene on Save.</p>}
      </>
    ),
    background: () => (
      <>
        {!l.composition && (
          <Field label="Look">
            <OptionPicker key={l.background.look ?? "scene"} label="Look" options={LOOKS} defaultValue={l.background.look === "plain" ? "plain" : "scene"} onChange={(look) => background({ look })} />
          </Field>
        )}
        {drawsBackdrop && (
          <>
            <Field label="Backdrop" hint="Drawn in code, no AI.">
              <OptionPicker
                key={l.background.backdrop ?? "default"}
                label="Backdrop"
                options={BACKDROPS}
                defaultValue={l.background.backdrop ?? (l.composition ? "paper" : "studio")}
                onChange={(backdrop) => background({ backdrop, canvas: undefined })}
                preview={(b) => `data:image/svg+xml,${encodeURIComponent(backdropSvg({ ...l, background: { ...l.background, backdrop: b, canvas: undefined } }))}`}
              />
            </Field>
            <Field label="Backdrop colors" hint="Photo and blended colors show once saved.">
              <OptionPicker key={l.background.tones ?? "brand"} label="Backdrop colors" options={TONES} defaultValue={l.background.tones ?? "brand"} onChange={(tones) => background({ tones: tones === "brand" ? undefined : tones })} />
            </Field>
          </>
        )}
        <Color label="Solid color" value={l.background.canvas ?? l.background.color ?? "#ffffff"} onChange={(canvas) => background({ canvas })} />
        {l.background.canvas && (
          <button type="button" onClick={() => background({ canvas: undefined })} className="text-sm text-subtle hover:text-ink">
            Back to the ad&apos;s own background
          </button>
        )}
        {(l.background.look ?? "scene") === "scene" && !l.composition && (
          <Slider label="Blur" value={blurOf(l)} min={0} max={MAX_BLUR} step={1} unit="px" onChange={(blur) => background({ blur })} />
        )}
        {l.background.look !== "photo" && <Slider label="Film grain" value={l.background.grain ?? 0} min={0} max={1} step={0.05} unit="%" onChange={(grain) => background({ grain: grain || undefined })} />}
        <p className="text-xs text-subtle">For a new AI scene, describe it in Edit with AI below.</p>
      </>
    ),
  };

  return (
    <section aria-label={`${label} properties`} className="flex min-h-0 flex-col">
      <h2 className="flex items-center gap-2 border-b border-line px-5 py-4 text-base font-semibold">
        <Icon className="size-4" aria-hidden /> {label}
      </h2>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">{body[id]()}</div>
    </section>
  );
}
