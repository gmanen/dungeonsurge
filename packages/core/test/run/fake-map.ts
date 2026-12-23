/**
 * Stand-ins for the map work's sight and walking functions (src/run/api.ts,
 * "Map"), for run tests on hand-made maps. A run test file swaps them in with
 *
 *   vi.mock("../../src/run/geometry.ts", () => import("./fake-map.ts"));
 *
 * They follow the contract's doc comments in the simplest way: walkable =
 * floor without a blocking prop; sight = no rock or sight-blocking prop
 * strictly between two hexes; lit = within the torch
 * radius of a standing member, or within a light's radius and in its sight;
 * visible = lit and in a standing member's sight within `sightRange`, or
 * next to a member, plus the rock next to what is visible.
 *
 * This file imports nothing from src/run (vi.mock factories must not).
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import { worldToHex } from "../../src/space.ts";
import { hexesWithin, hexKey, hexLine, hexNeighbors, type Hex } from "../../src/hex.ts";
import type { HexKey } from "../../src/grid.ts";
import type { DungeonMap, RunState } from "../../src/run/types.ts";

interface Cached {
  floor: Set<HexKey>;
  blocksMove: Set<HexKey>;
  blocksSight: Set<HexKey>;
}
const cache = new WeakMap<DungeonMap, Cached>();

function sets(content: Content, map: DungeonMap): Cached {
  let c = cache.get(map);
  if (!c) {
    const props = indexContent(content).props;
    c = { floor: new Set(map.floor), blocksMove: new Set(), blocksSight: new Set() };
    for (const placed of map.props) {
      const prop = props.get(placed.prop);
      if (prop?.blocksMove) c.blocksMove.add(hexKey(placed.hex));
      if (prop?.blocksSight) c.blocksSight.add(hexKey(placed.hex));
    }
    cache.set(map, c);
  }
  return c;
}

export function generateDungeon(): never {
  throw new Error("generateDungeon is not built yet (hand-made maps in this test)");
}

export function isWalkable(content: Content, map: DungeonMap, h: Hex): boolean {
  const c = sets(content, map);
  const key = hexKey(h);
  return c.floor.has(key) && !c.blocksMove.has(key);
}

export function seesHex(content: Content, map: DungeonMap, from: Hex, to: Hex): boolean {
  const c = sets(content, map);
  return hexLine(from, to)
    .slice(1, -1)
    .every((h) => c.floor.has(hexKey(h)) && !c.blocksSight.has(hexKey(h)));
}

const standing = (state: RunState): Hex[] =>
  state.party.flatMap((m) => (m.downed ? [] : [worldToHex(m.pos)]));

export function litHexes(content: Content, state: RunState): Set<HexKey> {
  const lit = new Set<HexKey>();
  const { torchRadius } = content.rules.run.explore;
  for (const h of standing(state)) for (const x of hexesWithin(h, torchRadius)) lit.add(hexKey(x));
  const props = indexContent(content).props;
  for (const placed of state.map.props) {
    const light = props.get(placed.prop)?.light;
    if (!light) continue;
    for (const x of hexesWithin(placed.hex, light.radius)) {
      if (seesHex(content, state.map, placed.hex, x)) lit.add(hexKey(x));
    }
  }
  return lit;
}

export function visibleHexes(content: Content, state: RunState): Set<HexKey> {
  const { floor } = sets(content, state.map);
  const { sightRange } = content.rules.run.explore;
  const lit = litHexes(content, state);
  const out = new Set<HexKey>();
  for (const m of standing(state)) {
    for (const h of hexesWithin(m, sightRange)) {
      const key = hexKey(h);
      if (floor.has(key) && lit.has(key) && seesHex(content, state.map, m, h)) out.add(key);
    }
  }
  for (const m of state.party) {
    const h = worldToHex(m.pos);
    for (const x of [h, ...hexNeighbors(h)]) if (floor.has(hexKey(x))) out.add(hexKey(x));
  }
  for (const key of [...out]) {
    const [q, r] = key.split(",").map(Number);
    for (const n of hexNeighbors({ q: q ?? 0, r: r ?? 0 })) {
      if (!floor.has(hexKey(n))) out.add(hexKey(n));
    }
  }
  return out;
}
