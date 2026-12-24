/**
 * Walking in the town: what stands in the way, and how the party gets about.
 * Pure maths in the plan's own directions, right and away (town.ts of the
 * game data). The dungeon's rules have no part in it.
 */
import type { Town } from "@dungeonsurge/content";

export type Spot = [number, number];

/** Half the width and depth of what a building stands on. */
const SIZES: Readonly<Record<string, readonly [number, number]>> = {
  smithy: [4.8, 3.3],
};

/** How wide somebody is. */
const BODY = 0.42;
/** Outside the kerb, except where the stair goes down. */
const KERB = 0.85;
const STAIR = 2.1;
/** The lip of the stair: here one can go down. */
const LIP: Spot = [0, -6.1];
/** Beyond this from the middle there is nothing to see yet. */
const EDGE = 24;

/** The nearest place to `at` where one can stand. `built`: what is there of the plan. */
export function clear(town: Town, built: ReadonlySet<string>, at: Spot): Spot {
  let [x, y] = at;
  for (const { id, at: middle, turn } of town.buildings) {
    const size = SIZES[id];
    if (!size || !built.has(id)) continue;
    const a = (turn * Math.PI) / 180;
    const [dx, dy] = [x - middle[0], y - middle[1]];
    // Along its front, and away from it.
    const u = dx * Math.cos(a) + dy * Math.sin(a);
    const v = -dx * Math.sin(a) + dy * Math.cos(a);
    const [w, d] = [size[0] + BODY, size[1] + BODY];
    if (Math.abs(u) >= w || Math.abs(v) >= d) continue;
    const aside = w - Math.abs(u) < d - Math.abs(v);
    const [p, q] = aside ? [Math.sign(u || 1) * w, v] : [u, Math.sign(v || -1) * d];
    x = middle[0] + p * Math.cos(a) - q * Math.sin(a);
    y = middle[1] + p * Math.sin(a) + q * Math.cos(a);
  }
  const [ex, ey] = town.entrance.at;
  const far = Math.hypot(x - ex, y - ey);
  const kerb = town.entrance.radius + KERB + BODY;
  if (far < kerb) {
    const onStair = Math.abs(x - ex) < STAIR && y - ey < 0;
    if (onStair) y = Math.min(y, ey + LIP[1] + 0.3);
    else {
      const k = kerb / Math.max(far, 1e-3);
      x = ex + (far < 1e-3 ? 0 : (x - ex) * k);
      y = ey + (far < 1e-3 ? -kerb : (y - ey) * k);
    }
  }
  const out = Math.hypot(x, y);
  return out > EDGE ? [(x * EDGE) / out, (y * EDGE) / out] : [x, y];
}

/** Whether somebody stands where the stair goes down. */
export const atStair = (town: Town, at: Spot): boolean =>
  Math.hypot(at[0] - town.entrance.at[0] - LIP[0], at[1] - town.entrance.at[1] - LIP[1]) < 1.9;

/** The building whose front somebody stands before, if any. */
export function before(
  town: Town,
  built: ReadonlySet<string>,
  at: Spot,
): Town["buildings"][number] | null {
  for (const building of town.buildings) {
    const size = SIZES[building.id];
    if (!size || !built.has(building.id)) continue;
    const a = (building.turn * Math.PI) / 180;
    const [dx, dy] = [at[0] - building.at[0], at[1] - building.at[1]];
    const u = dx * Math.cos(a) + dy * Math.sin(a);
    const v = -dx * Math.sin(a) + dy * Math.cos(a);
    if (Math.abs(u) < size[0] && v < 0 && v > -size[1] - 2.4) return building;
  }
  return null;
}

export interface Walker {
  at: Spot;
  /** The way it faces, in the plan's directions: [right, away], of length 1. */
  facing: Spot;
}

/** In hexes' sides a second. */
const SPEED = 5.2;
/** How far each one stays behind the one before, and how near they come to each other. */
const BEHIND = 1.7;
const APART = 1.25;

const unit = ([x, y]: Spot): Spot => {
  const long = Math.hypot(x, y) || 1;
  return [x / long, y / long];
};

/** Everybody `seconds` later: the first walks `way`, or to `goal`, and the others follow. */
export function walk(
  town: Town,
  built: ReadonlySet<string>,
  party: readonly Walker[],
  way: Spot | null,
  goal: Spot | null,
  seconds: number,
): Walker[] {
  const out: Walker[] = [];
  party.forEach((walker, i) => {
    const [x, y] = walker.at;
    const target = i === 0 ? goal : out[i - 1]!.at;
    const [dx, dy] = target ? [target[0] - x, target[1] - y] : [0, 0];
    const left = Math.hypot(dx, dy) - (i === 0 ? 0 : BEHIND);
    const wish: Spot | null = i === 0 && way ? way : left > 0.05 ? unit([dx, dy]) : null;
    let step = wish ? SPEED * seconds : 0;
    // Nobody overshoots; who fell behind hurries a little.
    if (!(i === 0 && way))
      step = Math.min(step * (i > 0 && left > 1.5 ? 1.25 : 1), Math.max(0, left));
    let next: Spot = wish ? [x + wish[0] * step, y + wish[1] * step] : [x, y];
    for (const other of i > 0 ? out : []) {
      const [ox, oy] = [next[0] - other.at[0], next[1] - other.at[1]];
      const far = Math.hypot(ox, oy);
      if (far >= APART) continue;
      const push = Math.min(APART - far, 2 * seconds);
      const [ux, uy] = far > 1e-3 ? [ox / far, oy / far] : [1, 0];
      next = [next[0] + ux * push, next[1] + uy * push];
    }
    next = clear(town, built, next);
    out.push({ at: next, facing: wish ?? walker.facing });
  });
  return out;
}
