"use client";
import { useId, useState } from "react";
import { bodyOf, frameOf, headlineOf, printed, productBox, type Box, type Layers, type Part, type Spot } from "@/features/composer/layers";

/** The editor's layers, front to back as the panel lists them. Offer and headline move as one block, price and button as one row. */
export type LayerId = "logo" | "offer" | "headline" | "description" | "product" | "price" | "cta" | "background";
export type Target = Part | "product";
export const targetOf = (id: LayerId): Target | null =>
  id === "background" ? null : id === "headline" || id === "offer" ? "copy" : id === "price" ? "cta" : id;

export const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
/** How small and large each layer may be set: text in frame pixels, the rest as a scale (the server's limits). */
export const limits = (id: LayerId): [number, number] => (id === "headline" ? [24, 320] : id === "description" ? [16, 120] : id === "product" ? [0.4, 1.6] : [0.4, 2.5]);
/** `key` names what changed: back-to-back changes to the same thing are one step to undo. */
export type Change = (fn: (cur: Layers) => Layers, key: string) => void;

/** Where each layer is, in frame pixels, and how moving and resizing one changes the layers. */
export function useGeometry(l: Layers, change: Change) {
  const frameId = useId();
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const f = frameOf(l);
  const photo = l.background.look === "photo";
  const prints = printed(l);
  const kind = photo || prints ? "card" : l.product?.kind;
  const auto = l.product && kind && natural ? productBox({ ...l.product, kind }, natural, l, f) : null;
  const box = l.place?.product ?? l.product?.box ?? auto;
  const copyScale = l.place?.copy?.scale ?? 1;

  /** Where a part is drawn now: the button row is measured by its tag and button, not its full-width row. */
  const rectOf = (t: Target): Box | null => {
    if (t === "product") return box;
    const frame = document.getElementById(frameId);
    const el = frame?.querySelector(`.part-${t}`);
    if (!frame || !el) return null;
    const o = frame.getBoundingClientRect();
    // Screen pixels per frame pixel, at whatever zoom the canvas is shown.
    const k = o.width / f.w;
    const rs = (t === "cta" ? [...el.children] : [el]).map((c) => c.getBoundingClientRect());
    const left = Math.min(...rs.map((r) => r.left));
    const top = Math.min(...rs.map((r) => r.top));
    return { left: (left - o.left) / k, top: (top - o.top) / k, width: (Math.max(...rs.map((r) => r.right)) - left) / k, height: (Math.max(...rs.map((r) => r.bottom)) - top) / k };
  };
  const put = (t: Target, v: Spot | Box) => change((cur) => ({ ...cur, place: { ...cur.place, [t]: v } }), `place:${t}`);
  const spotScale = (t: Part) => l.place?.[t]?.scale ?? (t === "description" ? copyScale : 1);

  /** Moves a part's top-left to x, y, kept inside the frame. A description under the headline leaves it to go there. */
  const moveTo = (t: Target, from: Box, x: number, y: number) => {
    const left = Math.round(clamp(x, 0, f.w - from.width));
    const top = Math.round(clamp(y, 0, f.h - from.height));
    put(t, t === "product" ? { ...from, left, top } : { x: left, y: top, scale: spotScale(t) });
  };

  /** A text layer's size in frame pixels as drawn; the others' scale against the format's layout. */
  const sizeOf = (id: LayerId) =>
    id === "headline" ? Math.round(headlineOf(l, f) * copyScale)
    : id === "description" ? Math.round(bodyOf(l, f) * spotScale("description"))
    : id === "product" ? (box && auto ? box.width / auto.width : 1)
    : spotScale(targetOf(id) as Part);

  const setSize = (id: LayerId, v: number) => {
    if (id === "headline" || id === "description") {
      const k = id === "headline" ? copyScale : spotScale("description");
      return change((cur) => ({ ...cur, type: { ...cur.type, [id]: { ...cur.type?.[id], size: Math.round(v / k) } } }), `type:${id}`);
    }
    const t = targetOf(id)!;
    const from = rectOf(t);
    if (!from) return;
    if (t !== "product") {
      // A part grows from its top-left, kept inside the frame.
      const grow = v / spotScale(t);
      return put(t, { x: Math.round(clamp(from.left, 0, f.w - from.width * grow)), y: Math.round(clamp(from.top, 0, f.h - from.height * grow)), scale: v });
    }
    if (!auto) return;
    // The product grows from where it stands: its bottom center stays put.
    const fit = Math.min(v, f.w / auto.width, f.h / auto.height);
    const [width, height] = [Math.round(auto.width * fit), Math.round(auto.height * fit)];
    put("product", { left: Math.round(clamp(from.left + from.width / 2 - width / 2, 0, f.w - width)), top: Math.round(clamp(from.top + from.height - height, 0, f.h - height)), width, height });
  };

  return { f, frameId, setNatural, kind, prints, photo, auto, box, rectOf, moveTo, sizeOf, setSize };
}
export type Geometry = ReturnType<typeof useGeometry>;
