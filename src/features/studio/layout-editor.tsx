"use client";
import { useEffect, useId, useState, useTransition, type PointerEvent } from "react";
import { readableOn } from "@/core/color";
import { failure, lost, type Failed } from "@/core/errors";
import { same } from "@/core/same";
import { GRADES, gradeAt, PRODUCT_GRADE, saturate, type Grade } from "@/features/composer/grade";
import { blurOf, FOCUS_SHARP, focusOf, frameOf, MAX_BLUR, productBox, type Box, type Layers, type Part, type Spot } from "@/features/composer/layers";
import { fontNames, Overlay } from "@/features/composer/overlay";
import { layoutOf, refineAd } from "./actions";

type Target = Part | "product";
const NAMES: Record<Target, string> = { copy: "Headline", cta: "Price & button", logo: "Logo", product: "Product" };
const COLORS = { ink: "Text", logoInk: "Logo", cta: "Button", ctaText: "Button text" } as const;
/** The most room the canvas takes on screen. */
const VIEW = { w: 400, h: 620 };
const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
const fontStack = (family: string) => [...fontNames(family), "Inter"].map((n) => `"${n}"`).join(", ") + ", sans-serif";
/** The renderer's grade as SVG filters: the scene at full strength, the product at PRODUCT_GRADE. */
function GradeFilters({ grade }: { grade: Grade }) {
  return (
    <svg aria-hidden className="absolute size-0">
      {([["scene", 1], ["product", PRODUCT_GRADE]] as const).map(([part, k]) => {
        const g = gradeAt(grade, k);
        return (
          <filter key={part} id={`grade-${part}`} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={`${saturate(g.saturation).map((row) => `${row.join(" ")} 0 0`).join(" ")} 0 0 0 1 0`} />
            <feComponentTransfer>
              <feFuncR type="table" tableValues={g.r.join(" ")} />
              <feFuncG type="table" tableValues={g.g.join(" ")} />
              <feFuncB type="table" tableValues={g.b.join(" ")} />
            </feComponentTransfer>
          </filter>
        );
      })}
    </svg>
  );
}

const fontLink = (family: string, weight: number) => `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${weight}&display=swap`;

interface Props {
  adId: string;
  variantId: string;
  onClose: () => void;
}

/**
 * Drag the logo, copy, button and product, resize them and change colors. The preview is the overlay the PNG is drawn
 * with, in the brand's fonts; saving draws the real PNG as a new version.
 */
