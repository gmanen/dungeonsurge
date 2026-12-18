/** Read-only questions about a fight. Safe to call from the client and the AI. */
import {
  hex,
  hexDistance,
  hexEquals,
  hexKey,
  hexLine,
  hexesWithin,
  HEX_DIRECTIONS,
  type Hex,
} from "../hex.ts";
import type { StatusFlag } from "@dungeonsurge/content";
import type { Arena, CombatState, TeamId, Unit, UnitId } from "./types.ts";

const ORIGIN = hex(0, 0);

export function getUnit(state: CombatState, id: UnitId): Unit {
  const unit = state.units[id];
  if (!unit) throw new Error(`no unit "${id}" in this fight`);
  return unit;
}

/** The unit whose turn it is, or null once the fight is over. */
export function currentUnit(state: CombatState): Unit | null {
  return state.turn ? getUnit(state, state.turn.unit) : null;
}

/** Units still standing, in id order. */
export function livingUnits(state: CombatState, team?: TeamId): Unit[] {
  return Object.values(state.units)
    .filter((u) => !u.downed && (team === undefined || u.team === team))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** True for the units the player gives commands to: their own character, not its companions (D21). */
export const isPlayerControlled = (unit: Unit): boolean =>
  unit.team === "players" && unit.role !== "companion";

/** The standing leader on `unit`'s side: the player's own character (D21). */
export function leaderOf(state: CombatState, unit: Pick<Unit, "team">): Unit | undefined {
  return livingUnits(state, unit.team).find((u) => u.role === "leader");
}

/** The enemy the leader attacked last, while it stands (see `CombatState.focus`). */
export function leaderFocus(state: CombatState): Unit | undefined {
  const unit = state.focus === undefined ? undefined : state.units[state.focus];
  return unit && !unit.downed ? unit : undefined;
}

export const enemiesOf = (state: CombatState, unit: Unit): Unit[] =>
  livingUnits(state).filter((u) => u.team !== unit.team);

export const alliesOf = (state: CombatState, unit: Unit): Unit[] => livingUnits(state, unit.team);

/** The standing unit on a hex, if any. Downed units occupy no hex. */
export function unitAt(state: CombatState, h: Hex): Unit | undefined {
  return Object.values(state.units).find((u) => !u.downed && hexEquals(u.position, h));
}

export const inArena = (state: CombatState, h: Hex): boolean =>
  hexDistance(ORIGIN, h) <= state.arena.radius;

export const isBlocked = (state: CombatState, h: Hex): boolean =>
  state.arena.blocked.includes(hexKey(h));

/** A hex a unit could stand on: inside the arena, not a wall, nobody there. */
export const isFree = (state: CombatState, h: Hex): boolean =>
  inArena(state, h) && !isBlocked(state, h) && !unitAt(state, h);

/** Every hex of the arena, walls included. */
export const arenaHexes = (state: CombatState): Hex[] => hexesWithin(ORIGIN, state.arena.radius);

/**
 * The arena as numbered cells, for code that asks many questions about one
 * arena (the AI asks thousands per fight): every hex has a small integer, so
 * answers fit in flat arrays. Walls are fixed for a fight, so the grid is
 * built once per arena shape and shared by every fight on the same map.
 */
export interface ArenaGrid {
  /** Number of cells, walls and corners outside the arena included. */
  readonly size: number;
  /** Cell of a hex, or -1 outside the arena. */
  cell(h: Hex): number;
  /** Hex of each cell inside the arena (walls included). */
  readonly hexes: ReadonlyArray<Hex | undefined>;
  /** Cells a unit could stand on: inside the arena and not a wall. */
  readonly open: readonly number[];
  readonly isOpen: Uint8Array;
  /** Open cells next to each open cell, in the order of HEX_DIRECTIONS. */
  readonly neighbors: ReadonlyArray<readonly number[]>;
  /** Line of sight between two cells: the rule of `hasLineOfSight`, remembered. */
  sees(from: number, to: number): boolean;
}

interface CachedGrid {
  grid: ArenaGrid;
  radius: number;
  blocked: string[];
  walls: number;
}

const gridOfArena = new WeakMap<Arena, CachedGrid>();
const gridOfShape = new Map<string, ArenaGrid>();
const GRID_LIMIT = 32;

/** The grid of an arena. Cheap to call: built once per arena shape. */
export function arenaGrid(arena: Arena): ArenaGrid {
  const known = gridOfArena.get(arena);
  if (
    known &&
    known.radius === arena.radius &&
    known.blocked === arena.blocked &&
    known.walls === arena.blocked.length
  ) {
    return known.grid;
  }
  const shape = `${arena.radius}|${arena.blocked.join(";")}`;
  let grid = gridOfShape.get(shape);
  if (!grid) {
    grid = buildGrid(arena);
    if (gridOfShape.size >= GRID_LIMIT)
      gridOfShape.delete(gridOfShape.keys().next().value as string);
    gridOfShape.set(shape, grid);
  }
  gridOfArena.set(arena, {
    grid,
    radius: arena.radius,
    blocked: arena.blocked,
    walls: arena.blocked.length,
  });
  return grid;
}

function buildGrid(arena: Arena): ArenaGrid {
  const radius = arena.radius;
  const side = 2 * radius + 1;
  const size = side * side;
  const inside = (q: number, r: number) =>
    Math.abs(q) <= radius && Math.abs(r) <= radius && Math.abs(q + r) <= radius;
  const cell = (h: Hex) => (inside(h.q, h.r) ? (h.q + radius) * side + (h.r + radius) : -1);

  const walls = new Set(arena.blocked);
  const hexes: Array<Hex | undefined> = new Array(size).fill(undefined);
  const isOpen = new Uint8Array(size);
  const open: number[] = [];
  for (let q = -radius; q <= radius; q++) {
    for (let r = -radius; r <= radius; r++) {
      if (!inside(q, r)) continue;
      const h = hex(q, r);
      const c = cell(h);
      hexes[c] = h;
      if (walls.has(hexKey(h))) continue;
      isOpen[c] = 1;
      open.push(c);
    }
  }

  const neighbors: number[][] = Array.from({ length: size }, () => []);
  for (const c of open) {
    const h = hexes[c] as Hex;
    for (const d of HEX_DIRECTIONS) {
      const n = cell(hex(h.q + d.q, h.r + d.r));
      if (n >= 0 && isOpen[n] === 1) (neighbors[c] as number[]).push(n);
    }
  }

  // 0 = not asked yet, 1 = clear, 2 = a wall in between.
  const sight = new Uint8Array(size * size);
  const sees = (from: number, to: number): boolean => {
    const a = hexes[from];
    const b = hexes[to];
    if (a === undefined || b === undefined) return false;
    const key = from * size + to;
    if (sight[key] === 0) sight[key] = clearLine(walls, a, b) ? 1 : 2;
    return sight[key] === 1;
  };

  return { size, cell, hexes, open, isOpen, neighbors, sees };
}

const clearLine = (walls: ReadonlySet<string>, from: Hex, to: Hex): boolean =>
  hexLine(from, to)
    .slice(1, -1)
    .every((h) => !walls.has(hexKey(h)));

/**
 * True when nothing solid lies strictly between two hexes. Walls block the
 * line; units do not.
 */
export function hasLineOfSight(state: CombatState, from: Hex, to: Hex): boolean {
  const grid = arenaGrid(state.arena);
  const a = grid.cell(from);
  const b = grid.cell(to);
  if (a < 0 || b < 0) return clearLine(new Set(state.arena.blocked), from, to);
  return grid.sees(a, b);
}

/**
 * The first wall between two hexes, walking from `from`; null when the line is
 * clear. Lets a client draw where a shot is stopped and say why.
 */
export function wallBlockingSight(state: CombatState, from: Hex, to: Hex): Hex | null {
  const walls = new Set(state.arena.blocked);
  return (
    hexLine(from, to)
      .slice(1, -1)
      .find((h) => walls.has(hexKey(h))) ?? null
  );
}

/**
 * The wall that stops a shot from `from` at `to` when `to` is within `range`
 * but out of sight; null when the shot is clear or simply too far. What the
 * client shows when the player aims at someone behind a wall.
 */
export function blockedShot(state: CombatState, from: Hex, to: Hex, range: number): Hex | null {
  if (hexDistance(from, to) > range) return null;
  return wallBlockingSight(state, from, to);
}

/** True when one of the unit's statuses carries the flag (root, stun, taunt, hidden). */
export const hasStatusFlag = (unit: Unit, flag: StatusFlag): boolean =>
  unit.statuses.some((s) => s.flags?.includes(flag) === true);

/** A hidden unit cannot be aimed at by its enemies. */
export const isHidden = (unit: Unit): boolean => hasStatusFlag(unit, "hidden");

/**
 * The unit a taunted unit is forced to aim at, if any: whoever taunted it,
 * as long as that unit is standing and can be seen.
 */
export function tauntedBy(state: CombatState, unit: Unit): Unit | null {
  for (const status of unit.statuses) {
    if (!status.flags?.includes("taunt") || status.source === undefined) continue;
    const taunter = state.units[status.source];
    if (taunter && !taunter.downed && taunter.team !== unit.team && !isHidden(taunter)) {
      return taunter;
    }
  }
  return null;
}

/**
 * True when `attacker` is allowed to aim an attack or a single-target skill
 * at `target`, whatever the distance: allies always; enemies unless they are
 * hidden, or the attacker is taunted by someone else.
 */
export function canTarget(state: CombatState, attacker: Unit, target: Unit): boolean {
  if (target.downed) return false;
  if (target.team === attacker.team) return true;
  if (isHidden(target)) return false;
  const taunter = tauntedBy(state, attacker);
  return taunter === null || taunter.id === target.id;
}

/** Movement spent to step onto a hex: 1, or more on difficult terrain (frozen ground). */
export const stepCost = (state: CombatState, h: Hex): number =>
  state.arena.terrain[hexKey(h)]?.moveCost ?? 1;

export interface Reach {
  hex: Hex;
  /** Movement spent to get there. */
  cost: number;
  /** Key of the previous hex on the shortest path; null for the start. */
  from: string | null;
}

/** In a walk field: nobody can walk to this cell. */
export const UNREACHABLE = -1;

interface Flood {
  /** Movement spent to reach each cell, or UNREACHABLE. */
  cost: Int16Array;
  /** The cell each cell was reached from; -1 for a start. */
  from: Int32Array;
  /** Reached cells, in the order they were first found. */
  found: number[];
}

/**
 * The one walking rule: spreads out from `starts` over open cells, cheapest
 * first. A step costs 1, or the terrain's cost on difficult ground
 * (`stepCost`). Of two equally short ways to a hex, the one crossing less
 * temporary terrain (fire, traps) is kept.
 */
function flood(
  state: CombatState,
  grid: ArenaGrid,
  starts: readonly number[],
  budget: number,
  /** Cells nobody can step onto, besides the walls: 1 = taken. Null = none. */
  occupied: Uint8Array | null,
): Flood {
  const cost = new Int16Array(grid.size).fill(UNREACHABLE);
  const from = new Int32Array(grid.size).fill(-1);
  /** Hexes with temporary terrain on the way kept to each cell, itself included. */
  const crossed = new Int16Array(grid.size);
  const found: number[] = [];

  // What the ground costs and who stands where, read once.
  let stepCosts: Int16Array | null = null;
  for (const [key, terrain] of Object.entries(state.arena.terrain)) {
    const [q, r] = key.split(",").map(Number);
    const c = grid.cell(hex(q ?? 0, r ?? 0));
    if (c >= 0) (stepCosts ??= new Int16Array(grid.size))[c] = terrain.moveCost ?? 1;
  }

  // Cheapest first, one bucket of cells per cost. On plain ground this is a breadth-first walk.
  const buckets: number[][] = [[]];
  for (const s of starts) {
    if (s < 0 || cost[s] !== UNREACHABLE) continue;
    cost[s] = 0;
    found.push(s);
    (buckets[0] as number[]).push(s);
  }
  for (let spent = 0; spent < buckets.length && spent < budget; spent++) {
    for (const c of buckets[spent] ?? []) {
      if (cost[c] !== spent) continue; // a cheaper way was found since
      for (const n of grid.neighbors[c] as readonly number[]) {
        if (occupied !== null && occupied[n] === 1) continue;
        const onTerrain = stepCosts !== null && stepCosts[n] !== 0;
        const total = spent + (onTerrain ? (stepCosts as Int16Array)[n]! : 1);
        if (total > budget) continue;
        const terrain = (crossed[c] as number) + (onTerrain ? 1 : 0);
        const known = cost[n] as number;
        if (known !== UNREACHABLE) {
          const better = total < known || (total === known && terrain < (crossed[n] as number));
          if (!better) continue;
        } else {
          found.push(n);
        }
        cost[n] = total;
        from[n] = c;
        crossed[n] = terrain;
        // On a tie the cell already waits in its bucket.
        if (known !== total) (buckets[total] ??= []).push(n);
      }
    }
  }
  return { cost, from, found };
}

/** The cells standing units are on. */
function unitCells(state: CombatState, grid: ArenaGrid): Uint8Array {
  const occupied = new Uint8Array(grid.size);
  for (const unit of Object.values(state.units)) {
    const c = unit.downed ? -1 : grid.cell(unit.position);
    if (c >= 0) occupied[c] = 1;
  }
  return occupied;
}

/**
 * Hexes a walker starting at `start` can reach with `budget` movement, by hex key.
 * Units cannot be walked through unless `ignoreUnits` is set (used for
 * "how far is it really" estimates). A step costs 1, or the terrain's cost
 * on difficult ground (`stepCost`). Of two equally short ways to a hex, the
 * one crossing less temporary terrain (fire, traps) is kept.
 */
export function walkDistances(
  state: CombatState,
  start: Hex,
  budget: number,
  options: { ignoreUnits?: boolean } = {},
): Map<string, Reach> {
  const out = new Map<string, Reach>([[hexKey(start), { hex: start, cost: 0, from: null }]]);
  const grid = arenaGrid(state.arena);
  const origin = grid.cell(start);
  if (origin < 0) return out;
  const occupied = options.ignoreUnits === true ? null : unitCells(state, grid);
  const reached = flood(state, grid, [origin], budget, occupied);
  for (const c of reached.found) {
    if (c === origin) continue;
    out.set(hexKey(grid.hexes[c] as Hex), {
      hex: grid.hexes[c] as Hex,
      cost: reached.cost[c] as number,
      from: hexKey(grid.hexes[reached.from[c] as number] as Hex),
    });
  }
  return out;
}

/**
 * Movement needed to walk to every hex of the arena from the nearest of
 * `starts`, whatever the distance: one number per cell of `arenaGrid`,
 * `UNREACHABLE` where no way leads. Same walking rule as `walkDistances`
 * (walls, difficult ground), but standing units are in nobody's way: this
 * answers "how far is it really", not "where can I go this turn". The hexes
 * in `around` cannot be stepped onto: whoever the caller counts as in the way.
 */
export function walkField(
  state: CombatState,
  starts: readonly Hex[],
  around: readonly Hex[] = [],
): Int16Array {
  const grid = arenaGrid(state.arena);
  let occupied: Uint8Array | null = null;
  for (const h of around) {
    const c = grid.cell(h);
    if (c >= 0) (occupied ??= new Uint8Array(grid.size))[c] = 1;
  }
  return flood(
    state,
    grid,
    starts.map((h) => grid.cell(h)),
    Infinity,
    occupied,
  ).cost;
}

/**
 * Why a unit with `left` action points cannot pay `cost` of them, in words
 * for the player; null if it can. `what` completes "needs N action points to
 * ...": "attack", "use Cleave".
 */
export function actionPointsBlocker(
  unit: Pick<Unit, "name">,
  left: number,
  cost: number,
  what: string,
): string | null {
  if (cost <= left) return null;
  if (left <= 0) return `${unit.name} has no action points left this turn.`;
  return `${unit.name} needs ${cost} action points to ${what} and has ${left} left.`;
}
