/**
 * Sight and light on the dungeon map (Guillaume, 18 Dec 2026: the player sees
 * only what the characters see, limited by line of sight and light).
 *
 * Line of sight: nothing solid strictly between two hexes. Solid here: rock, and props that block sight (a
 * bookcase, a pillar; not a crate).
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import { worldToHex } from "../space.ts";
import type { Hex } from "../hex.ts";
import type { HexKey } from "../grid.ts";
import type { DungeonMap, RunState } from "../run/types.ts";
import { cellNeighbors, cellOf, cellOfHex, lineIsClear, type Cell } from "./cells.ts";
import { floorIndex, keyOfCell, propIndex, solidTest } from "./lookup.ts";

/** Hexes a move can enter: floor, no blocking prop. */
export function isWalkable(content: Content, map: DungeonMap, h: Hex): boolean {
  const c = cellOfHex(h);
  return floorIndex(map).floor.has(c) && !propIndex(content, map).blocksMove.has(c);
}

/** Line of sight between two world hexes: rock and sight-blocking props stop it. */
export function seesHex(content: Content, map: DungeonMap, from: Hex, to: Hex): boolean {
  const solid = solidTest(floorIndex(map), propIndex(content, map));
  return lineIsClear(solid, from.q, from.r, to.q, to.r);
}

/** Where the standing party members are, in party order (`member` is the party index). */
export function memberHexes(state: RunState): Array<{ member: number; hex: Hex }> {
  return state.party.flatMap((m, member) => (m.downed ? [] : [{ member, hex: worldToHex(m.pos) }]));
}

function litCells(content: Content, state: RunState, members: readonly Hex[]): Set<Cell> {
  const map = state.map;
  const floor = floorIndex(map);
  const lit = new Set(propIndex(content, map).lit);
  const radius = content.rules.run.explore.torchRadius;
  for (const m of members) {
    for (let dq = -radius; dq <= radius; dq++) {
      for (let dr = Math.max(-radius, -dq - radius); dr <= Math.min(radius, -dq + radius); dr++) {
        const c = cellOf(m.q + dq, m.r + dr);
        if (floor.floor.has(c) || floor.wallSet.has(c)) lit.add(c);
      }
    }
  }
  return lit;
}

/**
 * Hexes lit now: within `explore.torchRadius` of a standing party member
 * (torches), or within a light prop's radius and in its line of sight.
 * Floor and wall hexes only.
 */
export function litHexes(content: Content, state: RunState): Set<HexKey> {
  const floor = floorIndex(state.map);
  const members = memberHexes(state).map((m) => m.hex);
  const out = new Set<HexKey>();
  for (const c of litCells(content, state, members)) out.add(keyOfCell(floor, c));
  return out;
}

/**
 * What the party sees now (the player sees nothing else, Guillaume): hexes in
 * a standing member's line of sight within `explore.sightRange` that are lit,
 * plus every hex next to a member. Walls (rock next to a visible floor hex)
 * count as seen. A collapse is seen whole or not at all: it is one heap higher
 * than a person, and with only its foot in sight it would look like the dark,
 * where there may be a way on.
 */
export function visibleHexes(content: Content, state: RunState): Set<HexKey> {
  const map = state.map;
  const floor = floorIndex(map);
  const props = propIndex(content, map);
  const solid = solidTest(floor, props);
  const members = memberHexes(state).map((m) => m.hex);
  const lit = litCells(content, state, members);
  const range = content.rules.run.explore.sightRange;
  const seen = new Set<Cell>();
  for (const m of members) {
    const own = cellOfHex(m);
    seen.add(own);
    for (const n of cellNeighbors(own)) seen.add(n);
    for (let dq = -range; dq <= range; dq++) {
      for (let dr = Math.max(-range, -dq - range); dr <= Math.min(range, -dq + range); dr++) {
        const c = cellOf(m.q + dq, m.r + dr);
        if (seen.has(c) || !floor.floor.has(c) || !lit.has(c)) continue;
        if (lineIsClear(solid, m.q, m.r, m.q + dq, m.r + dr)) seen.add(c);
      }
    }
  }
  const collapse = indexContent(content).biomes.get(map.biome)?.layout.collapse.prop;
  // Like a wall, a collapse is seen with the floor at its foot. A Set also goes
  // over what is added on the way, so this follows the heap to its end.
  if (collapse) {
    for (const c of seen) {
      for (const n of cellNeighbors(c)) if (props.propAt.get(n)?.prop === collapse) seen.add(n);
    }
  }
  const out = new Set<HexKey>();
  for (const c of seen) {
    if (!floor.floor.has(c)) continue;
    out.add(keyOfCell(floor, c));
    // A hidden way is taken for a piece of the wall: seen with the floor in front of it, and nothing beside it for its sake.
    if (props.disguised.has(c)) continue;
    for (const n of cellNeighbors(c))
      if (floor.wallSet.has(n) || props.disguised.has(n)) out.add(keyOfCell(floor, n));
  }
  // A member standing next to rock sees that rock even with no floor beyond it.
  for (const c of seen) if (floor.wallSet.has(c)) out.add(keyOfCell(floor, c));
  return out;
}
