const STAGES = ["Discover", "Create", "Refine"] as const;

/** Where the marketer is in Discover → Create → Refine. */
export function Stepper({ at }: { at: (typeof STAGES)[number] }) {
  const current = STAGES.indexOf(at);
  return (
    <ol className="flex items-center justify-center gap-3 text-sm" aria-label="Progress">
      {STAGES.map((s, i) => (
        <li key={s} className="flex items-center gap-3">
          {i > 0 && <span className={`h-px w-12 sm:w-20 ${i <= current ? "bg-ink" : "bg-line"}`} />}
          <span aria-current={i === current ? "step" : undefined} className={i === current ? "font-medium text-ink" : i < current ? "text-ink" : "text-subtle"}>
            {s}
          </span>
        </li>
      ))}
    </ol>
  );
}
