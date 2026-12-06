import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";

const FALLBACK_DIR = path.join(process.cwd(), "src/features/composer/fonts");
const cache = new Map<string, Promise<ArrayBuffer | null>>();

/** "Exo2" → ["Exo2", "Exo 2"]: brand fonts are often reported by their CSS name. */
const candidates = (family: string) => [...new Set([family, family.replace(/([a-z])([A-Z0-9])/g, "$1 $2").replace(/-/g, " ")])];

async function fromGoogle(family: string, weight: number) {
  for (const name of candidates(family)) {
    // An old User-Agent makes Google Fonts serve TrueType, which Satori can read (it can't read WOFF2).
    const css = await fetch(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(name)}:wght@${weight}`, {
      headers: { "User-Agent": "Mozilla/4.0" },
      signal: AbortSignal.timeout(5000),
    }).catch(() => null);
    if (!css?.ok) continue;
    const url = (await css.text()).match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/)?.[1];
    const file = url && (await fetch(url, { signal: AbortSignal.timeout(5000) }).catch(() => null));
    if (file && file.ok) return file.arrayBuffer();
  }
  return null;
}

/** The brand font when Google Fonts has it, otherwise the bundled Inter. Never fails. */
export async function loadFont(family: string, weight: 600 | 800): Promise<ArrayBuffer> {
  const key = `${family}:${weight}`;
  if (!cache.has(key)) cache.set(key, fromGoogle(family, weight));
  const font = await cache.get(key)!;
  if (font) return font;
  const file = await readFile(path.join(FALLBACK_DIR, `Inter-${weight}.ttf`));
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
}
