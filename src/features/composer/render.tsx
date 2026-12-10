import "server-only";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import sharp, { type OverlayOptions } from "sharp";
import { inkFor, lum, luminance } from "@/core/color";
import { plainBackground } from "@/features/image/background";
import { oneInk, tint } from "@/features/image/logo";
import { buttonOn } from "./backdrop";
import { loadFont } from "./fonts";
import { blurOf, copyBlock, FOCUS_SHARP, focusOf, frameOf, inkAreas, printed, productBox, type Box, type Frame, type Layers } from "./layers";
import { Overlay } from "./overlay";

/** Below this contrast with the ink, a pixel behind the copy is a problem (WCAG AA for body text). */
const MIN_CONTRAST = 4.5;
/** Share of problem pixels behind the copy that calls for a wash: a few dark window frames, not a whole busy street. */
const MAX_LOST = 0.05;

const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** A region cut to the frame: a dragged part can hang over an edge. */
function within(b: Box, f: Frame): Box {
  const left = Math.min(Math.max(0, Math.round(b.left)), f.w - 1);
  const top = Math.min(Math.max(0, Math.round(b.top)), f.h - 1);
  return { left, top, width: Math.max(1, Math.min(Math.round(b.width), f.w - left)), height: Math.max(1, Math.min(Math.round(b.height), f.h - top)) };
}

/** Film grain, coarser than the fine grain drawn backdrops have: gray noise at half size, blended soft-light. */
const filmGrain = async (f: Frame, amount: number) =>
  sharp(await sharp({ create: { width: Math.ceil(f.w / 2), height: Math.ceil(f.h / 2), channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 48 * amount } } }).greyscale().png().toBuffer())
    .resize(f.w, f.h)
    .png()
    .toBuffer();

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

