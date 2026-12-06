import { describe, expect, it } from "vitest";
import { CANVAS, SLOTS, UNSAFE, overlaps, unsafeBoxes } from "./safe-zones";

describe("safe zones", () => {
  it("keeps every slot clear of the Reels/TikTok/Stories overlays", () => {
    expect(unsafeBoxes(SLOTS)).toEqual([]);
  });

  it("keeps slots on the canvas and apart from each other", () => {
    const slots = Object.values(SLOTS);
    for (const s of slots) expect(s.x >= 0 && s.y >= 0 && s.x + s.w <= CANVAS.w && s.y + s.h <= CANVAS.h).toBe(true);
    for (const a of slots) for (const b of slots) if (a !== b) expect(overlaps(a, b)).toBe(false);
  });

  it("flags a box that reaches into the caption area or the button rail", () => {
    expect(unsafeBoxes({ cta: { x: 60, y: 1300, w: 400, h: 90 }, badge: { x: 900, y: 400, w: 100, h: 60 } })).toEqual(["cta", "badge"]);
    expect(overlaps(UNSAFE.top, SLOTS.logo)).toBe(false);
  });
});
