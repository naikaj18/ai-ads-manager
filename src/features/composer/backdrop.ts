import { contrast, luminance, mix, readableOn } from "@/core/color";
import { frameOf, type Layers } from "./layers";

const tint = (c: string, t: number) => mix(c, "#ffffff", t);
const shade = (c: string, t: number) => mix(c, "#000000", t);
/** Below this contrast the brand's button vanishes into the backdrop. */
const MIN_BUTTON = 2;
/** The deep backdrop's luminance: dark enough for white copy whatever the brand's colors. */
const DEEP = 0.03;
const far = (x: string, y: string) => Math.hypot(...[1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16) - parseInt(y.slice(i, i + 2), 16)));

/**
 * The brand's colors: its primary, the kit color that differs most from it (so a blend has two colors), and its darkest
 * color taken down to a deep tone. A version made before palettes were kept has its button's color.
 */
function colorsOf(l: Layers) {
  const p = l.background.palette?.primary ?? l.style.cta;
  const others = [l.background.palette?.accent, l.background.palette?.secondary].filter((c): c is string => !!c);
  const a = others.toSorted((x, y) => far(y, p) - far(x, p))[0] ?? p;
  const darkest = [p, ...others].toSorted((x, y) => luminance(x) - luminance(y))[0];
  // Luminance follows about the 2.2th power of a color's channels.
  return { p, a, d: luminance(darkest) > DEEP ? shade(darkest, 1 - (DEEP / luminance(darkest)) ** (1 / 2.2)) : darkest };
}

/** The backdrop's main color: what the copy and the button sit on. */
function mainOf(l: Layers) {
  const { p, d } = colorsOf(l);
  return { studio: tint(p, 0.64), aura: tint(p, 0.9), deep: d, bold: p }[l.background.backdrop ?? "studio"];
}

/**
 * The brand-color backdrop as SVG, shared by the renderer and the editor's preview: soft shapes in the brand's own
 * colors, blurred, with light where the product stands. Nothing in it is invented.
 */
export function backdropSvg(l: Layers) {
  const f = frameOf(l);
  const { p, a, d } = colorsOf(l);
  const b = l.background.backdrop ?? "studio";
  const u = Math.min(f.w, f.h);
  const { cx, base, maxW } = f.product;
  const horizon = base - 0.07 * f.h;
  const glow = (fill: string, opacity: number, k = 1) =>
    `<ellipse cx="${cx}" cy="${base - 0.37 * maxW}" rx="${0.56 * maxW * k}" ry="${0.5 * maxW * k}" fill="${fill}" opacity="${opacity}"/>`;
  const blob = (x: number, y: number, r: number, fill: string, opacity = 1) => `<circle cx="${x * f.w}" cy="${y * f.h}" r="${r * u}" fill="${fill}" opacity="${opacity}"/>`;
  const shapes = {
    // A paper sweep: wall and floor meeting behind the product, a spotlight on it.
    studio: `<rect x="${-f.w}" y="${-f.h}" width="${3 * f.w}" height="${horizon + f.h}" fill="url(#wall)"/><rect x="${-f.w}" y="${horizon}" width="${3 * f.w}" height="${2 * f.h}" fill="url(#floor)"/><ellipse cx="${cx}" cy="${base - 0.55 * maxW}" rx="${0.82 * maxW}" ry="${0.84 * maxW}" fill="url(#spot)"/>`,
    aura: blob(0.9, 0.1, 0.52, tint(p, 0.5)) + blob(0, 0.57, 0.48, tint(a, 0.6), 0.9) + blob(0.83, 0.96, 0.52, tint(p, 0.7)) + glow("#ffffff", 0.8),
    // One dark tone, lifted at the top, with the accent's glow: a primary blended into it turns a red and a green to mud.
    deep: blob(0.93, 0.09, 0.52, tint(d, 0.15)) + blob(0, 0.65, 0.43, a, 0.45) + glow(tint(d, 0.4), 0.85),
    bold: glow(tint(p, 0.4), 1, 1.18),
  }[b];
  const sigma = { studio: 0.028, aura: 0.16, deep: 0.16, bold: 0.13 }[b] * u;
  // Dark corners would take dark copy on a mid-tone brand color below contrast: there they stay faint.
  const vignette = { studio: 0.35, bold: readableOn(p) === "#ffffff" ? 0.9 : 0.35, aura: 0, deep: 0 }[b];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${f.w}" height="${f.h}" viewBox="0 0 ${f.w} ${f.h}"><defs>
<filter id="b" filterUnits="userSpaceOnUse" x="${-f.w}" y="${-f.h}" width="${3 * f.w}" height="${3 * f.h}"><feGaussianBlur stdDeviation="${sigma}"/></filter>
<linearGradient id="wall" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${horizon}"><stop offset="0" stop-color="${tint(p, 0.62)}"/><stop offset="1" stop-color="${tint(p, 0.8)}"/></linearGradient>
<linearGradient id="floor" gradientUnits="userSpaceOnUse" x1="0" y1="${horizon}" x2="0" y2="${f.h}"><stop offset="0" stop-color="${tint(p, 0.7)}"/><stop offset="1" stop-color="${tint(p, 0.58)}"/></linearGradient>
<radialGradient id="spot"><stop offset="0" stop-color="#fff" stop-opacity="0.8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="v" r="0.78"><stop offset="0.5" stop-color="${shade(p, 0.5)}" stop-opacity="0"/><stop offset="1" stop-color="${shade(p, 0.5)}" stop-opacity="${vignette}"/></radialGradient>
</defs><rect width="100%" height="100%" fill="${mainOf(l)}"/><g filter="url(#b)">${shapes}</g>${vignette ? `<rect width="100%" height="100%" fill="url(#v)"/>` : ""}</svg>`;
}

/**
 * On a brand backdrop, a solid color or a composition's canvas the button keeps the brand's color unless it would vanish
 * into it: then it turns black or white, its text the canvas's color. Colors the marketer chose are kept as chosen.
 */
export function buttonOn(l: Layers): Layers["style"] {
  if (l.style.ownButton || (!l.composition && !l.background.canvas && (l.background.look === "scene" || !l.background.backdrop))) return l.style;
  const main = l.composition ? l.background.color : (l.background.canvas ?? mainOf(l));
  return contrast(l.style.cta, main) >= MIN_BUTTON ? l.style : { ...l.style, cta: readableOn(main), ctaText: main };
}
