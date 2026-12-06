/** 9:16 canvas geometry. Everything that matters is placed in code, so the platform UI can never cover it. */
export const CANVAS = { w: 1080, h: 1920 } as const;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Union of the Reels, TikTok and Stories overlays: top bar, bottom caption + buttons, right action rail. */
export const UNSAFE: Record<string, Box> = {
  top: { x: 0, y: 0, w: 1080, h: 250 },
  bottom: { x: 0, y: 1250, w: 1080, h: 670 },
  rail: { x: 940, y: 0, w: 140, h: 1920 },
};

/** Fixed slots inside the safe area. The product slot is where the real product photo is placed before the model runs. */
export const SLOTS = {
  logo: { x: 60, y: 266, w: 420, h: 76 },
  badge: { x: 560, y: 266, w: 360, h: 76 },
  headline: { x: 60, y: 362, w: 860, h: 238 },
  product: { x: 60, y: 620, w: 860, h: 500 },
  cta: { x: 60, y: 1140, w: 860, h: 96 },
} satisfies Record<string, Box>;

export const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Names of boxes that touch any platform overlay. Must be empty for every ad we ship. */
export const unsafeBoxes = (boxes: Record<string, Box>) =>
  Object.entries(boxes)
    .filter(([, box]) => Object.values(UNSAFE).some((u) => overlaps(box, u)))
    .map(([name]) => name);
