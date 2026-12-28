/** Helpers for map tests: generated dungeons by seed, and small hand-made maps for sight and light. */
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  createRng,
  generateDungeon,
  hexFromKey,
  hexKey,
  hexNeighbors,
  hexToWorld,
  hexesWithin,
  type DungeonMap,
  type Hex,
  type MonsterGroup,
  type RunState,
} from "../../src/index.ts";
import { content } from "../helpers.ts";

export const TERRITORY = "upper-warrens";
export const SEEDS = Array.from({ length: 150 }, (_, i) => i + 1);

const generated = new Map<number, { map: DungeonMap; groups: MonsterGroup[] }>();
/** The upper warrens' dungeon for a seed (remembered: tests only read it). */
export function dungeon(seed: number): { map: DungeonMap; groups: MonsterGroup[] } {
  let d = generated.get(seed);
  if (!d) {
    d = generateDungeon(content, TERRITORY, createRng(seed));
    generated.set(seed, d);
  }
  return d;
}

/** The same dungeon with every shut way open. */
export const opened = (map: DungeonMap): DungeonMap => ({
  ...map,
  floor: [...map.floor],
  props: map.props.map((p) => {
    const { props } = indexContent(content);
    const prop = props.get(p.prop);
    const seen = prop?.hidden ? props.get(prop.hidden.becomes) : prop;
    return { ...p, prop: seen?.door?.opens ?? p.prop };
  }),
});

/** The same dungeon without anything behind a shut way: what nobody can miss. */
export function openWays(map: DungeonMap): DungeonMap {
  const doors = new Set(Object.values(map.rooms).flatMap((r) => r.behind?.door ?? []));
  const reached = new Set([hexKey(map.start)]);
  const floor = new Set(map.floor);
  for (const p of map.props) if (doors.has(p.id)) floor.delete(hexKey(p.hex));
  for (const key of reached)
    for (const n of hexNeighbors(hexFromKey(key)).map(hexKey)) if (floor.has(n)) reached.add(n);
  return {
    ...map,
    floor: map.floor.filter((k) => reached.has(k)),
    props: map.props.filter(
      (p) => reached.has(hexKey(p.hex)) || hexNeighbors(p.hex).some((n) => reached.has(hexKey(n))),
    ),
  };
}

/** A hand-made map: these floor hexes, these props, one room "r0" holding every floor hex. */
export function handMap(
  floor: readonly Hex[],
  props: Array<{ prop: string; hex: Hex }> = [],
): DungeonMap {
  const keys = [...new Set(floor.map(hexKey))].sort();
  return {
    biome: "dungeon",
    floor: keys,
    rooms: {
      r0: {
        id: "r0",
        template: "quiet-hall",
        centre: floor[0] ?? { q: 0, r: 0 },
        hexes: keys,
        links: [],
        path: { main: true, leg: 0 },
        forced: false,
        seen: false,
        visited: false,
        surveyed: false,
      },
    },
    entrance: "r0",
    start: floor[0] ?? { q: 0, r: 0 },
    props: props.map((p, i) => ({ id: `p${i}`, ...p })),
    legs: [{ heading: "north", rooms: 1 }],
    end: "r0",
  };
}

/** A straight corridor of floor hexes from (0, 0) eastwards. */
export const line = (length: number, r = 0): Hex[] => Array.from({ length }, (_, q) => ({ q, r }));

/** A disc of floor. */
export const disc = (centre: Hex, radius: number): Hex[] => hexesWithin(centre, radius);

/** Just enough of a run to ask what the party sees: members standing on these hexes. */
export function exploring(
  map: DungeonMap,
  members: readonly Hex[],
  downed: number[] = [],
): RunState {
  return {
    map,
    party: members.map((h, i) => ({ pos: hexToWorld(h), downed: downed.includes(i) })),
    fight: null,
  } as unknown as RunState;
}

/** The same content with one explore rule changed. */
export function withExplore(patch: Partial<Content["rules"]["run"]["explore"]>): Content {
  const c = JSON.parse(JSON.stringify(content)) as Content;
  Object.assign(c.rules.run.explore, patch);
  return c;
}

export { content };

/** Milliseconds, for the speed checks (the tests' type setup has no DOM or Node globals). */
export const now = (): number =>
  (globalThis as unknown as { performance: { now(): number } }).performance.now();
