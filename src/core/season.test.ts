import { describe, expect, it } from "vitest";
import { upcomingMoment } from "./season";

describe("upcomingMoment", () => {
  it("finds the nearest moment within its lead time", () => {
    expect(upcomingMoment(new Date("2026-12-07T15:00:00Z"))).toEqual({ name: "Christmas", date: "2026-12-25", days: 18 });
    // Thanksgiving 2026 is November 26: Black Friday comes before Christmas.
    expect(upcomingMoment(new Date("2026-11-20T09:00:00Z"))).toEqual({ name: "Black Friday", date: "2026-11-27", days: 7 });
    expect(upcomingMoment(new Date("2026-12-28T09:00:00Z"))).toEqual({ name: "New Year", date: "2027-01-01", days: 4 });
    expect(upcomingMoment(new Date("2027-04-25T09:00:00Z"))?.name).toBe("Mother's Day");
  });

  it("offers nothing between moments", () => {
    expect(upcomingMoment(new Date("2026-09-20T09:00:00Z"))).toBeNull();
  });
});
