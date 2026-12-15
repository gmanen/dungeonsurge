/** Read-only questions about a fight. Safe to call from the client and the AI. */
import {
  hex,
  hexDistance,
  hexEquals,
  hexKey,
  hexLine,
  hexNeighbors,
  hexesWithin,
  type Hex,
} from "../hex.ts";
import type { CombatState, TeamId, Unit, UnitId } from "./types.ts";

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
 * True when nothing solid lies strictly between two hexes. Walls block the
 * line; units do not.
 */
export function hasLineOfSight(state: CombatState, from: Hex, to: Hex): boolean {
  return hexLine(from, to)
    .slice(1, -1)
    .every((h) => !isBlocked(state, h));
}

export interface Reach {
  hex: Hex;
  /** Movement spent to get there. */
  cost: number;
  /** Key of the previous hex on the shortest path; null for the start. */
  from: string | null;
}

/**
 * Hexes a walker starting at `start` can reach with `budget` movement, by hex key.
 * Units cannot be walked through unless `ignoreUnits` is set (used for
 * "how far is it really" estimates). Every step costs 1.
 */
export function walkDistances(
  state: CombatState,
  start: Hex,
  budget: number,
  options: { ignoreUnits?: boolean } = {},
): Map<string, Reach> {
  const out = new Map<string, Reach>([[hexKey(start), { hex: start, cost: 0, from: null }]]);
  let frontier: Hex[] = [start];
  for (let cost = 1; cost <= budget && frontier.length > 0; cost++) {
    const next: Hex[] = [];
    for (const h of frontier) {
      for (const n of hexNeighbors(h)) {
        const key = hexKey(n);
        if (out.has(key) || !inArena(state, n) || isBlocked(state, n)) continue;
        if (!options.ignoreUnits && unitAt(state, n)) continue;
        out.set(key, { hex: n, cost, from: hexKey(h) });
        next.push(n);
      }
    }
    frontier = next;
  }
  return out;
}
