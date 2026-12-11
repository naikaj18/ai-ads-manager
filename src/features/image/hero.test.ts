import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import type { Db } from "@/adapters/db/server";

vi.mock("server-only", () => ({}));
vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/adapters/storage", () => ({ put: vi.fn() }));
// A lifestyle photo: never a clean packshot, so it is shown whole, as a card.
vi.mock("./photo", () => ({
  fetchPhoto: async () => sharp({ create: { width: 1200, height: 1200, channels: 3, background: "#8a5a3c" } }).png().toBuffer(),
  isPackshot: async () => false,
  isWhole: async () => false,
  cutout: vi.fn(),
}));
const { findHero, keeps } = await import("./hero");

const images = [{ src: "main.jpg" }, { src: "worn.jpg" }];
const product = { id: "p", workspace_id: "w", images, url: null };
const db = () => {
  const update = vi.fn(() => ({ eq: vi.fn() }));
  return { update, supabase: { from: () => ({ update }) } as unknown as Db };
};

describe("keeps", () => {
  it("keeps the marketer's pick, even a lifestyle photo shown as a card", () => {
    expect(keeps({ src: "worn.jpg", kind: "card", path: "x", picked: true }, images)).toBe(true);
  });
  it("finds the agent's card again, and a cut-out no longer among the product's photos", () => {
    expect(keeps({ src: "worn.jpg", kind: "card", path: "x" }, images)).toBe(false);
    expect(keeps({ src: "gone.jpg", kind: "cutout", path: "x" }, images)).toBe(false);
    expect(keeps({ src: "main.jpg", kind: "cutout", path: "x" }, images)).toBe(true);
    expect(keeps(null, images)).toBe(false);
  });
});

describe("findHero", () => {
  it("saves the marketer's chosen photo as their pick", async () => {
    const { update, supabase } = db();
    expect(await findHero(supabase, product, "worn.jpg")).toMatchObject({ src: "worn.jpg", kind: "card", picked: true });
    expect(update).toHaveBeenCalledWith({ hero: expect.objectContaining({ src: "worn.jpg", picked: true }) });
  });
  it("marks no pick when it chooses the photo itself", async () => {
    const { supabase } = db();
    expect(await findHero(supabase, { ...product, images: [{ src: "main.jpg" }] })).not.toHaveProperty("picked");
  });
});
