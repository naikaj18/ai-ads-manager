import { describe, expect, it } from "vitest";
import { z } from "zod";
import { explain, failure } from "./errors";

const gateway = (name: string, message: string, body: string) => Object.assign(new Error(message), { name, cause: Object.assign(new Error(body), { name: "AI_APICallError", responseBody: body }) });

describe("explain", () => {
  it("says the AI service is out of credit, also through a retry", () => {
    const credit = gateway("GatewayInternalServerError", "AI Gateway requires a positive credit balance.", '{"error":{"type":"insufficient_funds"}}');
    expect(explain(credit)).toMatch(/out of credit.*Top up AI Gateway/);
    expect(explain(Object.assign(new Error("Failed after 3 attempts."), { name: "AI_RetryError", lastError: credit }))).toMatch(/out of credit/);
    expect(explain(gateway("GatewayRateLimitError", "Too many requests", '{"error":{"type":"rate_limit_exceeded"}}'))).toMatch(/rate-limiting/);
  });

  it("names the store reader's problem from its status", () => {
    expect(explain(new Error("Firecrawl 402: Payment required"))).toMatch(/Firecrawl\) is out of credit/);
    expect(explain(new Error("Firecrawl 408: timed out"))).toMatch(/took too long to load/);
    expect(explain(new Error("Firecrawl 500: boom"))).toBe("The store reader (Firecrawl) couldn't load the page: Firecrawl 500: boom");
  });

  it("points at the field a form got wrong", () => {
    const r = z.object({ copy: z.object({ headline: z.string().max(5) }) }).safeParse({ copy: { headline: "Too long a headline" } });
    expect(explain(r.error)).toMatch(/^copy headline: /);
  });

  it("tells a timeout, a network failure and a server-side crash apart, and keeps our own messages", () => {
    expect(explain(Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" }))).toMatch(/took too long/);
    expect(explain(Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } }))).toMatch(/Couldn't reach .*\(ENOTFOUND\)/);
    expect(explain(new TypeError("Failed to fetch"))).toMatch(/Check your connection/);
    expect(explain(Object.assign(new Error("An error occurred in the Server Components render."), { digest: "123" }))).toMatch(/code 123/);
    expect(explain(new Error("Only a failed version can be retried."))).toBe("Only a failed version can be retried.");
    expect(explain({ message: "permission denied for table brands", code: "42501" })).toBe("permission denied for table brands");
  });
});

describe("failure", () => {
  it("reads a failed action's message, and nothing from a result", () => {
    expect(failure({ error: "No." })).toBe("No.");
    expect(failure(undefined)).toBeNull();
    expect(failure([{ id: 1 }])).toBeNull();
  });
});
