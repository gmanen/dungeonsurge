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
import type { StatusFlag } from "@dungeonsurge/content";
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
  /** Hexes with temporary terrain on the way kept to each hex, itself included. */
  const crossed = new Map<string, number>([[hexKey(start), 0]]);
  // Cheapest first, one bucket of hexes per cost. On plain ground this is a breadth-first walk.
  const buckets: Hex[][] = [[start]];
  for (let cost = 0; cost < buckets.length && cost < budget; cost++) {
    for (const h of buckets[cost] ?? []) {
      const from = hexKey(h);
      if (out.get(from)?.cost !== cost) continue; // a cheaper way was found since
      for (const n of hexNeighbors(h)) {
        const key = hexKey(n);
        if (!inArena(state, n) || isBlocked(state, n)) continue;
        if (!options.ignoreUnits && unitAt(state, n)) continue;
        const total = cost + stepCost(state, n);
        if (total > budget) continue;
        const terrain = (crossed.get(from) ?? 0) + (key in state.arena.terrain ? 1 : 0);
        const known = out.get(key);
        if (known) {
          const better =
            total < known.cost || (total === known.cost && terrain < (crossed.get(key) ?? 0));
          if (!better) continue;
        }
        out.set(key, { hex: n, cost: total, from });
        crossed.set(key, terrain);
        // On a tie the hex already waits in its bucket.
        if (known?.cost !== total) (buckets[total] ??= []).push(n);
      }
    }
  }
  return out;
}
