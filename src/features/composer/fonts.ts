import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fontNames } from "./overlay";

const FALLBACK_DIR = path.join(process.cwd(), "src/features/composer/fonts");
const cache = new Map<string, Promise<ArrayBuffer | null>>();


async function fromGoogle(family: string, weight: number) {
  for (const name of fontNames(family)) {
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

const fetched = (family: string, weight: number) => {
  const key = `${family}:${weight}`;
  if (!cache.has(key)) cache.set(key, fromGoogle(family, weight));
  return cache.get(key)!;
};

export const onGoogleFonts = async (family: string) => (await fetched(family, 800)) !== null;

const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900];

/** The brand font when Google Fonts has it, in the weight asked for or its nearest one (heavier on a tie), otherwise the bundled Inter. Never fails. */
export async function loadFont(family: string, weight: number): Promise<ArrayBuffer> {
  const font = await fetched(family, weight);
  if (font) return font;
  // Nearly every family has a regular: without one it isn't on Google Fonts.
  if (await fetched(family, 400))
    for (const w of WEIGHTS.toSorted((a, b) => Math.abs(a - weight) - Math.abs(b - weight) || b - a)) {
      const near = await fetched(family, w);
      if (near) return near;
    }
  // Inter is bundled in two weights: the nearer one.
  const file = await readFile(path.join(FALLBACK_DIR, `Inter-${weight >= 700 ? 800 : 600}.ttf`));
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
}
