import "server-only";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import sharp, { type OverlayOptions } from "sharp";
import { luminance } from "@/core/color";
import { plainBackground } from "@/features/image/background";
import { loadFont } from "./fonts";
import { curve, GRADES, gradeAt, PRODUCT_GRADE, saturate, type Grade } from "./grade";
import { blurOf, copyBlock, FOCUS_SHARP, focusOf, frameOf, productBox, type Box, type Frame, type Layers } from "./layers";
import { Overlay } from "./overlay";

/** Film grain: the spread of the noise laid over the photo (soft light, around mid grey). */
const GRAIN = 12;

/** A grade on raw pixels, as the editor's SVG filter applies it: saturation, then each channel's curve. Alpha is kept. */
async function graded(img: Buffer, grade: Grade, k = 1) {
  const g = gradeAt(grade, k);
  const m = saturate(g.saturation);
  const luts = [g.r, g.g, g.b].map((points) => Uint8Array.from({ length: 256 }, (_, v) => Math.round(curve(points, v / 255) * 255)));
  const { data, info } = await sharp(img).raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += info.channels) {
    const [r, gr, b] = [data[i], data[i + 1], data[i + 2]];
    for (let c = 0; c < 3; c++) data[i + c] = luts[c][Math.min(255, Math.max(0, Math.round(m[c][0] * r + m[c][1] * gr + m[c][2] * b)))];
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).png().toBuffer();
}

/** Darker corners, as the editor's CSS radial gradient draws them. */
const vignette = (v: number, f: Frame) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f.w}" height="${f.h}"><defs><radialGradient id="v" r="0.7071"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${v}"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#v)"/></svg>`,
  );

/** Below this contrast with the ink, a pixel behind the copy is a problem (WCAG AA for body text). */
const MIN_CONTRAST = 4.5;
/** Share of problem pixels behind the copy that calls for a wash: a few dark window frames, not a whole busy street. */
const MAX_LOST = 0.05;

const channel = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const lum = (r: number, g: number, b: number) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** A region cut to the frame: a dragged part can hang over an edge. */
function within(b: Box, f: Frame): Box {
  const left = Math.min(Math.max(0, Math.round(b.left)), f.w - 1);
  const top = Math.min(Math.max(0, Math.round(b.top)), f.h - 1);
  return { left, top, width: Math.max(1, Math.min(Math.round(b.width), f.w - left)), height: Math.max(1, Math.min(Math.round(b.height), f.h - top)) };
}

/** Average luminance of the background where something will be drawn on it. */
async function regionLum(img: Buffer, box: Box) {
  // stats() reads the whole image whatever extract() says: cut the region out first.
  const { channels: c } = await sharp(await sharp(img).extract(box).toBuffer()).stats();
  return lum(c[0].mean, c[1].mean, c[2].mean);
}

/**
 * Backing for the logo when much of it would vanish into the scene: the share of its opaque pixels with low contrast
 * against the background behind it (an average would hide a dark wordmark next to light accents).
 */
async function logoPlate(png: Buffer, behind: number) {
  const { data } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let opaque = 0;
  let lost = 0;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4)
    if (data[i + 3] > 200) {
      const l = lum(data[i], data[i + 1], data[i + 2]);
      opaque++;
      sum += l;
      if (contrast(l, behind) < 2) lost++;
    }
  if (!opaque || lost / opaque < 0.3) return null;
  return sum / opaque < 0.4 ? "rgba(255,255,255,0.92)" : "rgba(25,25,25,0.85)";
}

/** Luminance of every pixel behind the copy (at quarter size): an average hides a busy patch the text runs over. */
async function lums(img: Buffer, box: Box) {
  const { data, info } = await sharp(img).extract(box).resize({ width: Math.round(box.width / 4) }).raw().toBuffer({ resolveWithObject: true });
  const out: number[] = [];
  for (let i = 0; i < data.length; i += info.channels) out.push(lum(data[i], data[i + 1], data[i + 2]));
  return out;
}

