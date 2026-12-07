const DAY = 86_400_000;

/** The n-th given weekday (0 = Sunday) of a month, in UTC. */
const nth = (year: number, month: number, weekday: number, n: number) => {
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
  return Date.UTC(year, month, 1 + ((weekday - first + 7) % 7) + 7 * (n - 1));
};

/** Retail moments a campaign can be themed for (US dates), and how many days ahead a themed campaign still makes sense. */
const MOMENTS: { name: string; at: (year: number) => number; lead: number }[] = [
  { name: "New Year", at: (y) => Date.UTC(y, 0, 1), lead: 6 },
  { name: "Valentine's Day", at: (y) => Date.UTC(y, 1, 14), lead: 21 },
  { name: "Mother's Day", at: (y) => nth(y, 4, 0, 2), lead: 21 },
  { name: "Father's Day", at: (y) => nth(y, 5, 0, 3), lead: 21 },
  { name: "Back to School", at: (y) => Date.UTC(y, 7, 15), lead: 30 },
  { name: "Halloween", at: (y) => Date.UTC(y, 9, 31), lead: 21 },
  { name: "Black Friday", at: (y) => nth(y, 10, 4, 4) + DAY, lead: 21 },
  { name: "Christmas", at: (y) => Date.UTC(y, 11, 25), lead: 30 },
];

export interface Moment {
  name: string;
  /** YYYY-MM-DD */
  date: string;
  days: number;
}

/** The nearest moment ahead that is within its lead time (Christmas from late November), or null. */
export function upcomingMoment(now: Date): Moment | null {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const next = [now.getUTCFullYear(), now.getUTCFullYear() + 1]
    .flatMap((y) => MOMENTS.map((m) => ({ name: m.name, at: m.at(y), days: Math.round((m.at(y) - today) / DAY), lead: m.lead })))
    .filter((m) => m.days >= 0 && m.days <= m.lead)
    .sort((a, b) => a.days - b.days)[0];
  return next ? { name: next.name, date: new Date(next.at).toISOString().slice(0, 10), days: next.days } : null;
}