export function LayoutEditor({ adId, variantId, onClose }: Props) {
  const [data, setData] = useState<Exclude<Awaited<ReturnType<typeof layoutOf>>, Failed> | null>(null);
  const [l, setL] = useState<Layers | null>(null);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const [selected, setSelected] = useState<Target>("copy");
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const frameId = useId();
  const [drag, setDrag] = useState<{ target: Target; x: number; y: number; from: Box } | null>(null);

  useEffect(() => {
    layoutOf(variantId)
      .catch(lost)
      .then((d) => {
        if ("error" in d) return setError(`This version can't be edited: ${d.error}`);
        setData(d);
        setL(d.layers);
      });
  }, [variantId]);
  if (!data || !l) return <p className="py-24 text-center text-subtle">{error ?? "Loading the layers…"}</p>;

  const f = frameOf(l);
  const k = Math.min(VIEW.w / f.w, VIEW.h / f.h);
  const photo = l.background.look === "photo";
  const kind = photo ? "card" : l.product?.kind;
  const productSrc = photo ? data.background : data.product;
  const auto = l.product && kind && natural ? productBox({ ...l.product, kind }, natural, l.copy, f) : null;
  const box = l.place?.product ?? l.product?.box ?? auto;
  const blur = blurOf(l);
  const focus = box && focusOf(l, box);
  const plain = l.background.look === "plain" || (photo && l.product?.kind === "cutout");
  const grade = l.background.look === "scene" ? l.background.grade : undefined;
  const repaints = !!l.background.grounded && !!l.place?.product && !same(l.place.product, l.product?.box);

  /** Where a part is now, in frame pixels: the button row is measured by its tag and button, not its full-width row. */
  const rectOf = (target: Target): Box | null => {
    if (target === "product") return box;
    const frame = document.getElementById(frameId);
    const el = frame?.querySelector(`.part-${target}`);
    if (!frame || !el) return null;
    const o = frame.getBoundingClientRect();
    const rs = (target === "cta" ? [...el.children] : [el]).map((c) => c.getBoundingClientRect());
    const left = Math.min(...rs.map((r) => r.left));
    const top = Math.min(...rs.map((r) => r.top));
    return { left: (left - o.left) / k, top: (top - o.top) / k, width: (Math.max(...rs.map((r) => r.right)) - left) / k, height: (Math.max(...rs.map((r) => r.bottom)) - top) / k };
  };
  const put = (target: Target, value: Spot | Box) => setL((cur) => cur && { ...cur, place: { ...cur.place, [target]: value } });
  /** Move a part's top-left to x, y, kept inside the frame. */
  const moveTo = (target: Target, from: Box, x: number, y: number) => {
    const left = Math.round(clamp(x, 0, f.w - from.width));
    const top = Math.round(clamp(y, 0, f.h - from.height));
    put(target, target === "product" ? { ...from, left, top } : { x: left, y: top, scale: l.place?.[target]?.scale ?? 1 });
  };
  const scaleOf = (target: Target) => (target === "product" ? (box && auto ? box.width / auto.width : 1) : (l.place?.[target]?.scale ?? 1));
  const resize = (target: Target, s: number) => {
    const from = rectOf(target);
    if (!from) return;
    // A part grows from its top-left, kept inside the frame.
    const grow = s / scaleOf(target);
    if (target !== "product") return put(target, { x: Math.round(clamp(from.left, 0, f.w - from.width * grow)), y: Math.round(clamp(from.top, 0, f.h - from.height * grow)), scale: s });
    if (!auto) return;
    // The product grows from where it stands: its bottom center stays put.
    const fit = Math.min(s, f.w / auto.width, f.h / auto.height);
    const [width, height] = [Math.round(auto.width * fit), Math.round(auto.height * fit)];
    put("product", { left: Math.round(clamp(from.left + from.width / 2 - width / 2, 0, f.w - width)), top: Math.round(clamp(from.top + from.height - height, 0, f.h - height)), width, height });
  };
  const grab = (target: Target) => ({
    className: `part-${target} pointer-events-auto cursor-move touch-none ${selected === target ? "outline-[6px] outline-offset-[12px] outline-dashed outline-signal" : "hover:outline-[4px] hover:outline-offset-[12px] hover:outline-dashed hover:outline-white/80"}`,
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      const from = rectOf(target);
      setSelected(target);
      if (!from) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ target, x: e.clientX, y: e.clientY, from });
    },
  });

  const productGrab = grab("product");
  const save = () =>
    start(async () => {
      const keys = (Object.keys(COLORS) as (keyof typeof COLORS)[]).filter((c) => l.style[c] !== data.layers.style[c]);
      const error = failure(await refineAd(adId, { place: l.place ?? null, colors: Object.fromEntries(keys.map((c) => [c, l.style[c]])), ...(blur !== blurOf(data.layers) && { blur }) }).catch(lost));
      if (error) return setError(`That didn't save: ${error}`);
      onClose();
    });

  return (
    <div className="flex flex-col items-center gap-4">
      {[...fontNames(l.style.heading).map((n) => fontLink(n, 800)), ...fontNames(l.style.body).map((n) => fontLink(n, 600)), fontLink("Inter", 600), fontLink("Inter", 800)].map(
        (href) => (
          <link key={href} rel="stylesheet" href={href} />
        ),
      )}
      <div
        role="application"
        aria-label={`Ad layout. ${NAMES[selected]} selected: arrow keys move it, Shift moves faster.`}
        tabIndex={0}
        style={{ width: f.w * k, height: f.h * k }}
        className="relative touch-none overflow-hidden rounded-2xl border border-line bg-card shadow-sm outline-none select-none focus-visible:ring-2 focus-visible:ring-signal"
        onPointerMove={(e) => drag && moveTo(drag.target, drag.from, drag.from.left + (e.clientX - drag.x) / k, drag.from.top + (e.clientY - drag.y) / k)}
        onPointerUp={() => setDrag(null)}
        onPointerCancel={() => setDrag(null)}
        onKeyDown={(e) => {
          const step = KEYS[e.key];
          const from = step && rectOf(selected);
          if (!from) return;
          e.preventDefault();
          const n = e.shiftKey ? 40 : 8;
          moveTo(selected, from, from.left + step[0] * n, from.top + step[1] * n);
        }}
      >
        <div id={frameId} className="absolute top-0 left-0 origin-top-left overflow-hidden" style={{ width: f.w, height: f.h, transform: `scale(${k})` }}>
          {photo && l.product?.kind === "cutout" ? (
            <div className="absolute inset-0" style={{ background: `linear-gradient(${l.background.color}8c, ${l.background.color}), #ffffff` }} />
          ) : (
            // The scene, and on top its blurred copy, faded out around the product's focus as in the PNG; then its grade.
            <>
              <div className="absolute inset-0" style={{ filter: grade && "url(#grade-scene)" }}>
                <img src={data.background} alt="" className="absolute inset-0 size-full object-cover" />
                {blur > 0 && (
                  <img
                    src={data.background}
                    alt=""
                    className="absolute inset-0 size-full object-cover"
                    style={{
                      filter: `blur(${blur}px)`,
                      maskImage: focus ? `radial-gradient(${focus.rx}px ${focus.ry}px at ${focus.cx}px ${focus.cy}px, transparent ${FOCUS_SHARP * 100}%, black 100%)` : undefined,
                    }}
                  />
                )}
              </div>
              {grade && <GradeFilters grade={grade} />}
              {grade && (
                <div
                  className="absolute inset-0"
                  style={{ background: `radial-gradient(ellipse farthest-corner at center, transparent 55%, rgb(0 0 0 / ${GRADES[grade].vignette}) 100%)` }}
                />
              )}
            </>
          )}
          {l.product && productSrc && (
            <img
              src={productSrc}
              alt="Product"
              draggable={false}
              onLoad={(e) => setNatural({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
              {...productGrab}
              className={`${productGrab.className} absolute ${kind === "card" ? "rounded-[36px] shadow-2xl" : ""} ${box ? "" : "invisible"}`}
              style={box ? { left: box.left, top: box.top, width: box.width, height: box.height, filter: grade && "url(#grade-product)" } : undefined}
            />
          )}
          {f.safe && (
            <>
              <div className="pointer-events-none absolute inset-x-0 top-0 border-b-4 border-dashed border-white/70 bg-ink/25" style={{ height: f.safe.top }} />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 border-t-4 border-dashed border-white/70 bg-ink/25" style={{ height: f.safe.bottom }} />
            </>
          )}
          <div className="pointer-events-none absolute inset-0">
            <Overlay
              l={l}
              f={f}
              ink={l.style.ink ?? l.drawn!.ink}
              logoInk={l.style.logoInk ?? l.drawn!.logoInk}
              logo={data.logo ? { src: data.logo } : null}
              plate={l.drawn!.plate}
              fonts={{ heading: fontStack(l.style.heading), body: fontStack(l.style.body) }}
              bind={grab}
            />
          </div>
        </div>
      </div>
      {f.safe && <p className="text-xs text-subtle">Shaded bands: covered by the app&apos;s own buttons in Stories.</p>}

      <div className="w-full max-w-md space-y-4 text-sm">
        <div role="radiogroup" aria-label="Part to edit" className="flex flex-wrap gap-2">
          {(Object.keys(NAMES) as Target[])
            .filter((t) => t !== "product" || l.product)
            .map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={selected === t}
                onClick={() => setSelected(t)}
                className={`rounded-full border px-3 py-1.5 ${selected === t ? "border-ink bg-ink text-paper" : "border-line hover:border-ink"}`}
              >
                {NAMES[t]}
              </button>
            ))}
        </div>
        <label className="flex items-center gap-3">
          <span className="w-28 shrink-0">{NAMES[selected]} size</span>
          <input
            type="range"
            min={0.5}
            max={selected === "product" ? 1.6 : 2}
            step={0.05}
            value={scaleOf(selected)}
            onChange={(e) => resize(selected, Number(e.target.value))}
            className="w-full accent-signal"
          />
          <span className="w-12 text-right text-subtle tabular-nums">{Math.round(scaleOf(selected) * 100)}%</span>
        </label>
        {!plain && (
          <label className="flex items-center gap-3">
            <span className="w-28 shrink-0">Background blur</span>
            <input
              type="range"
              min={0}
              max={MAX_BLUR}
              step={1}
              value={blur}
              onChange={(e) => setL({ ...l, background: { ...l.background, blur: Number(e.target.value) } })}
              className="w-full accent-signal"
            />
            <span className="w-12 text-right text-subtle tabular-nums">{blur ? blur : "Sharp"}</span>
          </label>
        )}
        <div className="flex flex-wrap gap-4">
          {(Object.keys(COLORS) as (keyof typeof COLORS)[])
            // A logo file keeps its own colors: only the brand's name, drawn in its place, takes one.
            .filter((c) => c !== "logoInk" || !data.logo)
            .map((c) => (
              <label key={c} className="flex items-center gap-2">
                <input
                  type="color"
                  value={(c === "ink" || c === "logoInk" ? (l.style[c] ?? l.drawn![c]) : l.style[c]).slice(0, 7)}
                  // A new button color brings a readable label with it; the label color can still be changed after.
                  onChange={(e) => setL({ ...l, style: { ...l.style, [c]: e.target.value, ...(c === "cta" && { ctaText: readableOn(e.target.value) }) } })}
                  className="size-8 cursor-pointer rounded border border-line bg-transparent"
                />
                {COLORS[c]}
              </label>
            ))}
        </div>
        {repaints && <p className="text-subtle">The scene was painted around the product: moving or resizing it paints a new scene (about 30 seconds).</p>}
        {error && <p className="text-red-700">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={saving} onClick={save} className="rounded-full bg-ink px-5 py-2 font-medium text-white hover:bg-black disabled:opacity-60">
            {saving ? "Saving…" : "Save as new version"}
          </button>
          <button type="button" disabled={saving} onClick={() => setL({ ...l, place: undefined })} className="rounded-full border border-line px-4 py-2 hover:border-ink disabled:opacity-60">
            Reset layout
          </button>
          <button type="button" disabled={saving} onClick={onClose} className="rounded-full px-4 py-2 text-subtle hover:text-ink">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
