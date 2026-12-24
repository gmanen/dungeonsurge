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
  leatherworker: [4.3, 3],
  tailor: [4.3, 3.1],
  inn: [5.3, 3.3],
  "map-house": [6.1, 3],
  alchemist: [4.4, 2.8],
  jeweler: [3.6, 2.8],
  // The houses all round.
  "house-red": [3.6, 2.6],
  "house-slate": [2.8, 2.7],
  "house-ochre": [4.4, 2.7],
  "house-moss": [2.5, 2.4],
  greens: [1.9, 1.5],
  supplies: [1.9, 1.5],
  potions: [1.9, 1.5],
  cloth: [1.9, 1.5],
  bank: [1.9, 1.5],
};

/** How wide somebody is. */
const BODY = 0.42;
/** How a way down is built: where its stair runs (away from the camera, straight), and what stands round it. */
interface WayDown {
  /** Half the stair's width; where it begins, where it ends, and how deep that is. */
  half: number;
  from: number;
  to: number;
  deep: number;
  /** Beyond the stair's end one gets this far: to the door. */
  door: number;
  /** A round floor at the bottom, if there is one. */
  floor?: number;
  /** Nobody walks here but on the stair: a circle, or a box (half its width, its near and far side). */
  shut: { round: number } | { wide: number; near: number; far: number };
}
const WAYS: Readonly<Record<Town["entrance"]["model"], WayDown>> = {
  entrance: {
    half: 2.05,
    from: -5.45,
    to: 0.35,
    deep: 3,
    door: 3.6,
    floor: 3.2,
    shut: { round: 6.05 },
  },
  gatehouse: {
    half: 2.05,
    from: -3.35,
    to: 2.3,
    deep: 3,
    door: 3.9,
    shut: { wide: 4.3, near: -3.4, far: 4.8 },
  },
};

/** How high the ground is here: below 0 on the stair and at its foot. */
export function heightAt(town: Town, at: Spot): number {
  const way = WAYS[town.entrance.model];
  const [x, y] = [at[0] - town.entrance.at[0], at[1] - town.entrance.at[1]];
  if (y > way.door + BODY) return 0;
  const foot = way.floor !== undefined && Math.hypot(x, y) < way.floor + BODY;
  if (Math.abs(x) > way.half && !foot) return 0;
  const down = (y - way.from) / (way.to - way.from);
  return -way.deep * Math.min(1, Math.max(0, down));
}

/** The spot one sees under a point of flat ground: on the stair it lies nearer than the ground would. */
export function seenAt(town: Town, ground: Spot): Spot {
  // Straight down is `1.19` of straight away, as steeply as the camera looks.
  for (let nearer = 4; nearer > 0; nearer -= 0.1) {
    const at: Spot = [ground[0], ground[1] + nearer];
    if (Math.abs(nearer + 1.19 * heightAt(town, at)) < 0.12 && heightAt(town, at) < 0) return at;
  }
  return ground;
}

/** Round things stand in the way too. */
const ROUND: Readonly<Record<string, number>> = {
  well: 1.3,
  cart: 1.3,
  stack: 1.5,
  bench: 0.8,
  planter: 0.9,
  tree: 1.65,
};

/** How far one gets. The far side ends at the fronts of the houses there: behind them one would be lost to sight. */
const EDGE = { side: 22.5, far: 14.2, near: -19.8 };

/** The nearest place to `at` where one can stand. `built`: what is there of the plan. */
export function clear(town: Town, built: ReadonlySet<string>, at: Spot): Spot {
  let [x, y] = at;
  // Its far corners are round, as the houses stand.
  const out = y > 0 ? ((x / EDGE.side) ** 4 + (y / EDGE.far) ** 4) ** 0.25 : 0;
  if (out > 1) [x, y] = [x / out, y / out];
  [x, y] = [Math.max(-EDGE.side, Math.min(EDGE.side, x)), Math.max(EDGE.near, y)];
  const houses = town.background.map(({ model, ...place }) => ({ id: model, ...place }));
  for (const { id, at: middle, turn } of [...town.buildings, ...town.stalls, ...houses]) {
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
  [x, y] = [x - ex, y - ey];
  const way = WAYS[town.entrance.model];
  const { shut } = way;
  const inside =
    "round" in shut
      ? Math.hypot(x, y) < shut.round + BODY
      : Math.abs(x) < shut.wide + BODY && y > shut.near - BODY && y < shut.far + BODY;
  if (inside) {
    const onStair = way.half - BODY;
    // Out to the nearest side, or, from between the stair's walls, back between them.
    if (Math.abs(x) < way.half + 0.1 && y < way.door + BODY) {
      const free = way.floor !== undefined && y > way.to - 1 ? way.floor - BODY : onStair;
      x = Math.max(-free, Math.min(free, x));
      y = Math.min(y, way.door - BODY);
    } else if (way.floor !== undefined && Math.hypot(x, y) < way.floor + BODY && y > way.to - 1.6) {
      const k = Math.min(1, (way.floor - BODY) / Math.hypot(x, y));
      [x, y] = [x * k, y * k];
    } else if ("round" in shut) {
      const k = (shut.round + BODY) / Math.max(Math.hypot(x, y), 1e-3);
      [x, y] = [x * k, y * k];
    } else {
      const aside = shut.wide + BODY - Math.abs(x);
      const [near, far] = [y - shut.near + BODY, shut.far + BODY - y];
      if (aside <= near && aside <= far) x = Math.sign(x || 1) * (shut.wide + BODY);
      else y = near < far ? shut.near - BODY : shut.far + BODY;
    }
  }
  [x, y] = [x + ex, y + ey];
  for (const { model, at: middle } of town.props) {
    const round = (ROUND[model] ?? -BODY) + BODY;
    const [dx, dy] = [x - middle[0], y - middle[1]];
    const off = Math.hypot(dx, dy);
    if (off < round)
      [x, y] = [middle[0] + (dx / (off || 1)) * round, middle[1] + (dy / (off || 1)) * round];
  }
  return [x, y];
  return [Math.max(-EDGE.side, Math.min(EDGE.side, x)), Math.max(EDGE.near, y)];
}

/** Whether somebody stands at the dungeon's door. */
export const atDoor = (town: Town, at: Spot): boolean =>
  at[1] - town.entrance.at[1] > WAYS[town.entrance.model].door - 2 && heightAt(town, at) < -2.5;

/** Where to walk first on the way to `goal`: whoever goes down, or comes up, passes the top of the stair. */
export function towards(town: Town, from: Spot, goal: Spot): Spot {
  const [below, down] = [heightAt(town, from) < -0.05, heightAt(town, goal) < -0.05];
  if (below === down) return goal;
  const [ex, ey] = town.entrance.at;
  const top: Spot = [ex, ey + WAYS[town.entrance.model].from - 0.8];
  if (below) return top;
  return Math.hypot(from[0] - top[0], from[1] - top[1]) < 0.9 ||
    (Math.abs(from[0] - ex) < 1.5 && from[1] > top[1] - 0.9 && from[1] < ey)
    ? goal
    : top;
}

/** The building whose front somebody stands before, if any. */
export function before(
  town: Town,
  built: ReadonlySet<string>,
  at: Spot,
): Town["stalls"][number] | null {
  for (const building of [...town.stalls, ...town.buildings]) {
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
    const target = i > 0 ? out[i - 1]!.at : goal && towards(town, walker.at, goal);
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
