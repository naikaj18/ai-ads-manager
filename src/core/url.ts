/** A link taken from store data, kept only when it is a web address (never javascript: or data:). */
export function webLink(u: string | null) {
  try {
    return u && ["http:", "https:"].includes(new URL(u).protocol) ? u : null;
  } catch {
    return null;
  }
}

const MARKETPLACES = /(^|\.)(amazon|etsy|ebay|walmart|instagram|facebook|tiktok)\.[a-z.]+$/;

export type StoreTarget = { origin: string; domain: string };

export function parseStoreUrl(input: string): StoreTarget | { error: string } {
  const raw = input.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return { error: "That doesn't look like a web address." };
  }
  const host = url.hostname.toLowerCase();
  const isPublicName = host.includes(".") && !/^[\d.]+$/.test(host) && !host.includes(":") && !host.endsWith(".local");
  if (!["http:", "https:"].includes(url.protocol) || !isPublicName) {
    return { error: "Enter a public store address, like loopycases.com." };
  }
  if (MARKETPLACES.test(host)) return { error: "That's a marketplace or social page. Paste the brand's own website." };
  return { origin: `https://${host}`, domain: host.replace(/^www\./, "") };
}
