const STYLES: Record<string, string> = {
  researching: "bg-amber-100 text-amber-900",
  ready: "bg-emerald-100 text-emerald-900",
  failed: "bg-red-100 text-red-900",
  stale: "bg-stone-200 text-stone-700",
};

export function StatusPill({ status }: { status: string }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STYLES[status] ?? STYLES.stale}`}>{status}</span>;
}
