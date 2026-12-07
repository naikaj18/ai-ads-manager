/**
 * Color grades, applied in code over an AI scene before the text goes on: the same numbers drive the PNG and the
 * layout editor's SVG filter. Each is a saturation, then a tone curve per channel (5 points from shadows to
 * highlights, like feFuncR type="table"), and a vignette.
 */
export const GRADE_NAMES = ["natural", "golden", "teal", "moody", "airy"] as const;
export type Grade = (typeof GRADE_NAMES)[number];

interface Recipe {
  label: string;
  hint: string;
  saturation: number;
  r: number[];
  g: number[];
  b: number[];
  /** Darkening at the corners, 0-1. */
  vignette: number;
}

const LINE = [0, 0.25, 0.5, 0.75, 1];

export const GRADES: Record<Grade, Recipe> = {
  natural: { label: "Natural", hint: "True to life", saturation: 1, r: LINE, g: LINE, b: LINE, vignette: 0.12 },
  golden: { label: "Golden hour", hint: "Warm and cozy", saturation: 1.06, r: [0.02, 0.28, 0.55, 0.79, 1], g: [0.01, 0.25, 0.5, 0.75, 0.98], b: [0, 0.2, 0.43, 0.68, 0.9], vignette: 0.2 },
  teal: { label: "Teal & orange", hint: "Cinematic and bold", saturation: 1.1, r: [0, 0.18, 0.5, 0.81, 1], g: [0.02, 0.24, 0.5, 0.75, 0.97], b: [0.07, 0.31, 0.5, 0.68, 0.88], vignette: 0.3 },
  moody: { label: "Moody", hint: "Dark and dramatic", saturation: 0.85, r: [0, 0.15, 0.41, 0.72, 0.96], g: [0, 0.16, 0.42, 0.72, 0.96], b: [0.03, 0.19, 0.44, 0.72, 0.94], vignette: 0.45 },
  airy: { label: "Bright & airy", hint: "Light and soft", saturation: 0.92, r: [0.08, 0.33, 0.59, 0.82, 1], g: [0.08, 0.33, 0.58, 0.82, 1], b: [0.08, 0.32, 0.56, 0.8, 0.98], vignette: 0 },
};

/** On the product the grade runs at this strength: the customer still sees the color they will receive. */
export const PRODUCT_GRADE = 0.35;

/** A grade at a strength (1 full, 0 none): its curves and saturation moved that far from no change. */
export function gradeAt(grade: Grade, k = 1) {
  const g = GRADES[grade];
  const mix = (curve: number[]) => curve.map((v, i) => LINE[i] + k * (v - LINE[i]));
  return { saturation: 1 + k * (g.saturation - 1), r: mix(g.r), g: mix(g.g), b: mix(g.b), vignette: g.vignette };
}

/** The saturation matrix of SVG's feColorMatrix type="saturate", as rows of r, g, b. */
export const saturate = (s: number) => [
  [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s],
  [0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s],
  [0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s],
];

/** A tone curve at v (0-1), interpolated as feFuncR type="table" does. */
export function curve(points: number[], v: number) {
  const x = Math.min(1, Math.max(0, v)) * (points.length - 1);
  const i = Math.min(Math.floor(x), points.length - 2);
  return points[i] + (x - i) * (points[i + 1] - points[i]);
}
