"use client";
import { ChevronLeft, ChevronRight, Download, Redo2, Sparkles, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { failure, lost, type Failed } from "@/core/errors";
import { same } from "@/core/same";
import { thumb } from "@/features/brief/candidate";
import { toned, type Box, type Layers, type Palettes } from "@/features/composer/layers";
import { styleOf } from "@/features/composer/style";
import { applyPhoto, backdropPalettes, layoutOf, refineAd, restyleAds, setApproved } from "../actions";
import { busy, nameOf, type AdView } from "../types";
import { changesOf } from "./changes";
import { useGeometry, type Change, type LayerId } from "./geometry";
import { Inspector } from "./inspector";
import { layersOf, LayersPanel } from "./layers-panel";
import { Stage, usePreview } from "./stage";
import { StylePanel } from "./style-panel";

export type Loaded = Exclude<Awaited<ReturnType<typeof layoutOf>>, Failed>;
type Tab = "layers" | "style";
/** Changes to the same thing closer together than this are one step to undo: a drag, a slider pull, a word typed. */
const STEP_MS = 400;
/** What an added layer starts as, for the marketer to type over. */
const ADDED = { offer: "Limited offer", price: { now: "$0", was: null } };

interface Props {
  ad: AdView;
  /** Where closing goes, and the campaign's other ads. */
  close: string;
  nav: { n: number; of: number; prev: string; next: string };
  /** The product's store photos. */
  photos: string[];
  campaignId: string;
  /** The campaign's other ads. */
  others: string[];
}

/** Edit one ad layer by layer, or ask the AI to change it. Each save draws a new version; undo and redo step through the edits. */
export function EditCreative({ ad, close, nav, photos, campaignId, others }: Props) {
  const router = useRouter();
  const [loaded, setLoaded] = useState<{ id: string; data: Loaded } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("layers");
  const [pending, start] = useTransition();
  const ready = ad.versions.filter((v) => v.status === "ready");
  const latest = ready.at(-1);
  const last = ad.versions.at(-1);

  useEffect(() => {
    if (!latest) return;
    layoutOf(latest.id)
      .catch(lost)
      .then((d) => ("error" in d ? setError(`This version can't be edited: ${d.error}`) : setLoaded({ id: latest.id, data: d })));
  }, [latest?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = (task: () => Promise<unknown>) =>
    start(async () => {
      const error = failure(await task().catch(lost));
      setError(error && `That didn't work: ${error}`);
    });
  const working = busy(ad) || pending || (!!latest && !!loaded && loaded.id !== latest.id);

  return (
    <Dialog open onOpenChange={(open) => !open && router.replace(close, { scroll: false })}>
      <DialogContent showCloseButton={false} className="flex h-[96dvh] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(1480px,97vw)]">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-6 py-4">
          <div>
            <DialogTitle className="text-xl font-semibold">Edit creative · {nameOf(ad).label}</DialogTitle>
            <DialogDescription className="text-sm text-subtle">Customize the ad by editing individual layers, or ask AI to make changes.</DialogDescription>
          </div>
          <div className="flex items-center gap-2 text-sm">
            {latest && (
              <DropdownMenu>
                <DropdownMenuTrigger className="rounded-full border border-line px-3 py-1.5 hover:border-ink">
                  Version {latest.n}
                  {latest.approved && <span className="ml-1.5 text-ok">✓ Approved</span>}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-72">
                  {latest.n > 1 && <DropdownMenuLabel className="font-normal text-subtle">What changed: {latest.changes.join(", ")}</DropdownMenuLabel>}
                  {[...ready].reverse().map((v) => (
                    <DropdownMenuItem key={v.id} disabled={pending} onSelect={() => run(() => setApproved(v.id, !v.approved))} className="gap-3">
                      {v.url && <img src={v.url} alt="" className="h-12 w-8 rounded object-cover" />}
                      <span>
                        Version {v.n}
                        <span className="block text-xs text-subtle">{v.approved ? "✓ Approved · click to unapprove" : "Approve this version"}</span>
                      </span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {latest?.downloadUrl && (
              <a href={latest.downloadUrl} aria-label="Download" className="grid size-8 place-items-center rounded-full border border-line hover:border-ink">
                <Download className="size-4" />
              </a>
            )}
            <nav aria-label="Ads" className="ml-3 flex items-center gap-1">
              <Link href={nav.prev} replace scroll={false} aria-label="Previous ad" className="grid size-8 place-items-center rounded-full hover:bg-paper">
                <ChevronLeft className="size-4" />
              </Link>
              <span className="tabular-nums">
                Ad {nav.n} of {nav.of}
              </span>
              <Link href={nav.next} replace scroll={false} aria-label="Next ad" className="grid size-8 place-items-center rounded-full hover:bg-paper">
                <ChevronRight className="size-4" />
              </Link>
            </nav>
          </div>
        </header>
        {loaded && latest ? (
          <Editor
            key={loaded.id}
            adId={ad.id}
            data={loaded.data}
            photos={latest.hasProduct ? photos : []}
            photo={latest.photo}
            busy={working ? `Creating version ${(last?.n ?? 0) + (busy(ad) ? 0 : 1)}…` : null}
            note={last?.status === "failed" ? `Version ${last.n} couldn't be made: ${last.error ?? "no reason was recorded."}` : latest.error && `Note on version ${latest.n}: ${latest.error}`}
            error={error}
            run={run}
            cancel={() => router.replace(close, { scroll: false })}
            campaignId={campaignId}
            others={others}
            tab={tab}
            setTab={setTab}
          />
        ) : (
          <p className="grid flex-1 place-items-center text-subtle">
            {error ?? (latest ? "Loading the layers…" : last?.status === "failed" ? `This ad couldn't be made: ${last.error ?? "no reason was recorded."} Try again from the gallery.` : "The first version is still being created…")}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface EditorProps {
  adId: string;
  data: Loaded;
  photos: string[];
  photo: string | null;
  busy: string | null;
  note: string | null;
  error: string | null;
  run: (task: () => Promise<unknown>) => void;
  cancel: () => void;
  campaignId: string;
  others: string[];
  /** Kept above the editor, which starts afresh on each new version. */
  tab: Tab;
  setTab: (tab: Tab) => void;
}

function Editor({ adId, data, photos, photo, busy, note, error, run, cancel, campaignId, others, tab, setTab }: EditorProps) {
  const base: Layers = data.layers;
  const [history, setHistory] = useState({ list: [base], at: 0 });
  const lastChange = useRef({ key: "", at: 0 });
  const [selected, select] = useState<LayerId>("headline");
  const [locked, setLocked] = useState(new Set<LayerId>());
  const [sel, setSel] = useState<Box | null>(null);
  const [ask, setAsk] = useState("");
  const [palettes, setPalettes] = useState<Palettes | null>(null);
  const l = history.list[history.at];
  const change: Change = (fn, key) => {
    const merge = key === lastChange.current.key && Date.now() - lastChange.current.at < STEP_MS;
    lastChange.current = { key, at: Date.now() };
    setHistory((h) => {
      const next = toned(fn(h.list[h.at]), base, palettes);
      if (same(next, h.list[h.at])) return h;
      const kept = h.list.slice(0, merge && h.at > 0 ? h.at : h.at + 1);
      return { list: [...kept, next], at: kept.length };
    });
  };
  const step = (by: number) => ((lastChange.current = { key: "", at: 0 }), setHistory((h) => ({ ...h, at: Math.min(Math.max(h.at + by, 0), h.list.length - 1) })));
  const g = useGeometry(l, change);
  const preview = usePreview(l, base, g);
  const { shown } = layersOf(l, g.f);
  const id = shown.includes(selected) ? selected : "headline";
  const asked = changesOf(l, base);
  const dirty = Object.keys(asked).length > 0;

  useEffect(() => {
    backdropPalettes(adId)
      .catch(lost)
      .then((r) => (failure(r) ? console.error("backdrop palettes", failure(r)) : setPalettes(r as Palettes)));
  }, [adId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z" || (e.target as HTMLElement).closest("input, textarea, select")) return;
      e.preventDefault();
      step(e.shiftKey ? 1 : -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const save = (feedback = "") => (dirty || feedback) && run(() => refineAd(adId, { ...asked, ...(feedback && { feedback }) }));
  const applyToOthers = () =>
    run(async () => {
      const mine = dirty ? await refineAd(adId, asked) : null;
      return failure(mine) ? mine : restyleAds(others, styleOf(l));
    });
  const toggle = <T,>(set: Set<T>, v: T) => new Set(set.has(v) ? [...set].filter((x) => x !== v) : [...set, v]);

  return (
    <>
      {photos.length > 1 && (
        <section aria-label="Product photo" className="flex items-center gap-3 border-b border-line px-6 py-3 text-sm">
          <span className="font-medium">Product photo</span>
          {photos.map((src) => (
            <button
              key={src}
              type="button"
              disabled={src === photo || dirty || !!busy}
              title={dirty ? "Save or undo your changes to pick another photo." : undefined}
              onClick={() => run(() => applyPhoto([adId], src))}
              aria-label={src === photo ? "This ad's photo" : "Use this photo"}
              className={`size-12 overflow-hidden rounded-lg border bg-white disabled:cursor-default ${src === photo ? "border-ink ring-2 ring-signal" : "border-line hover:border-ink disabled:opacity-50"}`}
            >
              <img src={thumb(src)} alt="" className="size-full object-contain" />
            </button>
          ))}
          <span className="text-xs text-subtle">Another photo makes a new version.</span>
        </section>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-[272px_minmax(0,1fr)_340px]">
        <div className="flex min-h-0 flex-col border-r border-line">
          <div role="tablist" aria-label="Edit by" className="flex gap-1 border-b border-line px-3 py-2.5">
            {(["layers", "style"] as const).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-full px-4 py-1.5 text-sm capitalize ${tab === t ? "bg-ink font-medium text-paper" : "text-subtle hover:text-ink"}`}>
                {t}
              </button>
            ))}
          </div>
          {tab === "style" ? (
            <StylePanel l={l} palettes={palettes} change={change} campaignId={campaignId} others={others.length} applyToOthers={applyToOthers} busy={!!busy} />
          ) : (
            <LayersPanel
              l={l}
              f={g.f}
              logo={data.logo}
              selected={id}
              select={select}
              locked={locked}
              toggleLock={(x) => setLocked((s) => toggle(s, x))}
              toggleHidden={(part) => change((cur) => ({ ...cur, hide: [...toggle(new Set(cur.hide ?? []), part)] }), `hide:${part}`)}
              add={(x) => {
                change((cur) => (x === "offer" ? { ...cur, copy: { ...cur.copy, offer: ADDED.offer } } : { ...cur, price: ADDED.price }), `add:${x}`);
                select(x);
              }}
            />
          )}
        </div>
        <div className="min-h-0 bg-paper">
          <Stage
            l={l}
            preview={preview}
            data={data}
            g={g}
            selected={id}
            select={select}
            locked={locked}
            onFormat={(format) => change((cur) => ({ ...cur, format, place: undefined }), "format")}
            sel={sel}
            setSel={setSel}
            busy={busy}
          />
        </div>
        <div className="flex min-h-0 flex-col border-l border-line">
          <Inspector l={l} drawn={preview.drawn} id={id} change={change} g={g} sel={sel} locked={locked.has(id)} logoFile={!!data.logo} />
        </div>
      </div>
      <footer className="flex flex-wrap items-center gap-3 border-t border-line px-6 py-4">
        <form
          className="flex min-w-72 flex-1 items-center gap-2 rounded-full border border-line bg-paper py-1 pr-1 pl-4 focus-within:border-ink"
          onSubmit={(e) => {
            e.preventDefault();
            if (ask.trim()) save(ask.trim());
          }}
        >
          <Sparkles className="size-4 shrink-0 text-signal" aria-hidden />
          <input value={ask} onChange={(e) => setAsk(e.target.value)} maxLength={500} disabled={!!busy} aria-label="Edit with AI" placeholder="Edit this with AI, e.g. change the background to something Christmassy" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
          <button disabled={!!busy || !ask.trim()} className="rounded-full bg-ink px-4 py-1.5 text-sm text-paper disabled:opacity-40">
            Ask AI
          </button>
        </form>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Undo" title="Undo (⌘Z)" disabled={history.at === 0} onClick={() => step(-1)} className="grid size-9 place-items-center rounded-full hover:bg-paper disabled:opacity-30">
            <Undo2 className="size-4" />
          </button>
          <button type="button" aria-label="Redo" title="Redo (⇧⌘Z)" disabled={history.at === history.list.length - 1} onClick={() => step(1)} className="grid size-9 place-items-center rounded-full hover:bg-paper disabled:opacity-30">
            <Redo2 className="size-4" />
          </button>
        </div>
        <button type="button" disabled={!l.place} onClick={() => change((cur) => ({ ...cur, place: undefined }), "reset")} className="rounded-full border border-line px-4 py-2 text-sm hover:border-ink disabled:opacity-40">
          Reset layout
        </button>
        <button type="button" onClick={cancel} className="rounded-full border border-line px-4 py-2 text-sm hover:border-ink">
          Cancel
        </button>
        <button type="button" disabled={!dirty || !!busy} onClick={() => save()} className="rounded-full bg-ink px-5 py-2 text-sm font-medium text-paper hover:bg-black disabled:opacity-40">
          Save as new version
        </button>
        {(error || note) && <p className={`w-full text-sm ${error ? "text-red-700" : "text-amber-800"}`}>{error ?? note}</p>}
      </footer>
    </>
  );
}
