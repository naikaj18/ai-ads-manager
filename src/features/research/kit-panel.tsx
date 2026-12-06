import type { Field, Kit } from "@/core/kit";

const LABELS: Record<string, string> = {
  name: "name", logo: "logo", colors: "colors", fonts: "fonts", category: "category",
  valueProp: "value proposition", voice: "voice", audience: "audience", products: "products", productPhotos: "product photos",
};

function Source({ f }: { f?: Field<unknown> }) {
  if (!f?.value) return <span className="text-xs text-signal">not found</span>;
  return <span className="text-[10px] font-medium uppercase tracking-widest text-subtle">{f.source}</span>;
}

function Row({ label, f }: { label: string; f?: Field<string> }) {
  return (
    <div className="space-y-1 border-t border-line py-4 first:border-t-0">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-medium uppercase tracking-[0.2em] text-subtle">{label}</h3>
        <Source f={f} />
      </div>
      <p className="text-[15px] leading-relaxed">{f?.value ?? "—"}</p>
      {f?.evidence && <p className="text-sm italic text-subtle">“{f.evidence}”</p>}
    </div>
  );
}

export function KitPanel({ kit, missing }: { kit: Partial<Kit>; missing: string[] }) {
  const colors = kit.colors?.value;
  const swatches = colors ? [colors.primary, colors.secondary, colors.accent, colors.background, colors.text].filter((c): c is string => !!c) : [];
  return (
    <section className="grid gap-6 md:grid-cols-[1fr_1.4fr]">
      <div className="space-y-6 rounded-2xl border border-line bg-card p-6">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-medium uppercase tracking-[0.2em] text-subtle">Colors</h3>
            <Source f={kit.colors} />
          </div>
          <div className="flex gap-2">
            {[...new Set(swatches)].map((c) => (
              <div key={c} className="space-y-1 text-center">
                <div className="size-12 rounded-xl border border-line shadow-inner" style={{ background: c }} />
                <code className="text-[10px] text-subtle">{c}</code>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-1 border-t border-line pt-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-medium uppercase tracking-[0.2em] text-subtle">Fonts</h3>
            <Source f={kit.fonts} />
          </div>
          <p>{kit.fonts?.value ? `${kit.fonts.value.heading} / ${kit.fonts.value.body}` : "—"}</p>
        </div>
        {missing.length > 0 && (
          <p className="rounded-xl bg-paper p-3 text-sm text-subtle">
            Couldn’t find: {missing.map((m) => LABELS[m] ?? m).join(", ")}. You’ll be able to fill these in before any ad is made.
          </p>
        )}
      </div>
      <div className="rounded-2xl border border-line bg-card px-6 py-2">
        <Row label="What they sell" f={kit.category} />
        <Row label="Value proposition" f={kit.valueProp} />
        <Row label="Voice" f={kit.voice} />
        <Row label="Audience" f={kit.audience} />
      </div>
    </section>
  );
}
