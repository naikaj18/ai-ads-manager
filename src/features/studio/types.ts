import type { Angle } from "@/features/brief";
import type { Grade } from "@/features/composer/grade";
import type { Format, Layers, Look } from "@/features/composer/layers";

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
  /** An AI scene's color grade; natural on versions made before grades. */
  grade: Grade;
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
