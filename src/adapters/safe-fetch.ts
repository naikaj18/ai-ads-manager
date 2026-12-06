import "server-only";
import { lookup } from "node:dns/promises";

const PRIVATE = /^(0\.|10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1?$|f[cd]|fe80|::ffff:)/i;
const MAX_REDIRECTS = 3;

/** fetch() for user-supplied URLs: public http(s) hosts only, re-checked on every redirect. */
export async function safeFetch(url: string, init: RequestInit = {}, timeoutMs = 10_000): Promise<Response> {
  let target = new URL(url);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!["http:", "https:"].includes(target.protocol)) throw new Error("Only web addresses are allowed");
    const addresses = await lookup(target.hostname, { all: true });
    if (addresses.some((a) => PRIVATE.test(a.address))) throw new Error("That address points to a private network");
    const res = await fetch(target, {
      ...init,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; AdsManager/1.0)", ...init.headers },
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const location = res.headers.get("location");
    if (res.status < 300 || res.status >= 400 || !location) return res;
    target = new URL(location, target);
  }
  throw new Error("Too many redirects");
}
