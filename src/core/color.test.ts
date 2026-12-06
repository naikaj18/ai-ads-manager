import { describe, expect, it } from "vitest";
import { contrast, readableOn, textOn } from "./color";

describe("color", () => {
  it("measures WCAG contrast", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrast("#777777", "#777777")).toBe(1);
  });

  it("picks dark text on light brand colors and white on dark ones", () => {
    expect(readableOn("#8FE8B3")).toBe("#111111");
    expect(readableOn("#1d3557")).toBe("#ffffff");
  });

  it("keeps the brand text color only when it is readable", () => {
    expect(textOn("#ffffff", "#000000")).toBe("#000000");
    expect(textOn("#ffffff", "#f5f5f5")).toBe("#111111");
    expect(textOn("#ffffff", null)).toBe("#111111");
  });
});
