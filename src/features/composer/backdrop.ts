import { contrast, far, luminance, mix, readableOn } from "@/core/color";
import { frameOf, printed, type Backdrop, type Layers } from "./layers";

const tint = (c: string, t: number) => mix(c, "#ffffff", t);
const shade = (c: string, t: number) => mix(c, "#000000", t);
/** Below this contrast the brand's button vanishes into the backdrop. */
const MIN_BUTTON = 2;
/** The deep backdrop's luminance: dark enough for white copy whatever the brand's colors. */
const DEEP = 0.03;
/** Matte paper's color, unless the marketer chose one. */
export const IVORY = "#ebe1cf";

/** What a drawn backdrop is made from: the editor's pickers preview each backdrop from it. */
export type Scheme = Pick<Layers, "composition" | "format"> & {
  background: Pick<Layers["background"], "palette" | "canvas" | "backdrop" | "card" | "look">;
  style: Pick<Layers["style"], "cta">;
  product: Pick<NonNullable<Layers["product"]>, "kind" | "bleed"> | null;
};

/**
 * The brand's colors: its primary, the kit color that differs most from it (so a blend has two colors), and its darkest
 * color taken down to a deep tone. A version made before palettes were kept has its button's color.
 */
function colorsOf(l: Scheme) {
  const p = l.background.palette?.primary ?? l.style.cta;
  const others = [l.background.palette?.accent, l.background.palette?.secondary].filter((c): c is string => !!c);
  const a = others.toSorted((x, y) => far(y, p) - far(x, p))[0] ?? p;
  const darkest = [p, ...others].toSorted((x, y) => luminance(x) - luminance(y))[0];
  // Luminance follows about the 2.2th power of a color's channels.
  return { p, a, d: luminance(darkest) > DEEP ? shade(darkest, 1 - (DEEP / luminance(darkest)) ** (1 / 2.2)) : darkest };
}

/** A composition draws Matte paper, in the marketer's solid color when asked, unless given another; versions made before backdrops have Soft studio. */
const backdropOf = (l: Scheme): Backdrop => (l.composition && l.background.canvas ? "paper" : (l.background.backdrop ?? (l.composition ? "paper" : "studio")));

/** The backdrop's main color: what the copy and the button sit on. */
export function mainOf(l: Scheme) {
  const { p, d } = colorsOf(l);
  return { paper: l.background.canvas ?? IVORY, studio: tint(p, 0.64), glow: shade(p, 0.25), aura: tint(p, 0.9), deep: d, bold: p, spot: d, block: tint(p, 0.86), pedestal: tint(p, 0.76), geo: tint(p, 0.9) }[backdropOf(l)];
}

/**
 * The drawn backdrop as SVG, shared by the renderer and the editor's preview: soft shapes in the palette's colors,
 * blurred, with light where the product stands, and crisp ones (a plinth, an arch). Nothing in it is invented.
 */
