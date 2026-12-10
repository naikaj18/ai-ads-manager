"use client";
import { Maximize, Minus, Plus } from "lucide-react";
import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { same } from "@/core/same";
import { backdropSvg, buttonOn } from "@/features/composer/backdrop";
import { blurOf, FOCUS_SHARP, focusOf, FRAMES, type Box, type Format, type Layers } from "@/features/composer/layers";
import { fontNames, Overlay } from "@/features/composer/overlay";
import type { Loaded } from "./edit-creative";
import { clamp, limits, targetOf, type Geometry, type LayerId, type Target } from "./geometry";

const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2];
export const fontStack = (family: string) => [...fontNames(family), "Inter"].map((n) => `"${n}"`).join(", ") + ", sans-serif";
const fontLink = (family: string, weight: number) => `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${weight}&display=swap`;
/** The layer a click on a part selects: the block's own layer, unless one that shares it is selected already. */
const layerOf = (t: Target, selected: LayerId): LayerId => (targetOf(selected) === t ? selected : t === "copy" ? "headline" : t);

interface Props {
  l: Layers;
  /** The saved version: a background changed since is previewed as drawn. */
  base: Layers;
  data: Loaded;
  g: Geometry;
  selected: LayerId;
  select: (id: LayerId) => void;
  locked: Set<LayerId>;
  onFormat: (format: Format) => void;
  /** The selected layer's box as drawn, measured after every draw. */
  sel: Box | null;
  setSel: (fn: (prev: Box | null) => Box | null) => void;
  /** Shown over the canvas while a new version is made. */
  busy: string | null;
}

