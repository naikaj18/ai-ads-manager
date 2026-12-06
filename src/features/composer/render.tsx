import "server-only";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import sharp from "sharp";
import { CANVAS, SLOTS, type Box } from "@/core/safe-zones";
import { loadFont } from "./fonts";
import { headlineSize, type Layout } from "./layout";

const LOGO_H = 52;
const rgba = (hex: string, a: number) =>
  `rgba(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}, ${a})`;
const at = (b: Box) => ({ position: "absolute", left: b.x, top: b.y, width: b.w, height: b.h, display: "flex" }) as const;

interface Logo {
  src: string;
  width: number;
}

/** The only renderer: the preview the marketer sees and the PNG they download are this exact output. */
export async function render(layout: Layout, scene: Buffer, logoPng: Buffer | null): Promise<Buffer> {
  const [heading, body, logo] = await Promise.all([
    loadFont(layout.fonts.heading, 800),
    loadFont(layout.fonts.body, 600),
    logoPng ? toLogo(logoPng) : null,
  ]);
  const svg = await satori(<Overlay layout={layout} logo={logo} />, {
    width: CANVAS.w,
    height: CANVAS.h,
    fonts: [
      { name: "Heading", data: heading, weight: 800 },
      { name: "Body", data: body, weight: 600 },
    ],
  });
  const overlay = new Resvg(svg).render().asPng();
  return sharp(scene).resize(CANVAS.w, CANVAS.h, { fit: "cover" }).composite([{ input: overlay }]).png().toBuffer();
}

async function toLogo(png: Buffer): Promise<Logo> {
  const { width = 1, height = 1 } = await sharp(png).metadata();
  return { src: `data:image/png;base64,${png.toString("base64")}`, width: Math.min(360, Math.round((width * LOGO_H) / height)) };
}

function Overlay({ layout: l, logo }: { layout: Layout; logo: Logo | null }) {
  const { panel, text, cta, ctaText } = l.colors;
  const chip = { display: "flex", alignItems: "center", borderRadius: 24, background: rgba(panel, 0.92) } as const;
  return (
    <div style={{ width: CANVAS.w, height: CANVAS.h, display: "flex", position: "relative" }}>
      <div style={{ ...at(SLOTS.logo), alignItems: "center" }}>
        <div style={{ ...chip, height: SLOTS.logo.h, padding: "0 24px", background: rgba(l.colors.logoPanel, 0.92) }}>
          {logo ? (
            // eslint-disable-next-line jsx-a11y/alt-text -- rendered to PNG by Satori, not HTML
            <img src={logo.src} width={logo.width} height={LOGO_H} style={{ objectFit: "contain" }} />
          ) : (
            <span style={{ fontFamily: "Heading", fontSize: 40, color: text }}>{l.brandName}</span>
          )}
        </div>
      </div>
      {l.badge && (
        <div style={{ ...at(SLOTS.badge), justifyContent: "flex-end", alignItems: "center" }}>
          <div style={{ ...chip, height: SLOTS.badge.h, padding: "0 26px", gap: 14, background: cta, color: ctaText }}>
            <span style={{ fontFamily: "Heading", fontSize: 44 }}>{l.badge.price}</span>
            {l.badge.was && (
              <span style={{ fontFamily: "Body", fontSize: 30, textDecoration: "line-through", opacity: 0.75 }}>{l.badge.was}</span>
            )}
          </div>
        </div>
      )}
      <div style={{ ...at(SLOTS.headline), alignItems: "flex-start" }}>
        <div
          style={{
            ...chip,
            borderRadius: 32,
            padding: "24px 30px",
            color: text,
            fontFamily: "Heading",
            fontSize: headlineSize(l.headline),
            lineHeight: 1.04,
            letterSpacing: -1.5,
          }}
        >
          {l.headline}
        </div>
      </div>
      <div style={{ ...at(SLOTS.cta), justifyContent: "center", alignItems: "center" }}>
        <div style={{ ...chip, height: 92, padding: "0 64px", borderRadius: 46, background: cta, color: ctaText, fontFamily: "Body", fontSize: 40 }}>
          {l.cta}
        </div>
      </div>
    </div>
  );
}
