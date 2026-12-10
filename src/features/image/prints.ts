import "server-only";
import sharp from "sharp";
import type { Card } from "@/features/composer/layers";

/** The canvas the prints are laid out on; the result is cropped to them. */
const W = 1600;
const H = 1500;
/** Where each print sits: the hero in front, up to two more fanned out behind it. */
const FAN = [
  { deg: 0, dx: 0, dy: 0 },
  { deg: -6, dx: -150, dy: 20 },
  { deg: 6, dx: 150, dy: 20 },
];

/**
 * The store's own photos as prints, in the hero's shape from 4:5 up to square (each cropped around what matters in it),
 * with a thin white border, slightly rounded corners and a soft shadow unless left out. One print, the same print turned
 * a little, or up to three fanned like a hand of cards.
 */
export async function prints(photos: Buffer[], card: Card, shadow = true) {
  const shown = photos.slice(0, card === "fan" ? 3 : 1);
  const w = shown.length > 1 ? 600 : 900;
  const { width = 1, height = 1 } = await sharp(photos[0]).metadata();
  const h = Math.round(w * Math.min(Math.max(height / width, 1), 1.25));
  const b = Math.round(w * 0.022);
  const r = Math.round(w * 0.012);
  const cards = await Promise.all(
    shown.map(async (photo, i) => {
      const { deg, dx, dy } = i ? FAN[i] : { ...FAN[0], deg: card === "tilted" ? -3 : 0 };
      const jpg = await sharp(photo)
        .flatten({ background: "#ffffff" })
        .resize(w - 2 * b, h - 2 * b, { fit: "cover", position: sharp.strategy.attention })
        .jpeg({ quality: 90 })
        .toBuffer();
      const [x, y] = [W / 2 + dx - w / 2, H / 2 + dy - h / 2];
      return `<g transform="rotate(${deg} ${x + w / 2} ${y + h / 2})">${shadow ? `<rect x="${x}" y="${y + 26}" width="${w}" height="${h}" rx="${r}" opacity="0.35" filter="url(#s)"/>` : ""}<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#fff"/><image href="data:image/jpeg;base64,${jpg.toString("base64")}" x="${x + b}" y="${y + b}" width="${w - 2 * b}" height="${h - 2 * b}"/></g>`;
    }),
  );
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><filter id="s" filterUnits="userSpaceOnUse" x="${-W}" y="${-H}" width="${3 * W}" height="${3 * H}"><feGaussianBlur stdDeviation="30"/></filter>${cards.toReversed().join("")}</svg>`;
  return sharp(await sharp(Buffer.from(svg)).png().toBuffer())
    .trim({ threshold: 0 })
    .png()
    .toBuffer();
}
