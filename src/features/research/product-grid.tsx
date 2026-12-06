import type { ProductImage } from "@/core/catalog";

type Product = { id: string; title: string; price: number | null; compare_at_price: number | null; currency: string | null; available: boolean; images: unknown };

const money = (n: number, currency: string | null) =>
  currency ? new Intl.NumberFormat("en-US", { style: "currency", currency }).format(n) : n.toFixed(2);

export function ProductGrid({ products, total }: { products: Product[]; total: number }) {
  return (
    <section className="space-y-4">
      <h2 className="text-xs font-medium uppercase tracking-[0.2em] text-subtle">
        Products · {total}
        {total > products.length && ` (showing ${products.length})`}
      </h2>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {products.map((p) => {
          const image = (p.images as ProductImage[])[0];
          return (
            <li key={p.id} className="group space-y-2">
              <div className="relative aspect-[3/4] overflow-hidden rounded-xl border border-line bg-card">
                {image ? (
                  <img src={image.src} alt={p.title} loading="lazy" className="size-full bg-white object-contain transition duration-500 group-hover:scale-105" />
                ) : (
                  <div className="grid size-full place-items-center text-xs text-subtle">No photo</div>
                )}
                {!p.available && <span className="absolute left-2 top-2 rounded-full bg-ink px-2 py-0.5 text-[10px] text-paper">Sold out</span>}
              </div>
              <p className="line-clamp-1 text-sm font-medium">{p.title}</p>
              {p.price !== null && (
                <p className="text-sm text-subtle">
                  {money(p.price, p.currency)}
                  {p.compare_at_price && <s className="ml-1.5 text-subtle/60">{money(p.compare_at_price, p.currency)}</s>}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
