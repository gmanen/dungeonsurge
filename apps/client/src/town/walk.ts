/**
 * Walking in the town: what stands in the way, and how the party gets about.
 * Pure maths in the plan's own directions, right and away (town.ts of the
 * game data). The dungeon's rules have no part in it.
 */
import type { Town } from "@dungeonsurge/content";
import { openLine } from "./way.ts";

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
  "house-broad": [3.6, 2.6],
  "house-steep": [2.8, 2.7],
  "house-low": [4.4, 2.7],
  "house-tall": [2.5, 2.4],
  greens: [1.9, 1.5],
  supplies: [1.9, 1.5],
  potions: [1.9, 1.5],
  cloth: [1.9, 1.5],
  bank: [1.9, 1.5],
  "city-bank": [5, 3.8],
  // Round the guilds, and round the city.
  "guild-wall": [3, 0.4],
  "guild-wall-short": [1.5, 0.4],
  "guild-post": [0.6, 0.6],
  // The blacksmiths' ground.
  "smiths-hall": [8.2, 4.6],
  "smiths-wing": [3.5, 4.5],
  "smiths-forges": [7.2, 2.5],
  "smiths-foundry": [4.6, 2.3],
  "smiths-lodging": [8.9, 3.6],
  "quest-board": [2.2, 0.3],
  "great-anvil": [1.6, 1.4],
  ore: [3.2, 1],
  "arms-rack": [1.7, 0.6],
  grindstone: [0.6, 1.2],
  "ore-cart": [0.7, 1.4],
  // The jewelers' ground.
  "jewelers-hall": [6.8, 4.2],
  "jewelers-lodging": [7.2, 3.6],
  "jewelers-workshop": [5.9, 2.6],
  "jewelers-board": [2.2, 0.3],
  "jewelers-sluice": [2.4, 0.7],
  // The other guilds' grounds.
  "alchemists-hall": [7.2, 4.3],
  "alchemists-lodging": [7.3, 3.6],
  "alchemists-stills": [5.9, 2.7],
  "alchemists-board": [2.2, 0.3],
  "herb-beds": [4.1, 0.95],
  "great-cauldron": [1.6, 1.6],
  "tailors-hall": [7, 4.2],
  "tailors-lodging": [7.3, 3.6],
  "tailors-looms": [4.9, 2.5],
  "tailors-board": [2.2, 0.3],
  "dye-yard": [4, 1.9],
  "great-spool": [1.6, 1.6],
  "leather-hall": [7.3, 4.4],
  "leather-lodging": [7.3, 3.6],
  "leather-tannery": [5.8, 2.7],
  "leather-board": [2.2, 0.3],
  "hide-frames": [4.2, 1],
  "great-hide": [1.8, 1.7],
  "adventurers-hall": [8, 4.5],
  "adventurers-lodging": [7.6, 3.7],
  "adventurers-maps": [5.5, 2.7],
  "adventurers-board": [2.2, 0.3],
  "great-compass": [1.8, 1.8],
  "toll-bar": [1.7, 0.2],
  washing: [2.5, 0.5],
  "rampart-near": [4, 1.6],
  "rampart-low": [4, 1.6],
  "rampart-low-right": [4, 1.6],
  rampart: [4, 1.6],
  "rampart-shade": [4, 1.6],
  tower: [2.7, 2.7],
};

/**
 * What stands outside a building and belongs to it, as tools/props/town.py puts it there:
 * round things, `[along its front, before its middle, half its width]`. A long one is a row of them,
 * so that whoever walks against it slides along.
 */
