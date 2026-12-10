import type { Kit } from "@/core/kit";
import { backdropSvg } from "@/features/composer/backdrop";
import { keys, planLayers } from "@/features/composer/layers";
import { lookStyle, PRESETS, withStyle } from "@/features/composer/style";
import type { Moment } from "@/core/season";
import { ReadAgain } from "@/features/research/read-again";
import { lookOf, type Brief } from ".";
import { AngleCard } from "./angle-card";
import { BrandCard } from "./brand-card";
import { BriefActions } from "./brief-actions";
import type { Candidate } from "./candidate";
import { CatalogBrowser } from "./catalog-browser";
import { BriefLock } from "./lock";
import { ProductChooser } from "./product-chooser";
import { SeasonOption } from "./season-option";
import { LookPicker } from "./look-picker";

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
    <BriefLock>
      <div className="space-y-12">
        <header className="space-y-3">
          <h1 className="display text-5xl sm:text-6xl">I&apos;ve done my homework.</h1>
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
                <ReadAgain url={storeUrl} label="Read the store again" className="text-sm text-subtle underline-offset-4 hover:text-ink hover:underline" />
                <CatalogBrowser brandId={brandId} campaignId={campaignId} types={types} />
              </div>
            </div>
          </section>
        )}
        <SeasonOption campaignId={campaignId} upcoming={season} active={brief.moment} suggestions={kit.offers?.value?.split("\n").filter(Boolean) ?? []} />
        <section className="space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-medium">
              <span className="text-subtle">02 /</span> Campaign message
            </h2>
            <span className="badge">Agent recommendation</span>
          </div>
          <p className="text-lg">One message, shown three ways: Studio, Detail (or Poster, when the store has no close-up) and Editorial.</p>
          {/* Briefs written before one message per campaign had three angles: the first leads. */}
          {/* A new message (another product, the season) closes an open edit: its words were for the old one. */}
          <AngleCard key={JSON.stringify(brief.angles[0])} campaignId={campaignId} angle={brief.angles[0]} others={brief.others ?? []} />
        </section>
        <section className="space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-medium">
              <span className="text-subtle">03 /</span> Look
            </h2>
            {brief.look && <span className="badge">Agent recommendation</span>}
          </div>
          <LookPicker
            campaignId={campaignId}
            planned={brief.look}
            current={lookOf(brief)?.preset ?? "clean"}
            options={keys(PRESETS).map((key) => ({
              key,
              ...PRESETS[key],
              // Each look as Studio draws it in this brand's colors, the planner's own settings on its pick.
              svg: backdropSvg(withStyle({ ...planLayers(kit, brief.angles[0], null, null, "plain"), composition: "studio" }, lookStyle(key === brief.look?.preset ? brief.look : { preset: key }))),
            }))}
          />
        </section>
        <BriefActions campaignId={campaignId} />
      </div>
    </BriefLock>
  );
}
