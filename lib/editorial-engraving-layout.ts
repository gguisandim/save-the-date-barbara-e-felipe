/** Decorative artwork is placed only in the negative space of the editorial. */
const primaryEngravings = [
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

// Additional prints use the same original artwork, with a different rhythm and scale.
const repeats = [
  ["shell", .12, .035, .72], ["wave", .82, .04, .82],
  ["fish", .22, .17, .82], ["coconut", .78, .23, .68],
  ["oars", .15, .43, .84], ["sun", .91, .49, .72],
  ["palm", .90, .63, .85], ["crab", .12, .65, .76],
  ["beach-chairs", .13, .82, .86], ["shell", .83, .85, .65],
  ["fish", .30, .97, .88], ["wave", .75, .98, .82],
] as const;

export const editorialEngravings = [
  ...primaryEngravings.map((art) => ({ ...art, id: `${art.name}-primary`, secondary: false })),
  ...repeats.map(([name, x, y, scale], index) => {
    const art = primaryEngravings.find((item) => item.name === name)!;
    return { ...art, id: `${name}-repeat-${index}`, x, y, scale, opacity: art.opacity * .9, secondary: true };
  }),
];

export type EngravingRect = { x: number; y: number; width: number; height: number };

function intersects(a: EngravingRect, b: EngravingRect, gap: number) {
  return a.x < b.x + b.width + gap && a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;
}

export function placeEditorialEngravings(width: number, height: number, content: EngravingRect[]) {
  const mobile = width < 768;
  const base = mobile ? Math.min(185, width * .38) : Math.min(280, width * .19);
  const edge = mobile ? 7 : 16;
  const contentGap = mobile ? 10 : 18;
  const artGap = mobile ? 12 : 22;
  const step = mobile ? 8 : 16;
  const placed: { rect: EngravingRect; name: string }[] = [];
  return editorialEngravings.map((art, index) => {
    // Narrow screens benefit from fewer, more legible repetitions.
    if (mobile && art.secondary && ![10, 12, 14, 15, 16, 18, 20, 21].includes(index)) return null;
    for (const factor of (art.secondary ? [1, .82, .66, .54] : [1, .86, .72, .58, .46])) {
      const size = base * art.scale * factor;
      const w = Math.round(size * Math.min(1, art.ratio));
      const h = Math.round(size * Math.min(1, 1 / art.ratio));
      let best: EngravingRect | null = null;
      let bestScore = Infinity;
      for (let y = edge; y <= height - h - edge; y += step) {
        const dy = (y + h / 2 - art.y * height) / height;
        // Repeated motifs stay in their intended chapter, rather than crowding one corner.
        if (art.secondary && Math.abs(dy) > .19) continue;
        for (let x = edge; x <= width - w - edge; x += step) {
          const candidate = { x, y, width: w, height: h };
          if (content.some((rect) => intersects(candidate, rect, contentGap)) ||
              placed.some(({ rect }) => intersects(candidate, rect, artGap))) continue;
          const cx = x + w / 2, cy = y + h / 2;
          // Leave a generous separation between copies of the same illustration.
          if (placed.some(({ rect, name }) => name === art.name &&
              Math.hypot(cx - rect.x - rect.width / 2, cy - rect.y - rect.height / 2) < Math.max(base * 1.45, height * .17))) continue;
          const dx = (cx - art.x * width) / width;
          const crowding = placed.reduce((sum, { rect }) => {
            const distance = Math.hypot(cx - rect.x - rect.width / 2, cy - rect.y - rect.height / 2);
            return sum + Math.max(0, 1 - distance / (base * 1.3));
          }, 0);
          const score = dx * dx + dy * dy * 4 + crowding * .035;
          if (score < bestScore) { best = candidate; bestScore = score; }
        }
      }
      if (best) { placed.push({ rect: best, name: art.name }); return best; }
    }
    return null;
  });
}
