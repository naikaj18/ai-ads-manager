import { describe, expect, test } from "vitest";
import { parseStoreUrl, webLink } from "./url";

describe("parseStoreUrl", () => {
  test.each([
    ["loopycases.com", "https://loopycases.com", "loopycases.com"],
    ["  https://www.loopycases.com/products/x?y=1 ", "https://www.loopycases.com", "loopycases.com"],
    ["http://Shop.Example.co.uk", "https://shop.example.co.uk", "shop.example.co.uk"],
  ])("accepts %s", (input, origin, domain) => {
    expect(parseStoreUrl(input)).toEqual({ origin, domain });
  });

  test.each(["", "not a url", "localhost:3000", "http://127.0.0.1", "http://[::1]/", "ftp://example.com", "printer.local", "2130706433"])(
    "rejects %s",
    (input) => expect(parseStoreUrl(input)).toHaveProperty("error"),
  );

  test("points marketplace links to the brand's own site", () => {
    expect(parseStoreUrl("https://www.amazon.com/dp/123")).toEqual({ error: expect.stringContaining("marketplace") });
  });
});

describe("webLink", () => {
  test("keeps a store's web address and drops anything a browser would run", () => {
    expect(webLink("https://thursdayboots.com/products/flannel")).toBe("https://thursdayboots.com/products/flannel");
    for (const u of ["javascript:alert(1)", "data:text/html,hi", "not a url", null]) expect(webLink(u)).toBeNull();
  });
});
