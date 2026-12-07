import "server-only";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import sharp, { type OverlayOptions } from "sharp";
import { plainBackground } from "@/features/image/background";
import { loadFont } from "./fonts";
import { frameOf, headlineSize, productBox, textBottom, type Box, type Frame, type Layers } from "./layers";

/** Below this contrast with the ink, a pixel behind the copy is a problem (WCAG AA for body text). */
const MIN_CONTRAST = 4.5;
/** Share of problem pixels behind the copy that calls for a wash: a few dark window frames, not a whole busy street. */
const MAX_LOST = 0.05;

const channel = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const lum = (r: number, g: number, b: number) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Where the logo sits (left, top) and the area around it that decides its backing. */
const logoArea = (f: Frame) => ({ left: f.margin - 24, top: f.logo.top - 16, width: Math.round((440 * f.logo.h) / 64), height: f.logo.h + 46 });

/** Average luminance of the background where something will be drawn on it. */
async function regionLum(img: Buffer, box: Box) {
  const { channels: c } = await sharp(img).extract(box).stats();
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

const rounded = (png: Buffer, w: number, h: number) =>
  sharp(png)
    .composite([{ input: Buffer.from(`<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="36" fill="#fff"/></svg>`), blend: "dest-in" }])
    .png()
    .toBuffer();

/** A wash behind the copy, even to its end (its last line, or its right edge beside the product), then fading out. */
const scrim = (dark: boolean, f: Frame, bottom: number) => {
  const c = dark ? "#000" : "#fff";
  const side = f.layout === "side";
  const [end, fade, size] = side ? [f.margin + f.textW, 120, f.w] : [bottom, 240, f.h];
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f.w}" height="${f.h}"><defs><linearGradient id="s" x1="0" y1="0" x2="${side ? 1 : 0}" y2="${side ? 0 : 1}"><stop offset="0" stop-color="${c}" stop-opacity="0.66"/><stop offset="${end / size}" stop-color="${c}" stop-opacity="0.5"/><stop offset="${(end + fade) / size}" stop-color="${c}" stop-opacity="0"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#s)"/></svg>`,
  );
};

/**
 * The only renderer: the preview and the downloaded PNG are this output. Layers back to front: background, shadow,
 * product (original pixels), then logo, copy and button drawn by Satori, all placed by the format's frame. Text color
 * and the logo's backing are chosen from the actual background pixels behind them.
 */
export async function render(l: Layers, a: { background: Buffer; product: Buffer | null; logo: Buffer | null }): Promise<Buffer> {
  const f = frameOf(l);
  // The store-photo look: the photo is the card. A lifestyle photo, blurred, is its own backdrop; a packshot sits on the brand color.
  const photo = l.background.look === "photo";
  const kind = photo ? "card" : l.product?.kind;
  const productImage = photo ? a.background : a.product;
  const backdrop = photo && l.product?.kind === "cutout" ? await plainBackground(l.background.color, f) : a.background;
  const cover = sharp(backdrop).resize(f.w, f.h, { fit: "cover" });
  // A framed photo brings its own backdrop: blurred, the scene becomes atmosphere instead of a second photo competing with it.
  const bg = await (kind === "card" ? cover.blur(24) : cover).png().toBuffer();
  const bottom = textBottom(l.copy, f);
  const behind = await lums(bg, { left: f.margin, top: f.textTop - 20, width: f.textW, height: bottom - f.textTop + 40 });
  const mean = behind.reduce((sum, v) => sum + v, 0) / behind.length;
  const light = contrast(mean, 1) > contrast(mean, 0);
  const lost = behind.filter((v) => contrast(v, light ? 1 : 0) < MIN_CONTRAST).length / behind.length;
  const out: OverlayOptions[] = lost > MAX_LOST ? [{ input: scrim(light, f, bottom) }] : [];

  if (l.product && kind && productImage) {
    const { width = 1, height = 1 } = await sharp(productImage).metadata();
    const box = l.product.box ?? productBox({ ...l.product, kind }, { width, height }, l.copy, f);
    const img = await sharp(productImage).resize(box.width, box.height).png().toBuffer();
    // A grounded scene already has the product's real shadow.
    if (!l.background.grounded) out.push({ input: shadow(kind, box, f) });
    out.push({ input: kind === "card" ? await rounded(img, box.width, box.height) : img, left: box.left, top: box.top });
  }

  const logo = a.logo && (await sharp(a.logo).resize({ height: f.logo.h, width: Math.round((380 * f.logo.h) / 64), fit: "inside" }).png().toBuffer());
  const logoInfo = logo && { src: `data:image/png;base64,${logo.toString("base64")}`, width: (await sharp(logo).metadata()).width ?? 200 };
  const plate = logo && (await logoPlate(logo, await regionLum(bg, logoArea(f))));

  const [heading, body] = await Promise.all([loadFont(l.style.heading, 800), loadFont(l.style.body, 600)]);
  const svg = await satori(<Overlay l={l} f={f} ink={light ? "#ffffff" : "#141414"} logo={logoInfo || null} plate={plate || null} />, {
    width: f.w,
    height: f.h,
    fonts: [
      { name: "Heading", data: heading, weight: 800 },
      { name: "Body", data: body, weight: 600 },
    ],
  });
  out.push({ input: new Resvg(svg).render().asPng() });
  return sharp(bg).composite(out).png().toBuffer();
}

interface OverlayProps {
  l: Layers;
  f: Frame;
  ink: string;
  logo: { src: string; width: number } | null;
  plate: string | null;
}

/** Layers 4-6: logo top-left (the top-right corner stays clear for a close button), copy, price and button. */
function Overlay({ l, f, ink, logo, plate }: OverlayProps) {
  const size = headlineSize(l.copy.headline, f);
  const side = f.layout === "side";
  return (
    <div style={{ width: f.w, height: f.h, display: "flex", position: "relative" }}>
      <div
        style={{
          position: "absolute",
          left: f.margin - 8,
          top: f.logo.top,
          display: "flex",
          padding: plate ? "14px 22px" : 0,
          borderRadius: 18,
          background: plate ?? "transparent",
        }}
      >
        {logo ? (
          // eslint-disable-next-line jsx-a11y/alt-text -- rendered to PNG by Satori, not HTML
          <img src={logo.src} width={logo.width} height={f.logo.h} />
        ) : (
          <span style={{ fontFamily: "Heading", fontSize: Math.round(f.logo.h * 0.69), color: ink }}>{l.logo.name}</span>
        )}
      </div>
      <div style={{ position: "absolute", left: f.margin, top: f.textTop, width: f.textW, display: "flex", flexDirection: "column", color: ink }}>
        <div style={{ fontFamily: "Heading", fontSize: size, lineHeight: 1, letterSpacing: Math.round(-size / 42), whiteSpace: "pre-wrap", textWrap: "balance" }}>
          {l.copy.headline}
        </div>
        {l.copy.description && (
          <div style={{ fontFamily: "Body", fontSize: f.body, lineHeight: 1.24, marginTop: Math.round(f.body * 0.67), opacity: 0.86, textWrap: "balance" }}>{l.copy.description}</div>
        )}
      </div>
      <div
        style={{
          position: "absolute",
          left: side ? f.margin : 0,
          top: f.cta.top,
          width: side ? f.textW : f.w,
          display: "flex",
          flexDirection: f.cta.row ? "row" : "column",
          alignItems: "center",
          justifyContent: side ? "flex-start" : "center",
          gap: f.cta.row ? Math.round(f.cta.h * 0.3) : 26,
        }}
      >
        {l.price && (
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: Math.round(f.cta.font * 0.35),
              padding: `${Math.round(f.cta.font * 0.22)}px ${Math.round(f.cta.font * 0.56)}px`,
              borderRadius: Math.round(f.cta.h * 0.35),
              background: "rgba(255,255,255,0.92)",
              color: "#141414",
            }}
          >
            <span style={{ fontFamily: "Heading", fontSize: Math.round(f.cta.font * 1.04) }}>{l.price.now}</span>
            {l.price.was && <span style={{ fontFamily: "Body", fontSize: Math.round(f.cta.font * 0.7), textDecoration: "line-through", opacity: 0.55 }}>{l.price.was}</span>}
          </div>
        )}
        <div
          style={{
            display: "flex",
            height: f.cta.h,
            padding: `0 ${Math.round(f.cta.h * 0.72)}px`,
            alignItems: "center",
            borderRadius: f.cta.h / 2,
            background: l.style.cta,
            color: l.style.ctaText,
            fontFamily: "Heading",
            fontSize: f.cta.font,
            boxShadow: "0 10px 30px rgba(0,0,0,0.18)",
          }}
        >
          {l.copy.cta}
        </div>
      </div>
    </div>
  );
}
