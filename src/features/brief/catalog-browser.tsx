"use client";
import { Search } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { failure, lost } from "@/core/errors";
import { priceTag } from "@/features/composer/layers";
import { browseProducts, chooseProduct } from "./actions";
import { PAGE, type Candidate } from "./candidate";
import { useLocked } from "./lock";

/** Shopify's image CDN serves a small copy for a thumbnail. */
const thumb = (src: string) => (/cdn\.shopify\.com|\/cdn\/shop\//.test(src) ? `${src}${src.includes("?") ? "&" : "?"}width=360` : src);

interface Props {
  brandId: string;
  campaignId: string;
  /** Product types with their counts, biggest first. */
  types: [string, number][];
}

/** The whole catalog behind the suggestions: search by name, filter by type, and make any product the hero. */
export function CatalogBrowser({ brandId, campaignId, types }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [type, setType] = useState<string | null>(null);
  const [results, setResults] = useState<Candidate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [choosing, start] = useTransition();
  const locked = useLocked(choosing);
  const total = types.reduce((n, [, count]) => n + count, 0);

  useEffect(() => {
    if (!open) return;
    let live = true;
    const wait = setTimeout(
      () =>
        browseProducts(brandId, query, type)
          .catch(lost)
          .then((r) => live && ("error" in r ? setError(`Couldn't load the products: ${r.error}`) : setResults(r))),
      250,
    );
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [open, brandId, query, type]);

  const choose = (p: Candidate) => {
    setPicked(p.id);
    setError(null);
    start(async () => {
      const error = failure(await chooseProduct(campaignId, p.id).catch(lost));
      if (error) setError(`Couldn't use this product: ${error}`);
      else setOpen(false);
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !choosing && setOpen(o)}>
      <DialogTrigger disabled={locked} className="rounded-full border border-line bg-card px-4 py-2 text-sm font-medium transition hover:border-ink focus-visible:ring-2 focus-visible:ring-ink focus-visible:outline-none">
        Browse all {total.toLocaleString("en-US")} products
      </DialogTrigger>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-5 sm:max-w-4xl">
        <div className="space-y-1">
          <DialogTitle className="text-xl font-semibold tracking-tight">Choose any product</DialogTitle>
          <DialogDescription>The whole catalog. A different kind of product gets three angles written for it.</DialogDescription>
        </div>
        <label className="flex items-center gap-2 rounded-xl border border-line bg-card px-3 focus-within:border-ink">
          <Search className="size-4 text-subtle" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search products"
            aria-label="Search products"
            maxLength={80}
            className="h-11 flex-1 bg-transparent outline-none"
          />
        </label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Product type">
          {[[null, total] as const, ...types.filter(([t]) => t)].map(([t, n]) => (
            <button
              key={t ?? "all"}
              aria-pressed={type === t}
              onClick={() => setType(t)}
              className={`rounded-full border px-3 py-1 text-sm capitalize transition ${type === t ? "border-ink bg-ink text-paper" : "border-line hover:border-subtle"}`}
            >
              {t ?? "All"} <span className="opacity-60">{n.toLocaleString("en-US")}</span>
            </button>
          ))}
        </div>
        {error && <p className="text-sm text-red-700">{error}</p>}
        <div className="-mx-1 grid min-h-0 flex-1 auto-rows-max grid-cols-2 content-start gap-3 overflow-y-auto px-1 pb-1 sm:grid-cols-4">
          {results === null && <p className="col-span-full py-12 text-center text-subtle">Loading…</p>}
          {results?.length === 0 && <p className="col-span-full py-12 text-center text-subtle">No products match.</p>}
          {results?.map((p) => (
            <button
              key={p.id}
              disabled={choosing}
              onClick={() => choose(p)}
              className="group relative overflow-hidden rounded-xl border border-line bg-card text-left transition hover:border-ink disabled:cursor-wait"
            >
              <div className="aspect-square bg-white">{p.photo && <img src={thumb(p.photo)} alt="" loading="lazy" className="size-full object-contain p-2" />}</div>
              <div className="space-y-0.5 border-t border-line p-2.5">
                <p className="line-clamp-2 text-sm leading-snug font-medium">{p.title}</p>
                <p className="text-xs text-subtle">{priceTag(p)?.now ?? "No price"}</p>
              </div>
              {choosing && picked === p.id && (
                <span className="absolute inset-0 flex items-center justify-center gap-2 bg-paper/85 text-sm font-medium">
                  <Spinner /> Getting it ready…
                </span>
              )}
            </button>
          ))}
        </div>
        {results?.length === PAGE && <p className="text-xs text-subtle">Showing the first {PAGE}. Search or pick a type to narrow it down.</p>}
      </DialogContent>
    </Dialog>
  );
}
