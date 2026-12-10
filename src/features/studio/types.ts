import type { Angle } from "@/features/brief";
import type { Scheme } from "@/features/composer/backdrop";
import { COMPOSITIONS, type Backdrop, type Card, type Composition, type Format, type Layers, type Look, type Tones } from "@/features/composer/layers";

export interface VersionView {
  id: string;
  n: number;
  status: string;
  url: string | null;
  downloadUrl: string | null;
  approved: boolean;
  changes: string[];
  feedback: string[];
  copy: Layers["copy"];
  price: Layers["price"];
  look: Look;
  backdrop?: Backdrop;
  tones?: Tones;
  /** Its drawn backdrop's makings, to preview the others. */
  scheme: Scheme;
  card?: Card;
  composition?: Composition;
  /** A brand ad has no product to show. */
  hasProduct: boolean;
  /** The store photo it shows, when known. */
  photo: string | null;
  format: Format;
  issues: string[];
  /** Why it failed, or what fell back while making it (the logo, the AI scene). */
  error: string | null;
}

export interface AdView {
  id: string;
  angle: Angle;
  /** Oldest first. */
  versions: VersionView[];
}

/** The version the gallery shows: the approved one, else the newest finished one. */
export const shown = (ad: AdView) => ad.versions.find((v) => v.approved) ?? ad.versions.findLast((v) => v.status === "ready") ?? null;
/** What the studio calls an ad: its composition, or for an ad made before compositions its angle. */
export function nameOf(ad: AdView) {
  const c = (shown(ad) ?? ad.versions.at(-1))?.composition;
  return c ? COMPOSITIONS[c] : { label: ad.angle.name, hint: ad.angle.tagline };
}
export const busy = (ad: AdView) => ["queued", "generating"].includes(ad.versions.at(-1)?.status ?? "");
