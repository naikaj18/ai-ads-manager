/** Key order of an object, as JSON, regardless of how it was written (Postgres jsonb and zod both reorder keys). */
const canon = (v: unknown) => JSON.stringify(v ?? null, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

/** Equal as JSON whatever the key order; null and undefined count as the same. */
export const same = (a: unknown, b: unknown) => canon(a) === canon(b);
