import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { sample } = await import("./state");

const row = (id: string, type: string, discounted: boolean) => ({
  id,
  title: id,
  product_type: type,
  price: 10,
  compare_at_price: discounted ? 20 : null,
  currency: "USD",
});

describe("sample", () => {
  it("still shows other product types when one type fills the discounted slots", () => {
    const merch = Array.from({ length: 45 }, (_, i) => row(`tee-${i}`, "Apparel", true));
    const coffee = Array.from({ length: 10 }, (_, i) => row(`coffee-${i}`, "Coffee", false));
    const picked = sample([...merch, ...coffee], 40);
    expect(picked).toHaveLength(40);
    expect(picked.filter((p) => p.product_type === "Coffee").length).toBeGreaterThanOrEqual(10);
    expect(picked[0].compare_at_price).toBe(20);
  });

  it("returns everything when the catalog is smaller than the sample", () => {
    expect(sample([row("a", "X", false), row("b", "Y", true)], 40).map((p) => p.id)).toEqual(["b", "a"]);
  });
});
