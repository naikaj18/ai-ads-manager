"use client";
import { BadgePercent, Eye, EyeOff, Image as ImageIcon, Lock, LockOpen, Plus, RectangleHorizontal, Tag, Type, Wallpaper, type LucideIcon } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Frame, Hidden, Layers } from "@/features/composer/layers";
import type { LayerId } from "./geometry";

export const LAYERS: Record<LayerId, { label: string; icon: LucideIcon; hide?: Hidden }> = {
  logo: { label: "Logo", icon: Type, hide: "logo" },
  offer: { label: "Offer badge", icon: BadgePercent },
  headline: { label: "Headline", icon: Type, hide: "headline" },
  description: { label: "Subheadline", icon: Type, hide: "description" },
  product: { label: "Product photo", icon: ImageIcon, hide: "product" },
  price: { label: "Price badge", icon: Tag, hide: "price" },
  cta: { label: "CTA button", icon: RectangleHorizontal, hide: "cta" },
  background: { label: "Background", icon: Wallpaper },
};

/** The layers this ad has, and the ones it could have: an offer or a price. A Poster has no subheadline. */
export function layersOf(l: Layers, f: Frame) {
  const has: Record<LayerId, boolean> = {
    logo: true,
    offer: l.copy.offer !== undefined,
    headline: true,
    description: !f.headlineOnly,
    product: !!l.product,
    price: !!l.price,
    cta: true,
    background: true,
  };
  const ids = Object.keys(LAYERS) as LayerId[];
  return { shown: ids.filter((id) => has[id]), addable: (["offer", "price"] as const).filter((id) => !has[id]) };
}

interface Props {
  l: Layers;
  f: Frame;
  logo: string | null;
  selected: LayerId;
  select: (id: LayerId) => void;
  locked: Set<LayerId>;
  toggleLock: (id: LayerId) => void;
  toggleHidden: (part: Hidden) => void;
  add: (id: "offer" | "price") => void;
}

/** Every layer of the ad, front to back: select one to edit it, hide it, or lock it in place on the canvas. */
export function LayersPanel({ l, f, logo, selected, select, locked, toggleLock, toggleHidden, add }: Props) {
  const { shown, addable } = layersOf(l, f);
  return (
    <section aria-label="Layers" className="flex min-h-0 flex-col">
      <h2 className="border-b border-line px-5 py-4 text-base font-semibold">Layers</h2>
      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">
        {shown.map((id) => {
          const { label, icon: Icon, hide } = LAYERS[id];
          const hidden = !!hide && !!l.hide?.includes(hide);
          const on = selected === id;
          return (
            <li key={id} className={`group flex items-center gap-3 rounded-xl px-2 py-1.5 transition ${on ? "bg-signal/15 ring-1 ring-signal/40" : "hover:bg-paper"}`}>
              <button type="button" onClick={() => select(id)} aria-current={on} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-paper">
                  {id === "logo" && logo ? <img src={logo} alt="" className="max-h-6 max-w-8 object-contain" /> : <Icon className={`${id === "description" ? "size-3.5" : "size-4"}`} aria-hidden />}
                </span>
                <span className={`truncate text-sm ${on ? "font-semibold" : ""} ${hidden ? "text-subtle line-through" : ""}`}>{label}</span>
              </button>
              {hide && (
                <button type="button" onClick={() => toggleHidden(hide)} aria-label={hidden ? `Show ${label}` : `Hide ${label}`} aria-pressed={hidden} className="grid size-7 place-items-center rounded-md text-subtle hover:bg-card hover:text-ink">
                  {hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              )}
              {id !== "background" && (
                <button
                  type="button"
                  onClick={() => toggleLock(id)}
                  aria-label={locked.has(id) ? `Unlock ${label}` : `Lock ${label} in place`}
                  aria-pressed={locked.has(id)}
                  className={`grid size-7 place-items-center rounded-md hover:bg-card hover:text-ink ${locked.has(id) ? "text-ink" : "text-subtle opacity-0 group-hover:opacity-100 focus-visible:opacity-100"}`}
                >
                  {locked.has(id) ? <Lock className="size-4" /> : <LockOpen className="size-4" />}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {addable.length > 0 && (
        <div className="p-3">
          <DropdownMenu>
            <DropdownMenuTrigger className="flex w-full items-center justify-center gap-2 rounded-full border border-line py-2.5 text-sm font-medium hover:border-ink">
              <Plus className="size-4" aria-hidden /> Add layer
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center">
              {addable.map((id) => (
                <DropdownMenuItem key={id} onSelect={() => add(id)}>
                  {LAYERS[id].label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </section>
  );
}
