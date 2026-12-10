import type { HTMLAttributes } from "react";
import { copyBlock, headlineSize, offerBadge, type Frame, type Layers, type Part } from "./layers";

/** "Exo2" → ["Exo2", "Exo 2"]: brand fonts are often reported by their CSS name. */
export const fontNames = (family: string) => [...new Set([family, family.replace(/([a-z])([A-Z0-9])/g, "$1 $2").replace(/-/g, " ")])];

interface Props {
  l: Layers;
  f: Frame;
  ink: string;
  logoInk: string;
  logo: { src: string; width?: number; tint?: string } | null;
  plate: string | null;
  /** Font-family names: Satori's registered ones, or the browser's. */
  fonts: { heading: string; body: string };
  /** In the editor: what makes a part draggable. */
  bind?: (part: Part) => HTMLAttributes<HTMLDivElement>;
}

/**
 * Layers 4-6: logo top-left (the top-right corner stays clear for a close button), copy, price and button. The same
 * component draws the PNG (Satori) and the editor's preview (the browser).
 */
export function Overlay({ l, f, ink, logoInk, logo, plate, fonts, bind }: Props) {
  const center = f.align === "center";
  const start = f.layout === "side" || f.align === "start";
  const brand = l.place?.logo ?? { x: f.margin - 8, y: f.logo.top, scale: 1 };
  const logoH = Math.round(f.logo.h * brand.scale);
  const c = copyBlock(l);
  const size = headlineSize(l.copy.headline, f);
  const cta = l.place?.cta;
  const s = cta?.scale ?? 1;
  const h = f.cta.h * s;
  const font = f.cta.font * s;
  const badge = offerBadge(f);
  return (
    <div style={{ width: f.w, height: f.h, display: "flex", position: "relative" }}>
      {!l.hide?.includes("logo") && (
        <div
          {...bind?.("logo")}
          style={{
            position: "absolute",
            left: brand.x,
            top: brand.y,
            display: "flex",
            padding: plate ? `${Math.round(logoH * 0.22)}px ${Math.round(logoH * 0.34)}px` : 0,
            borderRadius: Math.round(logoH * 0.28),
            background: plate ?? "transparent",
          }}
        >
          {logo?.tint ? (
            // The editor's preview of a one-ink logo: its shape in the color it is drawn in (the PNG gets it tinted already).
            <div style={{ display: "flex", position: "relative" }}>
              {/* eslint-disable-next-line jsx-a11y/alt-text -- sizes the tinted shape */}
              <img src={logo.src} style={{ height: logoH, width: "auto", visibility: "hidden" }} />
              <div style={{ position: "absolute", inset: 0, background: logo.tint, maskImage: `url("${logo.src}")`, maskSize: "100% 100%", WebkitMaskImage: `url("${logo.src}")`, WebkitMaskSize: "100% 100%" }} />
            </div>
          ) : logo ? (
            // The style too: the editor's page CSS sets img height to auto, which would show the file at its own size.
            // eslint-disable-next-line jsx-a11y/alt-text -- drawn by Satori, or a preview of that drawing
            <img src={logo.src} width={logo.width} height={logoH} style={{ height: logoH, width: logo.width ?? "auto" }} />
          ) : (
            <span style={{ fontFamily: fonts.heading, fontWeight: 800, fontSize: Math.round(logoH * 0.69), color: logoInk }}>{l.logo.name}</span>
          )}
        </div>
      )}
      <div {...bind?.("copy")} style={{ position: "absolute", left: c.x, top: c.y, width: c.width, display: "flex", flexDirection: "column", alignItems: center ? "center" : undefined, textAlign: center ? "center" : undefined, color: ink }}>
        {l.copy.offer && (
          <div
            style={{
              display: "flex",
              alignSelf: center ? "center" : "flex-start",
              alignItems: "center",
              height: badge.height * c.scale,
              marginBottom: badge.gap * c.scale,
              padding: `0 ${Math.round(badge.font * 0.8) * c.scale}px`,
              borderRadius: badge.height,
              background: l.style.cta,
              color: l.style.ctaText,
              fontFamily: fonts.heading,
              fontWeight: 800,
              fontSize: badge.font * c.scale,
              letterSpacing: Math.round(badge.font * 0.06) * c.scale,
              textTransform: "uppercase",
              whiteSpace: "nowrap",
            }}
          >
            {l.copy.offer}
          </div>
        )}
        <div
          style={{
            fontFamily: fonts.heading,
            fontWeight: 800,
            fontSize: size * c.scale,
            lineHeight: 1,
            letterSpacing: Math.round(-size / 42) * c.scale,
            whiteSpace: "pre-wrap",
            textWrap: "balance",
          }}
        >
          {l.copy.headline}
        </div>
        {l.copy.description && !f.headlineOnly && (
          <div
            style={{
              fontFamily: fonts.body,
              fontWeight: 600,
              fontSize: f.body * c.scale,
              lineHeight: 1.24,
              marginTop: Math.round(f.body * 0.67) * c.scale,
              opacity: 0.86,
              textWrap: "balance",
            }}
          >
            {l.copy.description}
          </div>
        )}
      </div>
      <div
        {...bind?.("cta")}
        style={{
          position: "absolute",
          left: cta?.x ?? (start ? f.margin : 0),
          top: cta?.y ?? f.cta.top,
          width: cta ? undefined : start ? f.textW : f.w,
          display: "flex",
          flexDirection: f.cta.row ? "row" : "column",
          alignItems: "center",
          justifyContent: start || cta ? "flex-start" : "center",
          gap: f.cta.row ? Math.round(h * 0.3) : 26 * s,
        }}
      >
        {l.price && !l.hide?.includes("price") && (
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: Math.round(font * 0.35),
              padding: `${Math.round(font * 0.22)}px ${Math.round(font * 0.56)}px`,
              borderRadius: Math.round(h * 0.35),
              background: "rgba(255,255,255,0.92)",
              color: "#141414",
            }}
          >
            <span style={{ fontFamily: fonts.heading, fontWeight: 800, fontSize: Math.round(font * 1.04) }}>{l.price.now}</span>
            {l.price.was && (
              <span style={{ fontFamily: fonts.body, fontWeight: 600, fontSize: Math.round(font * 0.7), textDecoration: "line-through", opacity: 0.55 }}>{l.price.was}</span>
            )}
          </div>
        )}
        <div
          style={{
            display: "flex",
            height: h,
            padding: `0 ${Math.round(h * 0.72)}px`,
            alignItems: "center",
            borderRadius: h / 2,
            background: l.style.cta,
            color: l.style.ctaText,
            fontFamily: fonts.heading,
            fontWeight: 800,
            fontSize: font,
            boxShadow: l.hide?.includes("shadow") ? "none" : "0 10px 30px rgba(0,0,0,0.18)",
          }}
        >
          {l.copy.cta}
        </div>
      </div>
    </div>
  );
}
