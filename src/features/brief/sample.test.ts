import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/adapters/firecrawl", () => ({}));
const { sample } = await import(".");

const row = (i: number, type: string, discounted: boolean) => ({
  id: `${type}-${i}`,
  title: `${type} ${i}`,
  product_type: type,
  price: 10,
  compare_at_price: discounted ? 12 : null,
  currency: "USD",
});

describe("sample", () => {
  it("puts discounts first but still shows every product type", () => {
    const rows = [...Array.from({ length: 45 }, (_, i) => row(i, "Apparel", true)), ...Array.from({ length: 10 }, (_, i) => row(i, "Coffee", false))];
    const out = sample(rows);
    expect(out).toHaveLength(40);
    expect(out.filter((p) => p.product_type === "Coffee").length).toBeGreaterThanOrEqual(10);
    expect(out[0].compare_at_price).toBe(12);
  });

  it("returns a small catalog whole", () => {
    expect(sample([row(1, "A", false), row(2, "B", false)])).toHaveLength(2);
  });
});