type Round = readonly [number, number, number];
/** From one end of a long thing to the other. */
const row = (from: readonly [number, number], to: readonly [number, number], wide: number) => {
  const many = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.6);
  return Array.from({ length: many + 1 }, (_, i): Round => {
    const k = i / many;
    return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, wide];
  });
};
/** A hide in its frame, `turn` as in town.py; its struts reach out behind it. */
const hide = (x: number, before: number, wide: number, turn: number): Round[] => {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const [mx, mz] = [x - 0.4 * s, before - 0.4 * c];
  return row([mx - wide * c, mz + wide * s], [mx + wide * c, mz - wide * s], 0.5);
};
export const YARDS: Readonly<Record<string, readonly Round[]>> = {
  // Two tables with their benches, barrels.
  inn: [
    [-3.1, 5.3, 1.15],
    [3.3, 5.6, 1.15],
    [4.75, 3.85, 0.45],
    [-5.4, 3.7, 0.4],
  ],
  // The great globe.
  "map-house": [[3.35, 3.85, 0.75]],
  leatherworker: [
    ...hide(-3.6, 3.9, 1.2, 0.3),
    ...hide(-5.6, 2.1, 1.15, 0.42),
    ...hide(5.35, 1.9, 1.2, 0.35),
    ...hide(5.8, -0.6, 1.15, 0.45),
    // The tubs.
    [3.55, 4.25, 0.8],
    [5, 3.95, 0.65],
  ],
  // Cloth on its racks, and the dummy in a gown.
  tailor: [
    ...row([-4.7, 4.15], [-1.45, 4.15], 0.3),
    ...row([3.92, 1.39], [6.68, -0.59], 0.3),
    [0.27, 3.75, 0.4],
  ],
  // The still, and the small barrel it drips into.
  alchemist: [
    [4.55, 3.4, 0.72],
    [5.65, 3.9, 0.35],
  ],
  // The piers of the porch, and a basket of fire on either side.
  "smiths-hall": [
    [1.35, 5.4, 0.85],
    [5.25, 5.4, 0.85],
    [0.1, 6.4, 0.3],
    [6.5, 6.4, 0.3],
  ],
  // Before each fire an anvil and a barrel.
  "smiths-forges": [-4.6, 0, 4.6].flatMap((x): Round[] => [
    [x + 0.5, 3.7, 0.45],
    [x - 1.6, 2.95, 0.4],
  ]),
  // What runs out of the furnace, and a barrel.
  "smiths-foundry": [...row([-2.7, 2.4], [-2.7, 3.2], 0.55), [3.9, 2.9, 0.4]],
  // Its wing, and all that is under the galleries: nobody could be seen there.
  "smiths-lodging": [
    ...row([-7.35, 4.55], [-3.65, 4.55], 1.2),
    ...row([-1.9, 4.2], [8.1, 4.2], 0.9),
  ],
  // The steps of the porch, and the round tower.
  "jewelers-hall": [...row([-3.4, 5.1], [1, 5.1], 1), [6.4, 2.4, 2.4]],
  // Who sits at the benches.
  "jewelers-workshop": [-4.2, -1.4, 1.4, 4.2].map((x): Round => [x, 2.5, 0.4]),
  "jewelers-sluice": [
    [-3.5, 0, 1],
    [3.2, 0.1, 0.55],
    [-2.45, 0.75, 0.4],
  ],
  "great-stone": [[0, 0, 1.75]],
  // The round tower, and the stones of the arch.
  "alchemists-hall": [
    [-5.3, 2.8, 2.7],
    [-0.1, 4.6, 0.5],
    [2.9, 4.6, 0.5],
    [-1.5, 5.1, 0.75],
  ],
  // Its steps and the trees beside them, the counter.
  "city-bank": [
    [-3.5, 4.1, 0.6],
    ...row([-2.45, 4.5], [2.45, 4.5], 0.55),
    ...row([2.45, 4], [4.4, 4], 0.4),
  ],
  // Baskets, gowns on their stands, wool beside the door.
  "alchemists-lodging": [
    [1.3, 3.9, 0.6],
    [-5, 4, 0.4],
  ],
  "tailors-hall": [
    [6.35, 4.75, 0.5],
    [-6.1, 4.95, 0.5],
    [-1.75, 4.7, 0.35],
    [1.75, 4.7, 0.35],
  ],
  "tailors-lodging": [
    [1.85, 3.9, 0.35],
    [6.35, 3.9, 0.35],
  ],
  // The trunks its porch stands on.
  "leather-hall": [
    [-3.1, 6.1, 0.45],
    [1.5, 6.1, 0.45],
    ...row([2.2, 4.7], [6.1, 4.7], 0.45),
    [-3.9, 4.9, 0.3],
  ],
  // All that is under the galleries.
  "leather-lodging": row([-1.7, 4.1], [7.1, 4.1], 0.7),
  "adventurers-lodging": [...row([-1.7, 4.2], [7.4, 4.2], 0.7), ...row([-6.9, 4], [-5.9, 4], 0.45)],
  // The clock tower, the pillars of the porch, the table with the register.
  "adventurers-hall": [
    ...row([-1.5, 4.3], [0.3, 4.3], 1),
    [1.1, 6.6, 0.45],
    [4.9, 6.6, 0.45],
    ...row([-6.6, 5.4], [-3.2, 5.4], 0.9),
  ],
  // Two tables with maps, a pot of them, and a glass on three legs.
  "adventurers-maps": [
    [-3.6, 3.6, 0.95],
    [3.4, 3.35, 0.95],
    [1.7, 3.1, 0.3],
    [-5, 2.75, 0.5],
  ],
  // The fence, open on one side, the targets, the men of straw.
  "training-yard": [
    ...row([-5, 2.9], [5, 2.9], 0.2),
    ...row([-5, -2.9], [5, -2.9], 0.2),
    ...row([-5, -2.9], [-5, 2.9], 0.2),
    ...row([5, 0.7], [5, 2.9], 0.2),
    ...[-3.9, -1.3, 1.3].map((x): Round => [x, -2, 0.8]),
    [-3.4, 1.2, 0.5],
    [-0.6, 0.9, 0.5],
    [2.4, 0.9, 0.5],
    [3.9, -1.5, 0.9],
  ],
  "lamp-post": [[0, 0, 0.3]],
  // The city's gate to the streets outside.
  "city-gate": [
    [-3.4, 0, 0.9],
    [3.4, 0, 0.9],
  ],
  // Its two piers: one walks between them.
  "guild-gate": [
    [-2.75, 0, 0.75],
    [2.75, 0, 0.75],
  ],
  // The bay of glass, a bush in a pot.
  jeweler: [
    [-2.15, 2.5, 1.05],
    [3.55, 3.25, 0.36],
  ],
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
const WAYS: Readonly<Record<Exclude<Town["entrance"]["model"], "cliff">, WayDown>> = {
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

/** The temple in the mountain (tools/props/city.py): its floor is as high as the square. */
const PORCH = {
  /** Half its width between the end walls, and how far in one gets: to the door. */
  half: 11,
  door: -0.95,
  /** Beside it the rock comes forward, this far to either side, to here. Everywhere else it ends at `rock`. */
  beside: 18.5,
  forward: -7.8,
  rock: -2.9,
  columns: [
    [-4.35, 3.5, 1.15],
    [4.35, 3.5, 1.15],
    [-7.7, 2.9, 0.95],
    [7.7, 2.9, 0.95],
    [-11, 2.9, 0.95],
    [11, 2.9, 0.95],
  ] as readonly Round[],
  /** From here one can enter: half the width of the door, and how near to it. */
  enter: { half: 3.6, near: -3 },
};

/** Out of the rock, and round the columns. From the middle of the door. */
function beforeRock([x, y]: Spot): Spot {
  const aside = Math.abs(x);
  if (aside > PORCH.beside) return [x, Math.min(y, PORCH.rock)];
  if (y > PORCH.forward && aside > PORCH.half) {
    // Into the porch, back to the square or along the mountain, whichever is nearest.
    const [inward, back, along] = [aside - PORCH.half, y - PORCH.forward, PORCH.beside - aside];
    if (inward <= back && inward <= along) x = Math.sign(x) * PORCH.half;
    else if (back <= along) y = PORCH.forward;
    else return [Math.sign(x) * PORCH.beside, Math.min(y, PORCH.rock)];
  }
  [x, y] = [x, Math.min(y, PORCH.door)];
  for (const [u, before, wide] of PORCH.columns) [x, y] = round([u, -before], wide, [x, y]);
  return [x, y];
}

/** How high the ground is here: below 0 on the stair and at its foot. */
export function heightAt(town: Town, at: Spot): number {
  if (town.entrance.model === "cliff") return 0;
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
  /** One of the town (folk.ts). */
  someone: 0.3,
  well: 1.3,
  cart: 1.3,
  stack: 1.5,
  bench: 0.8,
  planter: 0.9,
  tree: 1.65,
};

/** Out of something round, to its edge. */
function round(middle: Spot, wide: number, [x, y]: Spot): Spot {
  const [dx, dy] = [x - middle[0], y - middle[1]];
  const off = Math.hypot(dx, dy);
  if (off >= wide + BODY) return [x, y];
  // From its very middle: towards the camera.
  const [ux, uy] = off > 1e-6 ? [dx / off, dy / off] : [0, -1];
  return [middle[0] + ux * (wide + BODY), middle[1] + uy * (wide + BODY)];
}

/** Everything outside a building that is in the way, where it stands in the plan. */
export const yardOf = ({
  id,
  at,
  turn,
}: {
  id: string;
  name?: string;
  at: Spot;
  turn: number;
}): { at: Spot; wide: number }[] => {
  const a = (turn * Math.PI) / 180;
  return (YARDS[id] ?? []).map(([u, before, wide]) => ({
    at: [
      at[0] + u * Math.cos(a) + before * Math.sin(a),
      at[1] + u * Math.sin(a) - before * Math.cos(a),
    ],
    wide,
  }));
};

export interface Place {
  id: string;
  at: Spot;
  turn: number;
}
/** The plan's houses and walls, and what stands before each: a city has hundreds, and every step asks. */
const housesOf = new WeakMap<Town["background"], Place[]>();
function houses({ background }: Town): Place[] {
  let all = housesOf.get(background);
  if (!all)
    housesOf.set(
      background,
      (all = background.map(({ model: id, at, turn }) => ({ id, at, turn }))),
    );
  return all;
}
const yards = new WeakMap<Place, ReturnType<typeof yardOf>>();
function yard(place: Place): ReturnType<typeof yardOf> {
  let all = yards.get(place);
  if (!all) yards.set(place, (all = yardOf(place)));
  return all;
}

/** How wide a piece of the town is, and how far beyond it a thing may still be in the way: farther than any reaches. */
const PIECE = 12;
const REACH = 16;
const pieces = new WeakMap<object, Map<number, unknown>>();
/**
 * What of a list may stand in the way of somebody here, in the list's order. Every step asks,
 * so it's kept for each piece of the town. A list is never changed, only made anew.
 */
function nearby<T extends { at: readonly [number, number] }>(
  list: readonly T[],
  x: number,
  y: number,
): readonly T[] {
  let its = pieces.get(list) as Map<number, T[]> | undefined;
  if (!its) pieces.set(list, (its = new Map()));
  const [i, j] = [Math.floor(x / PIECE), Math.floor(y / PIECE)];
  const key = i * 1000 + j;
  let near = its.get(key);
  if (!near) {
    const [mx, my] = [(i + 0.5) * PIECE, (j + 0.5) * PIECE];
    const reach = PIECE / 2 + REACH;
    near = list.filter(({ at }) => Math.abs(at[0] - mx) < reach && Math.abs(at[1] - my) < reach);
    its.set(key, near);
  }
  return near;
}

/** The nearest place to `at` where one can stand. `built`: what is there of the plan. */
export function clear(town: Town, built: ReadonlySet<string>, at: Spot): Spot {
  let [x, y] = at;
  // How far one gets. The far side ends at the fronts of the houses there: behind them one would be lost to sight.
  const { edge } = town;
  if ("round" in edge) {
    const [mx, my] = town.entrance.at;
    const off = Math.hypot(x - mx, y - my);
    const outside = off - edge.round;
    if (outside > 0) {
      // Back inside, or to a place outside a gate if that is nearer.
      let back: Spot = [mx + ((x - mx) * edge.round) / off, my + ((y - my) * edge.round) / off];
      let least = outside;
      for (const [u, v, wide] of edge.beyond ?? []) {
        const away = Math.hypot(x - u, y - v);
        if (away - wide >= least) continue;
        least = away - wide;
        const k = Math.min(1, wide / Math.max(away, 1e-6));
        back = [u + (x - u) * k, v + (y - v) * k];
      }
      [x, y] = back;
    }
  } else {
    // Its far corners are round, as the houses stand.
    const out = y > 0 ? ((x / edge.side) ** 4 + (y / edge.far) ** 4) ** 0.25 : 0;
    if (out > 1) [x, y] = [x / out, y / out];
    [x, y] = [Math.max(-edge.side, Math.min(edge.side, x)), Math.max(edge.near, y)];
  }
  const standing = [town.buildings, town.stalls, houses(town)];
  for (const places of standing)
    for (const { id, at: middle, turn } of nearby(places, x, y)) {
      const size = SIZES[id];
      if (!size || !built.has(id)) continue;
      const [dx, dy] = [x - middle[0], y - middle[1]];
      // Most are far away.
      const reach = size[0] + size[1] + 2 * BODY;
      if (Math.abs(dx) > reach || Math.abs(dy) > reach) continue;
      const a = (turn * Math.PI) / 180;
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
  for (const places of [town.buildings, houses(town)])
    for (const place of nearby(places, x, y))
      if (YARDS[place.id] && built.has(place.id))
        for (const thing of yard(place)) [x, y] = round(thing.at, thing.wide, [x, y]);
  const [ex, ey] = town.entrance.at;
  [x, y] = [x - ex, y - ey];
  if (town.entrance.model === "cliff") [x, y] = beforeRock([x, y]);
  else [x, y] = roundTheStair(WAYS[town.entrance.model], [x, y]);
  [x, y] = [x + ex, y + ey];
  for (const { model, at: middle } of nearby(town.props, x, y)) {
    const wide = ROUND[model];
    if (wide !== undefined) [x, y] = round(middle, wide, [x, y]);
  }
  return [x, y];
}

/** Out of the walls round a stair. From its middle. */
function roundTheStair(way: WayDown, [x, y]: Spot): Spot {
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
  return [x, y];
}

/** Whether somebody stands at the dungeon's door. */
export function atDoor(town: Town, at: Spot): boolean {
  const [x, y] = [at[0] - town.entrance.at[0], at[1] - town.entrance.at[1]];
  if (town.entrance.model === "cliff")
    return Math.abs(x) < PORCH.enter.half && y > PORCH.enter.near;
  return y > WAYS[town.entrance.model].door - 2 && heightAt(town, at) < -2.5;
}

/** Where to walk first on the way to `goal`: whoever goes down, or comes up, passes the top of the stair. */
export function towards(town: Town, from: Spot, goal: Spot): Spot {
  const [below, down] = [heightAt(town, from) < -0.05, heightAt(town, goal) < -0.05];
  if (below === down || town.entrance.model === "cliff") return goal;
  const [ex, ey] = town.entrance.at;
  const top: Spot = [ex, ey + WAYS[town.entrance.model].from - 0.8];
  if (below) return top;
  return Math.hypot(from[0] - top[0], from[1] - top[1]) < 0.9 ||
    (Math.abs(from[0] - ex) < 1.5 && from[1] > top[1] - 0.9 && from[1] < ey)
    ? goal
    : top;
}

/** Where the door is along a front, from its middle, or the counter: of all others it is in the middle. */
const DOORS: Readonly<Record<string, number>> = {
  "smiths-hall": 3.3,
  "smiths-lodging": 4.35,
  "jewelers-hall": -1.2,
  "jewelers-lodging": -2.4,
  "alchemists-hall": 1.4,
  "alchemists-lodging": -1,
  "tailors-lodging": 4.2,
  "leather-hall": -0.8,
  "leather-lodging": 1,
  "adventurers-hall": 3,
  "adventurers-lodging": -4.2,
};
/** How far before the wall one stops. */
const DOORSTEP = 1.4;

/** What a tap leads to the door of: every building, stall and house. */
export const tappable = (town: Town): Place[] => [
  ...town.buildings,
  ...town.stalls,
  ...houses(town).filter(({ id }) => id.startsWith("house-")),
];

/** Before a building's door: the nearest place to it where one can stand. */
export function doorstep(town: Town, built: ReadonlySet<string>, { id, at, turn }: Place): Spot {
  const a = (turn * Math.PI) / 180;
  const u = DOORS[id] ?? 0;
  let nearest: Spot | null = null;
  // Straight out from the door, until there is room.
  for (let k = 0; k < 24; k++) {
    const before = (SIZES[id]?.[1] ?? 0) + DOORSTEP + k / 4;
    const spot: Spot = [
      at[0] + u * Math.cos(a) + before * Math.sin(a),
      at[1] + u * Math.sin(a) - before * Math.cos(a),
    ];
    const free = clear(town, built, spot);
    if (Math.hypot(free[0] - spot[0], free[1] - spot[1]) < 0.3) return free;
    nearest ??= free;
  }
  // It stands beyond where one gets.
  return nearest ?? at;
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
  /** The last places it passed, the latest at the end: whoever loses sight of it follows them. */
  passed?: readonly Spot[];
}
/** How far apart those places are, and how many are kept. */
const PASSED = { every: 0.6, most: 40 };

/** In hexes' sides a second. */
const SPEED = 5.2;
/** How far each one stays behind the one before, and how near they come to each other. */
const BEHIND = 1.7;
const APART = 1.25;

const unit = ([x, y]: Spot): Spot => {
  const long = Math.hypot(x, y) || 1;
  return [x / long, y / long];
};

/** Where the others stand round the first, when a party arrives somewhere. */
const ROUND_THE_FIRST: readonly Spot[] = [
  [0, 0],
  [-1.5, -1.1],
  [1.6, -1.3],
  [0.2, -2.4],
];
/**
 * A party that arrives at `at`. Everyone goes to their place from there in small steps:
 * set down at once, somebody could end up on the other side of a wall.
 */
export function gather(town: Town, built: ReadonlySet<string>, at: Spot, many: number): Walker[] {
  const first = clear(town, built, at);
  return Array.from({ length: many }, (_, i): Walker => {
    const [dx, dy] = ROUND_THE_FIRST[i % ROUND_THE_FIRST.length]!;
    const steps = Math.ceil(Math.hypot(dx, dy) / 0.2);
    let here = first;
    for (let k = 0; k < steps; k++)
      here = clear(town, built, [here[0] + dx / steps, here[1] + dy / steps]);
    return { at: here, facing: [0, 1] };
  });
}

/**
 * Where to go after somebody out of sight: to the last place they passed that one sees. Whoever
 * stands there already takes the next one, though a corner hides it: they slid past it too.
 */
function follow(
  town: Town,
  built: ReadonlySet<string>,
  from: Spot,
  passed: readonly Spot[],
): Spot | undefined {
  let last = passed.findLastIndex((at) => openLine(town, built, from, at));
  if (last < 0) return undefined;
  const there = (at: Spot) => Math.hypot(at[0] - from[0], at[1] - from[1]) < PASSED.every / 2;
  while (last + 1 < passed.length && there(passed[last]!)) last++;
  return passed[last];
}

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
    const ahead = out[i - 1];
    const lost =
      ahead &&
      Math.hypot(ahead.at[0] - x, ahead.at[1] - y) > BEHIND + 0.3 &&
      !openLine(town, built, walker.at, ahead.at);
    // Round the corner, where the one ahead went.
    const trace = lost ? follow(town, built, walker.at, ahead.passed ?? []) : undefined;
    const target = ahead ? (trace ?? ahead.at) : goal && towards(town, walker.at, goal);
    const [dx, dy] = target ? [target[0] - x, target[1] - y] : [0, 0];
    const left = Math.hypot(dx, dy) - (i === 0 || trace ? 0 : BEHIND);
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
    const passed = walker.passed ?? [];
    const last = passed.at(-1);
    out.push({
      at: next,
      facing: wish ?? walker.facing,
      passed:
        last && Math.hypot(next[0] - last[0], next[1] - last[1]) < PASSED.every
          ? passed
          : [...passed, next].slice(-PASSED.most),
    });
  });
  return out;
}
