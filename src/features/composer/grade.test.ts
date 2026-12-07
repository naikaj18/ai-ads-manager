import { describe, expect, it } from "vitest";
import { curve, GRADE_NAMES, gradeAt, PRODUCT_GRADE } from "./grade";

describe("grades", () => {
  it("interpolates a curve between its points, as SVG's table transfer does", () => {
    expect(curve([0, 0.25, 0.5, 0.75, 1], 0.6)).toBeCloseTo(0.6);
    expect(curve([0, 0.2, 0.6, 0.8, 1], 0.375)).toBeCloseTo(0.4);
    expect(curve([0.1, 0.3, 0.5, 0.7, 0.9], 1.4)).toBeCloseTo(0.9);
  });

  it("changes nothing at strength 0", () => {
    for (const name of GRADE_NAMES) {
      const g = gradeAt(name, 0);
      expect(g.saturation).toBe(1);
      for (const v of [0, 0.3, 0.8]) expect([g.r, g.g, g.b].map((points) => curve(points, v))).toEqual([v, v, v].map((x) => expect.closeTo(x, 6)));
    }
  });

  it("teal and orange: teal shadows, warm highlights, and a lighter touch on the product", () => {
    const full = gradeAt("teal");
    expect(curve(full.b, 0.2)).toBeGreaterThan(curve(full.r, 0.2));
    expect(curve(full.r, 0.8)).toBeGreaterThan(curve(full.b, 0.8));
    const product = gradeAt("teal", PRODUCT_GRADE);
    expect(curve(product.b, 0.2) - curve(product.r, 0.2)).toBeLessThan((curve(full.b, 0.2) - curve(full.r, 0.2)) / 2);
  });
});
