const channel = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
/** WCAG relative luminance of a pixel's 0-255 channels. */
export const lum = (r: number, g: number, b: number) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

/** WCAG relative luminance of a #rrggbb color. */
export function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return lum(r, g, b);
}

/** The ink drawn on a background of luminance `bg`: white or near-black, whichever stands out more. */
export const inkFor = (bg: number) => (1.05 / (bg + 0.05) > (bg + 0.05) / 0.05 ? "#ffffff" : "#141414");

export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Near-black or white, whichever reads better on `bg`. */
export const readableOn = (bg: string) => (contrast(bg, "#111111") >= contrast(bg, "#ffffff") ? "#111111" : "#ffffff");

/** Keep the brand's text color when it is readable on `bg` (WCAG AA), otherwise fall back to black/white. */
export const textOn = (bg: string, preferred: string | null) =>
  preferred && contrast(bg, preferred) >= 4.5 ? preferred : readableOn(bg);

/** How far apart two colors are, channel by channel. */
export const far = (x: string, y: string) => Math.hypot(...[1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16) - parseInt(y.slice(i, i + 2), 16)));

/** `a` moved toward `b` by t (0 to 1). */
export const mix = (a: string, b: string, t: number) =>
  "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");