/** Layer 2, calculated: a tight contact shadow plus a soft ambient one for a cut-out (only a faint one under a floating cut-out); a soft drop shadow for a card. */
function shadow(kind: "cutout" | "card", b: Box, f: Frame) {
  const cx = b.left + b.width / 2;
  const base = b.top + b.height;
  const shapes =
    kind === "cutout" && f.float
      ? `<ellipse cx="${cx}" cy="${base + b.height * 0.05}" rx="${b.width * 0.46}" ry="${b.height * 0.04}" opacity="0.2" filter="url(#soft)"/>`
      : kind === "cutout"
      ? `<ellipse cx="${cx}" cy="${base - 4}" rx="${b.width * 0.62}" ry="${b.height * 0.07}" opacity="0.32" filter="url(#soft)"/>
         <ellipse cx="${cx}" cy="${base - 2}" rx="${b.width * 0.44}" ry="${b.height * 0.022}" opacity="0.6" filter="url(#tight)"/>`
      : `<rect x="${b.left + 10}" y="${b.top + 28}" width="${b.width - 20}" height="${b.height}" rx="36" opacity="0.35" filter="url(#soft)"/>`;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f.w}" height="${f.h}"><defs><filter id="soft" filterUnits="userSpaceOnUse" x="0" y="0" width="${f.w}" height="${f.h}"><feGaussianBlur stdDeviation="34"/></filter><filter id="tight" filterUnits="userSpaceOnUse" x="0" y="0" width="${f.w}" height="${f.h}"><feGaussianBlur stdDeviation="9"/></filter></defs><g fill="black">${shapes}</g></svg>`,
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
  // The store-photo look (versions made before prints): the photo is the card. A lifestyle photo, blurred, is its own
  // backdrop; a packshot, or its prints, sit on the brand backdrop. Prints carry their own frame and shadow.
  const photo = l.background.look === "photo";
  const prints = printed(l);
  const kind = photo || prints ? "card" : l.product?.kind;
  const bleed = kind === "cutout" && !!l.product?.bleed;
  const productImage = photo ? a.background : a.product;
  const backdrop = photo && (prints || l.product?.kind === "cutout") ? await plainBackground(l) : a.background;
  const scene = await sharp(backdrop).resize(f.w, f.h, { fit: "cover" }).png().toBuffer();
  const size = productImage && (await sharp(productImage).metadata());
  const box = l.product && kind && size ? (l.place?.product ?? l.product.box ?? productBox({ ...l.product, kind }, { width: size.width ?? 1, height: size.height ?? 1 }, l, f)) : null;
  // A framed photo's backdrop becomes atmosphere, a portrait's background goes soft, and a scene blurs beyond the ground the product stands on.
  const sigma = blurOf(l);
  const focus = box && focusOf(l, box);
  const blurred = sigma ? sharp(scene).blur(sigma) : null;
  const plainBg = !blurred
    ? scene
    : focus
      ? await sharp(scene)
          .composite([{ input: await blurred.ensureAlpha().composite([{ input: focusMask(focus, f), blend: "dest-in" }]).png().toBuffer() }])
          .png()
          .toBuffer()
      : await blurred.png().toBuffer();
  // Film grain on the background alone: the product is laid over it, and a store photo that is the background stays as shot.
  const grain = photo ? 0 : (l.background.grain ?? 0);
  const bg = grain ? await sharp(plainBg).composite([{ input: await filmGrain(f, grain), blend: "soft-light" }]).png().toBuffer() : plainBg;
  const c = copyBlock(l);
  const areas = inkAreas(l, f);
  const behind = await lums(bg, within(areas.copy, f));
  const mean = behind.reduce((sum, v) => sum + v, 0) / behind.length;
  const ink = l.style.ink ?? inkFor(mean);
  const inkLum = l.style.ink ? luminance(ink) : Number(ink === "#ffffff");
  const lost = behind.filter((v) => contrast(v, inkLum) < MIN_CONTRAST).length / behind.length;
  const out: OverlayOptions[] = lost > MAX_LOST ? [{ input: scrim(inkLum > 0.5, f, f.layout === "side" ? c.x + c.width : c.bottom) }] : [];

  if (kind && productImage && box && !l.hide?.includes("product")) {
    const img = await sharp(productImage).resize(box.width, box.height).png().toBuffer();
    // A grounded scene already has the product's real shadow.
    if (!l.background.grounded && !bleed && !prints && !l.hide?.includes("shadow")) out.push({ input: shadow(kind, box, f) });
    out.push({ input: kind === "card" && !prints ? await rounded(img, box.width, box.height) : img, left: box.left, top: box.top });
  }

  const { logoH } = areas;
  const logo = a.logo && !l.hide?.includes("logo") && (await sharp(a.logo).resize({ height: logoH, width: Math.round((380 * logoH) / 64), fit: "inside" }).png().toBuffer());
  // The area around the logo decides its color, or its backing.
  const area = within(areas.logo, f);
  // Measured under the wash behind the copy, which reaches up behind the logo.
  const areaLum = await regionLum(out.length ? await sharp(bg).composite(out).png().toBuffer() : bg, area);
  const logoInk = l.style.logoInk ?? inkFor(areaLum);
  const mono = !!logo && (await oneInk(logo));
  const plate = (logo && !mono && (await logoPlate(logo, areaLum))) || null;
  const shown = logo && (mono ? await tint(logo, logoInk) : logo);
  const logoInfo = shown && { src: `data:image/png;base64,${shown.toString("base64")}`, width: (await sharp(shown).metadata()).width ?? 200 };

  // The button, price and badge keep 800 and 600; the headline and description may be set in another weight.
  const [hw, dw] = [l.type?.headline?.weight ?? 800, l.type?.description?.weight ?? 600];
  const [heading, headline, body, description] = await Promise.all([loadFont(l.style.heading, 800), loadFont(l.style.heading, hw), loadFont(l.style.body, 600), loadFont(l.style.body, dw)]);
  const overlay = <Overlay l={{ ...l, style: buttonOn(l) }} f={f} ink={ink} logoInk={logoInk} logo={logoInfo || null} plate={plate} fonts={{ heading: "Heading", body: "Body" }} />;
  const svg = await satori(overlay, {
    width: f.w,
    height: f.h,
    fonts: [
      { name: "Heading", data: heading, weight: 800 },
      ...(hw !== 800 ? [{ name: "Heading", data: headline, weight: hw }] : []),
      { name: "Body", data: body, weight: 600 },
      ...(dw !== 600 ? [{ name: "Body", data: description, weight: dw }] : []),
    ],
  });
  out.push({ input: new Resvg(svg).render().asPng() });
  return { png: await sharp(bg).composite(out).png().toBuffer(), drawn: { ink, logoInk, plate, mono } };
}
