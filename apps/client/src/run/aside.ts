/**
 * Where the player's character stands in a talk around a fire: a step to the
 * side, so that nobody is hidden behind them. Pure maths; the way the scene
 * is seen from is in scene/iso.ts.
 */
import { hexDistance, hexEquals, hexesWithin, hexToWorld, type Hex } from "@dungeonsurge/core";
import type { Point } from "../layout.ts";
import { toPixels, UNIT, WORLD_HEX, worldToView } from "../scene/iso.ts";

/** How far from the fire one still stands with the others, in hexes. */
const AROUND = 3;
/** Farther than this nobody walks before they listen, in steps. */
const STEPS = 6;
/** How tall somebody standing is, and what lies or burns on the floor (world pixels). */
const TALL = 1.8 * UNIT;
const LOW = 0.6 * UNIT;
/** Being hidden oneself is less bad than hiding somebody. */
const HIDDEN = 0.4;
/** What a step costs against hiding a whole person. */
const STEP = 0.04;
/** And what each hex does that they stand farther out to a side than everybody else: an upright phone is narrow. */
const OUTSIDE = 0.15;

const FLAT_VIEW = { x: 0, y: 0, width: 0, height: 0, zoom: 1 };

interface Shape {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function shapeOf(at: Point, height: number): Shape {
  const foot = worldToView(FLAT_VIEW, at);
  const top = worldToView(FLAT_VIEW, at, height).y;
  // Somebody with their elbows, and a little air.
  const half = WORLD_HEX * 0.6;
  return { left: foot.x - half, right: foot.x + half, top, bottom: foot.y };
}

/** The share of `behind` that `front` hides: nothing, unless it is nearer to the camera. */
export function hides(front: Shape, behind: Shape): number {
  if (front.bottom <= behind.bottom) return 0;
  const across = Math.min(front.right, behind.right) - Math.max(front.left, behind.left);
  const up = Math.min(front.bottom, behind.bottom) - Math.max(front.top, behind.top);
  if (across <= 0 || up <= 0) return 0;
  return (across * up) / ((behind.right - behind.left) * (behind.bottom - behind.top));
}

/**
 * The hex to listen from, out of those that are `open`. `people` stand around the `fire`; `low` is what
 * else is worth seeing on the floor there. Null when `from` is as good as any.
 */
export function standAside(
  open: (hex: Hex) => boolean,
  from: Hex,
  fire: Hex,
  people: readonly Hex[],
  low: readonly Hex[] = [],
): Hex | null {
  const at = (hex: Hex) => toPixels(hexToWorld(hex));
  const others = people.map((hex) => shapeOf(at(hex), TALL));
  const things = [fire, ...low].map((hex) => shapeOf(at(hex), LOW));
  const [left, right] = [
    Math.min(...[...others, ...things].map((o) => o.left)),
    Math.max(...[...others, ...things].map((o) => o.right)),
  ];
  let best: { hex: Hex; cost: number } | null = null;
  for (const hex of hexesWithin(fire, AROUND)) {
    const steps = hexDistance(from, hex);
    if (steps > STEPS || !open(hex) || people.some((p) => hexEquals(p, hex))) continue;
    const own = shapeOf(at(hex), TALL);
    let cost = steps * STEP + hexDistance(hex, fire) * STEP;
    cost += (Math.max(0, left - own.left, own.right - right) / UNIT) * OUTSIDE;
    for (const other of others) cost += hides(own, other) + hides(other, own) * HIDDEN;
    for (const thing of things) cost += hides(own, thing);
    if (!best || cost < best.cost - 1e-9) best = { hex, cost };
  }
  return best && !hexEquals(best.hex, from) ? best.hex : null;
}
