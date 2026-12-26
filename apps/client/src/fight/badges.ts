/**
 * The badge of a status over somebody's head: a dark plate, round for what helps and pointed for
 * what hurts, with a symbol in the status's colour. The data picks the symbol (`symbol` in
 * statuses.json).
 */
import type { Content, StatusSymbol } from "@dungeonsurge/content";
import type { Point } from "../layout.ts";
import type { HudPen } from "../scene/hud.ts";
import { colorNumber } from "../text.ts";

type Status = Content["statuses"][number];

const disc = (x: number, y: number, r: number): string =>
  `M${x - r} ${y}A${r} ${r} 0 1 0 ${x + r} ${y}A${r} ${r} 0 1 0 ${x - r} ${y}Z`;

/** Bold and few lines, on a square of 48: they are seen a dozen pixels wide. */
export const BADGES: Record<StatusSymbol, string> = {
  drop: "M24 2C32 16 40 23 40 32C40 41 33 46 24 46C15 46 8 41 8 32C8 23 16 16 24 2Z",
  bubbles: disc(17, 30, 14) + disc(37, 17, 9) + disc(37, 40, 6) + disc(18, 7, 5),
  flame:
    "M27 1C28 12 42 17 42 31C42 40 34 47 24 47C14 47 6 40 6 31C6 23 12 19 14 11C18 14 19 18 19 22C24 17 27 10 27 1ZM24 28C21 32 17 34 17 38C17 42 20 44 24 44C28 44 31 42 31 38C31 34 26 32 24 28Z",
  hourglass:
    "M7 2H41V9H37C37 17 31 21 28 24C31 27 37 31 37 39H41V46H7V39H11C11 31 17 27 20 24C17 21 11 17 11 9H7ZM24 28L16 39H32Z",
  anchor: `${disc(24, 8, 7)}${disc(24, 8, 3)}M21 15H27V19H36V25H27V38C33 36 36 32 36 28H31L39 18L47 28H42C42 38 35 45 24 47C13 45 6 38 6 28H1L9 18L17 28H12C12 32 15 36 21 38V25H12V19H21Z`,
  star: "M24 1L30 17L47 18L34 29L38 46L24 36L10 46L14 29L1 18L18 17Z",
  alarm: `M17 1H31L28 30H20Z${disc(24, 40, 6.5)}`,
  unseen:
    "M3 24C9 14 16 10 24 10C27 10 30 10.6 33 11.800L40 4L44 8L9 45L5 41L11 34.500C8 32 5 28 3 24ZM38 16C41 18 43.5 21 45 24C39 34 32 38 24 38C22 38 20 37.8 18 37Z",
  sun: `${disc(24, 24, 10)}M21 0H27V10H21ZM21 38H27V48H21ZM0 21H10V27H0ZM38 21H48V27H38ZM5 9L9 5L16 12L12 16ZM32 36L36 32L43 39L39 43ZM39 5L43 9L36 16L32 12ZM12 32L16 36L9 43L5 39Z`,
  up: "M24 2L44 22V32L24 13L4 32V22ZM24 19L44 38V48L24 30L4 48V38Z",
  down: "M24 46L44 26V16L24 35L4 16V26ZM24 29L44 10V0L24 18L4 0V10Z",
  bolt: "M30 0L6 27H20L15 48L42 19H27Z",
  blade: "M24 0L32 11V29H40V35H27V46H21V35H8V29H16V11Z",
  shield: "M24 2L42 8C43 26 37 39 24 46C11 39 5 26 6 8Z",
  "cracked-shield":
    "M20 3L15 14L24 22L16 33L21 44C10 37 5 25 6 8ZM26 3L42 8C43 26 38 37 26 45L23 34L31 22L22 13Z",
  target: `${disc(24, 24, 22)}${disc(24, 24, 15)}${disc(24, 24, 8)}`,
};

const paths = new Map<StatusSymbol, Path2D>();
function pathOf(symbol: StatusSymbol): Path2D {
  let path = paths.get(symbol);
  if (!path) paths.set(symbol, (path = new Path2D(BADGES[symbol])));
  return path;
}

/** Between a colour and white: on the dark plate a deep one could not be seen. */
function lighter(color: number, share: number): number {
  const part = (shift: number) => {
    const v = (color >> shift) & 255;
    return Math.round(v + (255 - v) * share) << shift;
  };
  return part(16) | part(8) | part(0);
}

/** `wide`: from the middle of one badge to its edge. */
export function drawBadge(pen: HudPen, status: Status, at: Point, wide: number): void {
  const color = lighter(colorNumber(status.color, 0xcccccc), 0.3);
  pen.badge(at, wide, status.polarity === "debuff" ? "pointed" : "round", color);
  pen.shape(pathOf(status.symbol), at, wide * 1.4, color);
}
