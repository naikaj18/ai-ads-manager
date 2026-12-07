import { Check } from "lucide-react";
import { Inflatable } from "@/components/ploy";
import type { Kit } from "@/core/kit";
import { STEPS } from ".";

const LABELS: Record<(typeof STEPS)[number], string> = {
  store: "Exploring your storefront",
  identity: "Identifying your visual identity",
  products: "Discovering your products",
  positioning: "Understanding what makes you different",
  strategy: "Preparing your creative strategy",
};

interface Props {
  domain: string;
  kit: Partial<Kit>;
  progress: string[];
  insight: string | null;
  photos: string[];
}

/** Research as it happens: each step ticks when it is saved, and what it found appears with it. */
export function ResearchProgress({ domain, kit, progress, insight, photos }: Props) {
  const done = (s: string) => progress.includes(s);
  const colors = kit.colors?.value;
  return (
    <section className="mx-auto flex max-w-xl flex-col items-center gap-8 text-center">
      <Inflatable color="green" className="-mb-4 h-32 w-auto" />
      <h1 className="display text-5xl sm:text-6xl">Getting to know your brand.</h1>
      <div className="flex flex-col items-center gap-3">
        {kit.logo?.value && done("identity") ? (
          <img src={kit.logo.value} alt="" className="h-14 max-w-56 object-contain" />
        ) : (
          <div className="h-14 w-40 animate-pulse rounded-xl bg-line/60" />
        )}
        <p className="text-subtle">{domain}</p>
        {colors && (
          <div className="flex gap-1.5">
            {[colors.primary, colors.secondary, colors.accent, colors.background].filter(Boolean).map((c) => (
              <span key={c} className="size-5 rounded-full border border-line" style={{ background: c! }} />
            ))}
          </div>
        )}
      </div>
      <ol className="w-full max-w-sm space-y-3 text-left">
        {STEPS.map((s, i) => {
          const active = !done(s) && (i === 0 || done(STEPS[i - 1]));
          return (
            <li key={s} className={`flex items-center gap-3 ${done(s) || active ? "text-ink" : "text-subtle"}`}>
              {done(s) ? (
                <Check className="size-4 text-ok" aria-label="done" />
              ) : (
                <span className={`mx-0.5 size-3 rounded-full border-2 ${active ? "animate-pulse border-signal bg-signal/30" : "border-line"}`} />
              )}
              {LABELS[s]}
            </li>
          );
        })}
      </ol>
      {insight && (
        <figure className="w-full rounded-2xl border border-line bg-card p-5 text-left shadow-sm">
          <figcaption className="badge">Creative director</figcaption>
          <p className="mt-2 leading-relaxed">{insight}</p>
        </figure>
      )}
      {photos.length > 0 && (
        <div className="flex gap-3">
          {photos.map((src) => (
            <img key={src} src={src} alt="" className="size-20 rounded-xl border border-line bg-white object-contain" />
          ))}
        </div>
      )}
    </section>
  );
}
