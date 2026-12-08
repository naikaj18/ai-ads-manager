import type { Angle } from "@/features/brief";
import type { Backdrop, Card, Format, Layers, Look } from "@/features/composer/layers";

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
  card?: Card;
  /** A brand ad has no product to show. */
  hasProduct: boolean;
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
export const busy = (ad: AdView) => ["queued", "generating"].includes(ad.versions.at(-1)?.status ?? "");