export function backdropSvg(l: Scheme) {
  const f = frameOf(l);
  const { p, a, d } = colorsOf(l);
  const b = backdropOf(l);
  const c = mainOf(l);
  const u = Math.min(f.w, f.h);
  const { cx, base, maxW } = f.product;
  const horizon = base - 0.07 * f.h;
  // A photo shown whole covers the crisp shapes but for slivers: those backdrops keep their color and soft light.
  const pictured = l.product?.kind === "card" || printed(l);
  // Where the product's middle is.
  const cy = base - 0.37 * maxW;
  const glow = (fill: string, opacity: number, k = 1) => `<ellipse cx="${cx}" cy="${cy}" rx="${0.56 * maxW * k}" ry="${0.5 * maxW * k}" fill="${fill}" opacity="${opacity}"/>`;
  const blob = (x: number, y: number, r: number, fill: string, opacity = 1) => `<circle cx="${x * f.w}" cy="${y * f.h}" r="${r * u}" fill="${fill}" opacity="${opacity}"/>`;
  const full = (fill: string) => `<rect width="100%" height="100%" fill="${fill}"/>`;
  // The arch's radius; the podium's half width and depth, low enough that the price and button sit below it.
  const [r, plinth, rise] = [0.45 * maxW, 0.5 * maxW, 0.035 * f.h];
  // [blurred, crisp]
  const shapes: Record<Backdrop, [string, string]> = {
    // A sheet of paper curving from wall to floor behind the product, lit in the middle.
    paper: ["", full("url(#pw)") + full("url(#pl)") + full("url(#pv)")],
    // A paper sweep: wall and floor meeting behind the product, a spotlight on it.
    studio: [`<rect x="${-f.w}" y="${-f.h}" width="${3 * f.w}" height="${horizon + f.h}" fill="url(#wall)"/><rect x="${-f.w}" y="${horizon}" width="${3 * f.w}" height="${2 * f.h}" fill="url(#floor)"/><ellipse cx="${cx}" cy="${base - 0.55 * maxW}" rx="${0.82 * maxW}" ry="${0.84 * maxW}" fill="url(#spot)"/>`, ""],
    glow: [glow(tint(p, 0.55), 1, 1.7) + glow(tint(p, 0.85), 1, 1.05), ""],
    aura: [blob(0.9, 0.1, 0.52, tint(p, 0.5)) + blob(0, 0.57, 0.48, tint(a, 0.6), 0.9) + blob(0.83, 0.96, 0.52, tint(p, 0.7)) + glow("#ffffff", 0.8), ""],
    // One dark tone, lifted at the top, with the accent's glow: a primary blended into it turns a red and a green to mud.
    deep: [blob(0.93, 0.09, 0.52, tint(d, 0.15)) + blob(0, 0.65, 0.43, a, 0.45) + glow(tint(d, 0.4), 0.85), ""],
    bold: [glow(tint(p, 0.4), 1, 1.18), ""],
    // A beam from above widening onto the floor, and the pool of light the product stands in.
    spot: [`<path d="M ${cx - 0.1 * f.w} 0 H ${cx + 0.1 * f.w} L ${cx + 0.7 * maxW} ${base} H ${cx - 0.7 * maxW} Z" fill="url(#beam)"/><ellipse cx="${cx}" cy="${base}" rx="${0.62 * maxW}" ry="${0.1 * maxW}" fill="#ffffff" opacity="0.3"/>`, ""],
    // An arch of solid color the product stands in front of, ending at its feet so the button stays on the light ground.
    block: ["", `<path d="M ${cx - r} ${base} V ${base - 1.15 * maxW + r} A ${r} ${r} 0 0 1 ${cx + r} ${base - 1.15 * maxW + r} V ${base} Z" fill="${p}"/>`],
    // A low round podium the product stands on; none under a model running off the bottom.
    pedestal: [
      glow("#ffffff", 0.45, 1.3),
      l.product?.bleed
        ? ""
        : `<path d="M ${cx - plinth} ${base} V ${base + rise} A ${plinth} ${0.16 * plinth} 0 0 0 ${cx + plinth} ${base + rise} V ${base} Z" fill="url(#cyl)"/><ellipse cx="${cx}" cy="${base}" rx="${plinth}" ry="${0.16 * plinth}" fill="${tint(p, 0.55)}"/>`,
    ],
    geo: ["", `<circle cx="${cx}" cy="${cy}" r="${0.5 * maxW}" fill="${tint(p, 0.35)}"/><circle cx="${cx + 0.3 * maxW}" cy="${cy - 0.46 * maxW}" r="${0.2 * maxW}" fill="none" stroke="${a}" stroke-width="${0.022 * u}"/><circle cx="${cx - 0.5 * maxW}" cy="${cy + 0.3 * maxW}" r="${0.07 * maxW}" fill="${d}"/>`],
  };
  const sigma = { paper: 0, studio: 0.028, glow: 0.12, aura: 0.16, deep: 0.16, bold: 0.13, spot: 0.03, block: 0, pedestal: 0.1, geo: 0 }[b] * u;
  // Dark corners would take dark copy on a mid-tone brand color below contrast: there they stay faint.
  const vignette = ({ studio: 0.35, glow: 0.6, bold: readableOn(p) === "#ffffff" ? 0.9 : 0.35 } as Partial<Record<Backdrop, number>>)[b] ?? 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${f.w}" height="${f.h}" viewBox="0 0 ${f.w} ${f.h}"><defs>
<filter id="b" filterUnits="userSpaceOnUse" x="${-f.w}" y="${-f.h}" width="${3 * f.w}" height="${3 * f.h}"><feGaussianBlur stdDeviation="${sigma}"/></filter>
<linearGradient id="wall" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${horizon}"><stop offset="0" stop-color="${tint(p, 0.62)}"/><stop offset="1" stop-color="${tint(p, 0.8)}"/></linearGradient>
<linearGradient id="floor" gradientUnits="userSpaceOnUse" x1="0" y1="${horizon}" x2="0" y2="${f.h}"><stop offset="0" stop-color="${tint(p, 0.7)}"/><stop offset="1" stop-color="${tint(p, 0.58)}"/></linearGradient>
<radialGradient id="spot"><stop offset="0" stop-color="#fff" stop-opacity="0.8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="v" r="0.78"><stop offset="0.5" stop-color="${shade(p, 0.5)}" stop-opacity="0"/><stop offset="1" stop-color="${shade(p, 0.5)}" stop-opacity="${vignette}"/></radialGradient>
<linearGradient id="pw" x2="0" y2="1"><stop offset="0" stop-color="${shade(c, 0.08)}"/><stop offset="0.42" stop-color="${tint(c, 0.3)}"/><stop offset="0.62" stop-color="${c}"/><stop offset="0.72" stop-color="${shade(c, 0.07)}"/><stop offset="0.86" stop-color="${tint(c, 0.12)}"/><stop offset="1" stop-color="${c}"/></linearGradient>
<radialGradient id="pl" r="0.55"><stop offset="0" stop-color="#fff" stop-opacity="0.4"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="pv" r="0.85"><stop offset="0.55" stop-color="${shade(c, 0.4)}" stop-opacity="0"/><stop offset="1" stop-color="${shade(c, 0.4)}" stop-opacity="0.28"/></radialGradient>
<linearGradient id="beam" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${base}"><stop offset="0" stop-color="#fff" stop-opacity="0.03"/><stop offset="1" stop-color="#fff" stop-opacity="0.26"/></linearGradient>
<linearGradient id="cyl"><stop offset="0" stop-color="${tint(p, 0.18)}"/><stop offset="0.45" stop-color="${tint(p, 0.42)}"/><stop offset="1" stop-color="${tint(p, 0.1)}"/></linearGradient>
</defs>${full(c)}${shapes[b][0] && `<g filter="url(#b)">${shapes[b][0]}</g>`}${pictured ? "" : shapes[b][1]}${vignette ? full("url(#v)") : ""}</svg>`;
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