/** Layer 2, calculated: a tight contact shadow plus a soft ambient one for a cut-out; a soft drop shadow for a card. */
function shadow(kind: "cutout" | "card", b: Box, f: Frame) {
  const cx = b.left + b.width / 2;
  const base = b.top + b.height;
  const shapes =
    kind === "cutout"
      ? `<ellipse cx="${cx}" cy="${base - 4}" rx="${b.width * 0.62}" ry="${b.height * 0.07}" opacity="0.32" filter="url(#soft)"/>
         <ellipse cx="${cx}" cy="${base - 2}" rx="${b.width * 0.44}" ry="${b.height * 0.022}" opacity="0.6" filter="url(#tight)"/>`
      : `<rect x="${b.left + 10}" y="${b.top + 28}" width="${b.width - 20}" height="${b.height}" rx="36" opacity="0.35" filter="url(#soft)"/>`;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f.w}" height="${f.h}"><defs><filter id="soft"><feGaussianBlur stdDeviation="34"/></filter><filter id="tight"><feGaussianBlur stdDeviation="9"/></filter></defs><g fill="black">${shapes}</g></svg>`,
  );
}

/** Where the blurred copy of the scene shows: transparent around the focus, opaque beyond it (the editor draws the same gradient in CSS). */
const focusMask = ({ cx, cy, rx, ry }: NonNullable<ReturnType<typeof focusOf>>, f: Frame) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f.w}" height="${f.h}"><defs><radialGradient id="g" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${rx}" gradientTransform="translate(${cx} ${cy}) scale(1 ${ry / rx}) translate(${-cx} ${-cy})"><stop offset="${FOCUS_SHARP}" stop-opacity="0"/><stop offset="1" stop-opacity="1"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`,
  );

const rounded = (png: Buffer, w: number, h: number) =>
  sharp(png)
    .composite([{ input: Buffer.from(`<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="36" fill="#fff"/></svg>`), blend: "dest-in" }])
    .png()
    .toBuffer();

/** A wash behind the copy, even to its end (its last line, or its right edge beside the product), then fading out. */
const scrim = (dark: boolean, f: Frame, end: number) => {
  const c = dark ? "#000" : "#fff";
  const side = f.layout === "side";
  const [fade, size] = side ? [120, f.w] : [240, f.h];
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f.w}" height="${f.h}"><defs><linearGradient id="s" x1="0" y1="0" x2="${side ? 1 : 0}" y2="${side ? 0 : 1}"><stop offset="0" stop-color="${c}" stop-opacity="0.66"/><stop offset="${end / size}" stop-color="${c}" stop-opacity="0.5"/><stop offset="${(end + fade) / size}" stop-color="${c}" stop-opacity="0"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#s)"/></svg>`,
  );
};

/**
 * The only renderer: the preview and the downloaded PNG are this output. Layers back to front: background, shadow,
 * product (original pixels), then logo, copy and button drawn by Satori, all placed by the format's frame. Text color
 * and the logo's backing are chosen from the actual background pixels behind them, unless the marketer chose a color.
 */