/** The ad as it will be drawn, in the brand's fonts: click a layer to select it, drag it, pull its corner to resize it. */
export function Stage({ l, base, data, g, selected, select, locked, onFormat, sel, setSel, busy }: Props) {
  const { f } = g;
  const view = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 400, height: 640 });
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState<{ t: Target; x: number; y: number; from: Box } | null>(null);
  const [sizing, setSizing] = useState<{ id: LayerId; x: number; start: number; width: number } | null>(null);
  const target = targetOf(selected);
  const k = Math.min((room.width - 48) / f.w, (room.height - 48) / f.h) * zoom;

  useLayoutEffect(() => {
    const el = view.current!;
    const ro = new ResizeObserver(() => setRoom({ width: el.clientWidth, height: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The selected part's outline follows it: measured after every draw, kept when it didn't move.
  useLayoutEffect(() => {
    const next = target && g.rectOf(target);
    setSel((prev) => (same(prev, next) ? prev : next));
  });

  const bgChanged = !same([l.background.backdrop, l.background.canvas, l.background.look], [base.background.backdrop, base.background.canvas, base.background.look]);
  const drawnAd = l.composition === "studio" || (!l.composition && l.background.look === "plain");
  // Drawn in code as the renderer draws it: the brand backdrop behind a store photo's prints, or a backdrop changed here.
  // A solid color is a plain fill, except Studio's paper sweep, which takes it.
  const solid = bgChanged && l.composition !== "studio" && l.background.canvas;
  const svg = (g.photo && (g.prints || l.product?.kind === "cutout")) || (bgChanged && drawnAd && !solid);
  const blur = blurOf(l);
  const focus = g.box && focusOf(l, g.box);
  const productSrc = g.photo ? data.background : data.product;

  const grab = (t: Target) => {
    const id = layerOf(t, selected);
    return {
      className: `part-${t} pointer-events-auto touch-none ${locked.has(id) ? "cursor-pointer" : "cursor-move"} ${target === t ? "outline-[5px] outline-offset-[10px] outline-dashed outline-signal" : "hover:outline-[4px] hover:outline-offset-[10px] hover:outline-dashed hover:outline-white/70"}`,
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        // The description sits inside the copy's block: its own layer, not the block's.
        e.stopPropagation();
        select(id);
        const from = g.rectOf(t);
        if (locked.has(id) || !from) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag({ t, x: e.clientX, y: e.clientY, from });
      },
    };
  };
  const productGrab = grab("product");
  const fonts = [...fontNames(l.style.heading).flatMap((n) => [800, l.type?.headline?.weight ?? 800].map((w) => fontLink(n, w))), ...fontNames(l.style.body).flatMap((n) => [600, l.type?.description?.weight ?? 600].map((w) => fontLink(n, w))), fontLink("Inter", 600), fontLink("Inter", 800)];

  return (
    <div className="flex h-full min-h-0 flex-col">
      {[...new Set(fonts)].map((href) => (
        <link key={href} rel="stylesheet" href={href} />
      ))}
      <div className="flex justify-end px-4 pt-3">
        <select
          aria-label="Ad size"
          value={l.format ?? "interstitial"}
          onChange={(e) => onFormat(e.target.value as Format)}
          className="rounded-full border border-line bg-card px-3 py-1.5 text-sm outline-none hover:border-ink"
        >
          {(Object.keys(FRAMES) as Format[]).map((fm) => (
            <option key={fm} value={fm}>
              {FRAMES[fm].label} ({FRAMES[fm].w} × {FRAMES[fm].h})
            </option>
          ))}
        </select>
      </div>
      <div ref={view} className="relative grid min-h-0 flex-1 place-items-center overflow-auto" onPointerDown={() => select("background")}>
        <div
          role="application"
          aria-label="Ad canvas. Arrow keys move the selected layer, Shift moves it faster."
          tabIndex={0}
          style={{ width: f.w * k, height: f.h * k }}
          className="relative touch-none overflow-hidden rounded-xl shadow-[0_24px_60px_-20px_rgba(0,0,0,0.35)] outline-none select-none focus-visible:ring-2 focus-visible:ring-signal"
          onPointerMove={(e) => {
            if (drag) g.moveTo(drag.t, drag.from, drag.from.left + (e.clientX - drag.x) / k, drag.from.top + (e.clientY - drag.y) / k);
            if (sizing) g.setSize(sizing.id, clamp(sizing.start * Math.max(0.2, (sizing.width + (e.clientX - sizing.x) / k) / sizing.width), ...limits(sizing.id)));
          }}
          onPointerUp={() => (setDrag(null), setSizing(null))}
          onPointerCancel={() => (setDrag(null), setSizing(null))}
          onKeyDown={(e) => {
            const step = KEYS[e.key];
            const from = step && target && !locked.has(selected) && g.rectOf(target);
            if (!from) return;
            e.preventDefault();
            const n = e.shiftKey ? 40 : 8;
            g.moveTo(target!, from, from.left + step[0] * n, from.top + step[1] * n);
          }}
        >
          <div id={g.frameId} className="absolute top-0 left-0 origin-top-left overflow-hidden" style={{ width: f.w, height: f.h, transform: `scale(${k})` }}>
            {svg ? (
              <img src={`data:image/svg+xml,${encodeURIComponent(backdropSvg(l))}`} alt="" className="absolute inset-0 size-full" />
            ) : solid ? (
              <div className="absolute inset-0" style={{ background: solid }} />
            ) : (
              // The scene, and on top its blurred copy, faded out around the product's focus as in the PNG.
              <>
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
              </>
            )}
            {l.product && productSrc && !l.hide?.includes("product") && (
              <img
                src={productSrc}
                alt="Product"
                draggable={false}
                onLoad={(e) => g.setNatural({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
                {...productGrab}
                className={`${productGrab.className} absolute ${g.kind === "card" && !g.prints ? "rounded-[36px] shadow-2xl" : ""} ${g.box ? "" : "invisible"}`}
                style={g.box ? { left: g.box.left, top: g.box.top, width: g.box.width, height: g.box.height } : undefined}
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
                l={{ ...l, style: buttonOn(l) }}
                f={f}
                ink={l.style.ink ?? l.drawn!.ink}
                logoInk={l.style.logoInk ?? l.drawn!.logoInk}
                logo={data.logo ? { src: data.logo, tint: l.drawn!.mono ? (l.style.logoInk ?? l.drawn!.logoInk) : undefined } : null}
                plate={l.drawn!.plate}
                fonts={{ heading: fontStack(l.style.heading), body: fontStack(l.style.body) }}
                bind={grab}
              />
            </div>
            {sel && target && !locked.has(selected) && (
              <div
                aria-hidden
                className="absolute cursor-nwse-resize rounded-[3px] border-white bg-signal shadow"
                style={{ left: sel.left + sel.width + 10 - 9 / k, top: sel.top + sel.height + 10 - 9 / k, width: 18 / k, height: 18 / k, borderWidth: 2 / k }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  e.currentTarget.parentElement!.parentElement!.setPointerCapture(e.pointerId);
                  setSizing({ id: selected, x: e.clientX, start: g.sizeOf(selected), width: sel.width });
                }}
              />
            )}
          </div>
          {busy && <div className="absolute inset-0 grid place-items-center bg-paper/70 text-sm font-medium backdrop-blur-sm">{busy}</div>}
        </div>
      </div>
      <div className="flex items-center justify-center gap-1 p-3 text-sm">
        <button type="button" aria-label="Zoom out" onClick={() => setZoom(ZOOMS[Math.max(0, ZOOMS.indexOf(zoom) - 1)])} className="grid size-8 place-items-center rounded-full border border-line hover:border-ink">
          <Minus className="size-4" />
        </button>
        <span className="w-14 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
        <button type="button" aria-label="Zoom in" onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + 1)])} className="grid size-8 place-items-center rounded-full border border-line hover:border-ink">
          <Plus className="size-4" />
        </button>
        <button type="button" aria-label="Fit to view" onClick={() => setZoom(1)} className="ml-2 grid size-8 place-items-center rounded-full border border-line hover:border-ink">
          <Maximize className="size-4" />
        </button>
      </div>
    </div>
  );
}
