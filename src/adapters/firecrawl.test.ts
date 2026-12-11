import { afterEach, describe, expect, it, vi } from "vitest";
import { scrape } from "./firecrawl";

const env = vi.hoisted(() => ({ FIRECRAWL_API_KEY: "main", FIRECRAWL_BACKUP_API_KEY: "backup" as string | undefined }));
vi.mock("server-only", () => ({}));
vi.mock("@/env", () => ({ env }));

const reply = (status: number) => new Response(JSON.stringify(status === 200 ? { success: true, data: { markdown: "ok" } } : { success: false }), { status });
const keysTried = (f: ReturnType<typeof vi.fn>) => f.mock.calls.map(([, init]) => (init as RequestInit & { headers: Record<string, string> }).headers.Authorization);
const stub = (...statuses: number[]) => {
  const f = vi.fn();
  for (const s of statuses) f.mockResolvedValueOnce(reply(s));
  vi.stubGlobal("fetch", f);
  return f;
};

afterEach(() => {
  vi.unstubAllGlobals();
  env.FIRECRAWL_BACKUP_API_KEY = "backup";
});

describe("scrape", () => {
  it("uses the backup key when the main key is out of credit", async () => {
    const f = stub(402, 200);
    expect(await scrape("https://shop.test", ["markdown"])).toEqual({ markdown: "ok" });
    expect(keysTried(f)).toEqual(["Bearer main", "Bearer backup"]);
  });

  it("keeps to the main key on other failures", async () => {
    const f = stub(429);
    await expect(scrape("https://shop.test", ["markdown"])).rejects.toThrow("Firecrawl 429");
    expect(keysTried(f)).toEqual(["Bearer main"]);
  });

  it("reports the main key's 402 when no backup is set", async () => {
    env.FIRECRAWL_BACKUP_API_KEY = "";
    const f = stub(402);
    await expect(scrape("https://shop.test", ["markdown"])).rejects.toThrow("Firecrawl 402");
    expect(keysTried(f)).toEqual(["Bearer main"]);
  });
});