export async function render(l: Layers, a: { background: Buffer; product: Buffer | null; logo: Buffer | null }) {
  const f = frameOf(l);
  // The store-photo look: the photo is the card. A lifestyle photo, blurred, is its own backdrop; a packshot sits on the brand color.
  const photo = l.background.look === "photo";
  const kind = photo ? "card" : l.product?.kind;
  const bleed = kind === "cutout" && !!l.product?.bleed;
  const productImage = photo ? a.background : a.product;
  const backdrop = photo && l.product?.kind === "cutout" ? await plainBackground(l.background.color, f) : a.background;
  const scene = await sharp(backdrop).resize(f.w, f.h, { fit: "cover" }).png().toBuffer();
  const size = productImage && (await sharp(productImage).metadata());
  const box = l.product && kind && size ? (l.place?.product ?? l.product.box ?? productBox({ ...l.product, kind }, { width: size.width ?? 1, height: size.height ?? 1 }, l.copy, f)) : null;
  // A framed photo's backdrop becomes atmosphere, a portrait's background goes soft, and a scene blurs beyond the ground the product stands on.
  const sigma = blurOf(l);
  const focus = box && focusOf(l, box);
  const blurred = sigma ? sharp(scene).blur(sigma) : null;
  const softened = !blurred
    ? scene
    : focus
      ? await sharp(scene)
          .composite([{ input: await blurred.ensureAlpha().composite([{ input: focusMask(focus, f), blend: "dest-in" }]).png().toBuffer() }])
          .png()
          .toBuffer()
      : await blurred.png().toBuffer();
  // An AI scene's grade: the whole photo, the product at a lower strength, then grain over both, all under the text.
  const grade = l.background.look === "scene" ? l.background.grade : undefined;
  const bg = grade ? await sharp(await graded(softened, grade)).composite([{ input: vignette(GRADES[grade].vignette, f) }]).png().toBuffer() : softened;
  const c = copyBlock(l);
  const behind = await lums(bg, within({ left: c.x, top: c.y - 20, width: c.width, height: c.bottom - c.y + 40 }, f));
  const mean = behind.reduce((sum, v) => sum + v, 0) / behind.length;
  const inkLum = l.style.ink ? luminance(l.style.ink) : contrast(mean, 1) > contrast(mean, 0) ? 1 : 0;
  const ink = l.style.ink ?? (inkLum ? "#ffffff" : "#141414");
  const lost = behind.filter((v) => contrast(v, inkLum) < MIN_CONTRAST).length / behind.length;
  const out: OverlayOptions[] = lost > MAX_LOST ? [{ input: scrim(inkLum > 0.5, f, f.layout === "side" ? c.x + c.width : c.bottom) }] : [];

  if (kind && productImage && box) {
    const sized = await sharp(productImage).resize(box.width, box.height).png().toBuffer();
    const img = grade ? await graded(sized, grade, PRODUCT_GRADE) : sized;
    // A grounded scene already has the product's real shadow.
    if (!l.background.grounded && !bleed) out.push({ input: shadow(kind, box, f) });
    out.push({ input: kind === "card" ? await rounded(img, box.width, box.height) : img, left: box.left, top: box.top });
  }
  if (grade)
    out.push({
      input: await sharp({ create: { width: f.w, height: f.h, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: GRAIN } } })
        .greyscale()
        .png()
        .toBuffer(),
      blend: "soft-light",
    });

  const brand = l.place?.logo ?? { x: f.margin - 8, y: f.logo.top, scale: 1 };
  const logoH = Math.round(f.logo.h * brand.scale);
  const logo = a.logo && (await sharp(a.logo).resize({ height: logoH, width: Math.round((380 * logoH) / 64), fit: "inside" }).png().toBuffer());
  const logoInfo = logo && { src: `data:image/png;base64,${logo.toString("base64")}`, width: (await sharp(logo).metadata()).width ?? 200 };
  // The area around the logo decides its backing.
  const area = within({ left: brand.x - 16, top: brand.y - 16, width: (440 * logoH) / 64, height: logoH + 46 }, f);
  const areaLum = await regionLum(bg, area);
  const plate = (logo && (await logoPlate(logo, areaLum))) || null;
  const logoInk = l.style.logoInk ?? (contrast(areaLum, 1) > contrast(areaLum, 0) ? "#ffffff" : "#141414");

  const [heading, body] = await Promise.all([loadFont(l.style.heading, 800), loadFont(l.style.body, 600)]);
  const overlay = <Overlay l={l} f={f} ink={ink} logoInk={logoInk} logo={logoInfo || null} plate={plate} fonts={{ heading: "Heading", body: "Body" }} />;
  const svg = await satori(overlay, {
    width: f.w,
    height: f.h,
    fonts: [
      { name: "Heading", data: heading, weight: 800 },
      { name: "Body", data: body, weight: 600 },
    ],
  });
  out.push({ input: new Resvg(svg).render().asPng() });
  return { png: await sharp(bg).composite(out).png().toBuffer(), drawn: { ink, logoInk, plate } };
}
