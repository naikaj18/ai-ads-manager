import type { Kit } from "@/core/kit";
import type { Moment } from "@/core/season";
import { retryResearch } from "@/features/research/actions";
import type { Brief } from ".";
import { BrandCard } from "./brand-card";
import { BriefActions } from "./brief-actions";
import type { Candidate } from "./candidate";
import { CatalogBrowser } from "./catalog-browser";
import { ProductChooser } from "./product-chooser";
import { SeasonOption } from "./season-option";

interface Props {
  brandId: string;
  /** The store's address, to read it again. */
  storeUrl: string;
  campaignId: string;
  kit: Partial<Kit>;
  brief: Brief;
  products: Candidate[];
  selected: string | null;
  /** Product types with their counts. */
  types: [string, number][];
  /** The seasonal moment ahead, if one is near. */
  season: Moment | null;
}

/** The first checkpoint: the agent pitches, the marketer adjusts or approves. Nothing is generated before this. */
export function BriefView({ brandId, storeUrl, campaignId, kit, brief, products, selected, types, season }: Props) {
  return (
    <div className="space-y-12">
      <header className="space-y-3">
        <h1 className="text-4xl font-semibold tracking-tight">I&apos;ve done my homework.</h1>
        <p className="text-xl text-subtle">Here&apos;s how I think we should introduce your product.</p>
        <p className="max-w-2xl leading-relaxed">{brief.note}</p>
      </header>
      <BrandCard brandId={brandId} kit={kit} />
      {products.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-sm font-medium">
            <span className="text-subtle">01 /</span> Choose your hero product
          </h2>
          <ProductChooser campaignId={campaignId} products={products} selected={selected} recommended={brief.recommended} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-subtle">Ads use the store&apos;s original product photos, never a redrawn product.</p>
            <div className="flex items-center gap-3">
              {/* A catalog read before the store changed (or before this app read stores' category pages): research it again. */}
              <form action={retryResearch}>
                <input type="hidden" name="url" value={storeUrl} />
                <input type="hidden" name="force" value="1" />
                <button className="text-sm text-subtle underline-offset-4 hover:text-ink hover:underline">Read the store again</button>
              </form>
              <CatalogBrowser brandId={brandId} campaignId={campaignId} types={types} />
            </div>
          </div>
        </section>
      )}
      <SeasonOption campaignId={campaignId} upcoming={season} active={brief.moment} suggestions={kit.offers?.value?.split("\n").filter(Boolean) ?? []} />
      <section className="space-y-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-medium">
            <span className="text-subtle">02 /</span> My creative recommendation
          </h2>
          <span className="text-xs text-signal">Agent recommendation</span>
        </div>
        <p className="text-lg">Let&apos;s explore three different reasons customers might buy.</p>
        <ol className="grid gap-4 sm:grid-cols-3">
          {brief.angles.map((a, i) => (
            <li key={a.name} className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
              <span className="text-sm text-subtle">{String(i + 1).padStart(2, "0")}</span>
              <div>
                <h3 className="text-lg font-semibold">{a.name}</h3>
                <p className="text-subtle">{a.tagline}</p>
              </div>
              <p className="whitespace-pre-line text-xl font-semibold leading-tight">“{a.headline}”</p>
              <p className="mt-auto text-sm text-subtle">{a.hypothesis}</p>
            </li>
          ))}
        </ol>
      </section>
      <BriefActions campaignId={campaignId} />
    </div>
  );
}
