/** What a server action returns when it fails: Next.js hides a thrown error's message in production. */
export type Failed = { error: string };

export const failure = (r: unknown) => (typeof r === "object" && r !== null && "error" in r && typeof r.error === "string" ? r.error : null);

/** For a server action call that threw on the way: the server was unreachable or the request broke. */
export const lost = (e: unknown): Failed => ({ error: explain(e) });

type Raw = {
  name?: unknown;
  message?: unknown;
  type?: unknown;
  code?: unknown;
  statusCode?: unknown;
  responseBody?: unknown;
  digest?: unknown;
  issues?: { path: PropertyKey[]; message: string }[];
  cause?: unknown;
  lastError?: unknown;
};

const AI = "The AI service (Vercel AI Gateway)";
const READER = "The store reader (Firecrawl)";
const clip = (m: unknown) => String(m ?? "").trim().slice(0, 300);

/** The error and what it wraps, outermost first: a retry wraps its last attempt, a gateway error its HTTP call. */
function chain(e: unknown) {
  const out: Raw[] = [];
  for (let x = e; typeof x === "object" && x !== null && out.length < 5; x = (x as Raw).lastError ?? (x as Raw).cause) out.push(x as Raw);
  return out;
}

/** What went wrong, in plain words, and what to do about it where there's something to do. */
export function explain(e: unknown): string {
  const all = chain(e);
  const top = all[0];
  if (!top) return clip(e) || "Something went wrong.";
  const issue = top.issues?.[0];
  if (issue) return issue.path.length ? `${issue.path.map(String).join(" ")}: ${issue.message}` : issue.message;
  const text = all.map((x) => [x.name, x.type, x.code, x.statusCode, x.message, x.responseBody].join(" ")).join(" ");
  const has = (re: RegExp) => re.test(text);

  if (all.some((x) => /^(AI_|Gateway)/.test(String(x.name)))) {
    if (has(/insufficient_funds|credit balance/i)) return `${AI} is out of credit, so nothing new can be written or painted. Top up AI Gateway credit, then try again.`;
    if (has(/rate_limit|\b429\b/i)) return `${AI} is rate-limiting this app. Wait a minute, then try again.`;
    if (has(/authentication_error|forbidden|access_policy|\b40[13]\b/i)) return `${AI} refused this app's key. Check AI_GATEWAY_API_KEY, then try again.`;
    if (has(/model_not_found/i)) return `${AI} doesn't offer the model this app uses right now.`;
    if (has(/timeout/i)) return `${AI} took too long to answer. Try again.`;
    if (has(/NoImageGenerated/)) return "The image model returned no picture: it may have refused the scene. Try other words.";
    if (has(/NoObjectGenerated|TypeValidation|JSONParse/)) return "The AI's answer came back incomplete. Try again.";
    return `${AI} failed: ${clip(top.message)}`;
  }
  if (has(/Firecrawl/)) {
    if (has(/\b402\b/)) return `${READER} is out of credit. Top up Firecrawl, then try again.`;
    if (has(/\b429\b/)) return `${READER} is busy with other pages. Wait a minute, then try again.`;
    if (has(/\b40[13]\b/)) return `${READER} refused this app's key. Check FIRECRAWL_API_KEY.`;
    if (has(/\b408\b|timeout/i)) return `The site took too long to load in ${READER.replace("The", "the")}. Try again.`;
    return `${READER} couldn't load the page: ${clip(top.message)}`;
  }
  if (has(/moved the product/)) return "The AI scene redrew the product itself, so it wasn't used.";
  if (has(/returned no image/)) return "The image model returned no picture: it may have refused the scene.";
  if (has(/TimeoutError|due to timeout/i)) return "A service the app depends on took too long to answer. Try again.";
  const net = text.match(/ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN/)?.[0];
  if (net || has(/fetch failed/)) return `Couldn't reach a service the app depends on${net ? ` (${net})` : ""}. Try again in a moment.`;
  if (has(/Failed to fetch|NetworkError|Load failed/)) return "Couldn't reach the app's server. Check your connection, then try again.";
  if (typeof top.digest === "string") return `The server hit an unexpected error (code ${top.digest}). Try again; the server log has the details under that code.`;
  return clip(top.message) || "Something went wrong.";
}
