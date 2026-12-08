/** Decorative artwork is placed only in the negative space of the editorial. */
export const editorialEngravings = [
  { name: "sailboat", ratio: 1576 / 1924, x: .18, y: .29, scale: 1.15, opacity: .19 },
  { name: "sun", ratio: 850 / 834, x: .82, y: .10, scale: .9, opacity: .18 },
  { name: "palm", ratio: 461 / 850, x: .08, y: .37, scale: 1.15, opacity: .15 },
  { name: "beach-chairs", ratio: 850 / 686, x: .87, y: .40, scale: 1.08, opacity: .16 },
  { name: "wave", ratio: 850 / 491, x: .08, y: .51, scale: 1.15, opacity: .19 },
  { name: "shell", ratio: 850 / 824, x: .82, y: .57, scale: .85, opacity: .17 },
  { name: "fish", ratio: 850 / 269, x: .85, y: .69, scale: 1, opacity: .16 },
  { name: "oars", ratio: 850 / 392, x: .20, y: .76, scale: 1, opacity: .15 },
  { name: "crab", ratio: 850 / 511, x: .10, y: .89, scale: .95, opacity: .16 },
  { name: "coconut", ratio: 685 / 850, x: .88, y: .94, scale: .95, opacity: .15 },
] as const;

export type EngravingRect = { x: number; y: number; width: number; height: number };

function intersects(a: EngravingRect, b: EngravingRect, gap: number) {
  return a.x < b.x + b.width + gap && a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;
}

export function placeEditorialEngravings(width: number, height: number, content: EngravingRect[]) {
  const mobile = width < 768;
  const base = mobile ? Math.min(104, width * .22) : Math.min(184, width * .145);
  const edge = mobile ? 8 : 18;
  const contentGap = mobile ? 12 : 20;
  const artGap = mobile ? 16 : 26;
  const step = mobile ? 10 : 18;
  const placed: EngravingRect[] = [];
  return editorialEngravings.map((art) => {
    // Prefer a full-size motif; shrink only if the available paper is narrow.
    for (const factor of [1, .84, .7, .56]) {
      const size = base * art.scale * factor;
      const w = Math.round(size * Math.min(1, art.ratio));
      const h = Math.round(size * Math.min(1, 1 / art.ratio));
      let best: EngravingRect | null = null;
      let bestScore = Infinity;
      for (let y = edge; y <= height - h - edge; y += step) {
        for (let x = edge; x <= width - w - edge; x += step) {
          const candidate = { x, y, width: w, height: h };
          if (content.some((rect) => intersects(candidate, rect, contentGap)) ||
              placed.some((rect) => intersects(candidate, rect, artGap))) continue;
          const dx = (x + w / 2 - art.x * width) / width;
          const dy = (y + h / 2 - art.y * height) / height;
          const score = dx * dx + dy * dy * 3;
          if (score < bestScore) { best = candidate; bestScore = score; }
        }
      }
      if (best) { placed.push(best); return best; }
    }
    // On very tight screens, omit a decorative motif rather than cover content.
    return null;
  });
}
