import { findsIn, indexContent } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  createRng,
  generateDungeon,
  hexDistance,
  hexFromKey,
  hexKey,
  hexNeighbors,
  isWalkable,
  visibleHexes,
  type DungeonMap,
  type Hex,
} from "../../src/index.ts";
import { turned } from "../../src/run/puzzles.ts";
import { content, disc, exploring, handMap, opened, SEEDS } from "./helpers.ts";

const index = indexContent(content);
const WITH_SECRETS = content.territories.filter((t) => t.secrets);
const made = new Map<string, ReturnType<typeof generateDungeon>>();
const PARTY = ["blacksmith", "tailor"];
/** Every dungeon of the territories that hide something, for a party with a blacksmith and a tailor. */
const dungeons = WITH_SECRETS.flatMap((territory) =>
  SEEDS.slice(0, 80).map((seed) => ({
    territory,
    secrets: territory.secrets!,
    where: `${territory.id}, seed ${seed}`,
    get it() {
      const key = `${territory.id}:${seed}`;
      let d = made.get(key);
      if (!d) made.set(key, (d = generateDungeon(content, territory.id, createRng(seed), PARTY)));
      return d;
    },
  })),
);

const reach = (map: DungeonMap, shut: (h: Hex) => boolean = () => false): Set<string> => {
  const seen = new Set([hexKey(map.start)]);
  for (const key of seen)
    for (const n of hexNeighbors(hexFromKey(key)))
      if (isWalkable(content, map, n) && !shut(n)) seen.add(hexKey(n));
  return seen;
};
const trapOf = (prop: string) => content.traps.find((t) => t.prop === prop);

describe("what a dungeon hides", () => {
  it("is as much as the territory says", () => {
    for (const { it: dungeon, secrets, where } of dungeons) {
      const { map, puzzles } = dungeon;
      const locks = new Set(secrets.locked.rooms.map((r) => r.door));
      const events = new Set(content.events.map((e) => e.prop));
      const walls = new Set(secrets.hidden.doors.map((d) => d.door));
      for (const [kind, n] of [
        ["hidden", map.props.filter((p) => walls.has(p.prop)).length],
        ["locked", map.props.filter((p) => locks.has(p.prop)).length],
        ["puzzles", puzzles.length],
        ["traps", map.props.filter((p) => trapOf(p.prop)).length],
        ["events", map.props.filter((p) => events.has(p.prop)).length],
      ] as const) {
        expect(n, `${where}: ${kind}`).toBeGreaterThanOrEqual(secrets[kind].count.min);
        expect(n, `${where}: ${kind}`).toBeLessThanOrEqual(secrets[kind].count.max);
      }
    }
  });

  it("is never needed: everything else can be reached with every such way shut and every trap left alone", () => {
    for (const { it: dungeon, where } of dungeons) {
      const { map } = dungeon;
      const traps = new Set(map.props.filter((p) => trapOf(p.prop)).map((p) => hexKey(p.hex)));
      const seen = reach(map, (h) => traps.has(hexKey(h)));
      for (const room of Object.values(map.rooms).filter((r) => !r.behind))
        for (const key of room.hexes)
          if (isWalkable(content, map, hexFromKey(key)) && !traps.has(key))
            expect(seen.has(key), `${where}: ${room.id} at ${key}`).toBe(true);
    }
  });

  it("lies behind its door and nowhere else, and is reached once that is open", () => {
    for (const { it: dungeon, where } of dungeons) {
      const { map } = dungeon;
      const [shut, open] = [reach(map), reach(opened(map))];
      for (const room of Object.values(map.rooms)) {
        if (!room.behind) continue;
        expect(room.links).toEqual([]);
        expect(
          room.hexes.some((k) => shut.has(k)),
          where,
        ).toBe(false);
        for (const key of room.hexes)
          if (isWalkable(content, map, hexFromKey(key))) expect(open.has(key), where).toBe(true);
        const door = map.props.find((p) => p.id === room.behind!.door)!;
        const from = new Set(map.rooms[room.behind.from]!.hexes);
        expect(hexNeighbors(door.hex).some((n) => from.has(hexKey(n)))).toBe(true);
        expect(from.has(hexKey(map.rooms[map.end]!.centre))).toBe(false);
      }
    }
  });

  it("is mostly behind doors that somebody of the party can open", () => {
    let fits = 0;
    let all = 0;
    for (const { it: dungeon } of dungeons)
      for (const p of dungeon.map.props) {
        const craft = index.props.get(p.prop)?.door?.craft;
        if (craft === undefined) continue;
        all++;
        if (PARTY.includes(craft)) fits++;
      }
    expect(fits / all).toBeGreaterThan(0.6);
    expect(fits / all).toBeLessThan(0.95);
  });

  it("has puzzles that can be solved, with every piece and every clue where the party gets to it", () => {
    const kinds = new Set<string>();
    for (const { it: dungeon, where } of dungeons) {
      const { map, puzzles } = dungeon;
      const seen = reach(map);
      const at = (id: string) => map.props.find((p) => p.id === id)!;
      const roomOf = (h: Hex) =>
        Object.values(map.rooms).find((r) => r.hexes.includes(hexKey(h)))!.id;
      for (const p of puzzles) {
        const puzzle = index.puzzles.get(p.puzzle)!;
        kinds.add(puzzle.rule.kind);
        expect(at(p.door).prop, where).toBe(puzzle.door);
        const behind = Object.values(map.rooms).find((r) => r.behind?.door === p.door)!;
        for (const id of p.pieces) {
          const { hex, prop } = at(id);
          expect(index.props.get(prop)!.puzzle, where).toBe(p.puzzle);
          expect(hexNeighbors(hex).some((n) => seen.has(hexKey(n)))).toBe(true);
          // Pieces stand where the door is; signs somewhere else.
          expect(roomOf(hex) === behind.behind!.from, where).toBe(puzzle.rule.kind !== "dials");
        }
        if (puzzle.rule.kind === "order")
          expect([...p.answer].sort()).toEqual(p.pieces.map((_, i) => i));
        if (puzzle.rule.kind === "dials") {
          expect(p.answer).toHaveLength(puzzle.rule.dials);
          expect(p.at).not.toEqual(p.answer);
          expect(new Set(p.pieces.map((id) => roomOf(at(id).hex))).size).toBe(puzzle.rule.dials);
        }
        if (puzzle.rule.kind === "lights") {
          expect(p.at.every(Boolean), where).toBe(false);
          // Whichever of them are touched, once each: one way lights them all.
          const ways = Array.from({ length: 2 ** p.at.length }, (_, way) =>
            p.at.reduce<number[]>((row, _, i) => ((way >> i) & 1 ? turned(row, i) : row), p.at),
          );
          expect(
            ways.some((row) => row.every(Boolean)),
            where,
          ).toBe(true);
        }
      }
      // No piece stands about without a door.
      const known = new Set(puzzles.flatMap((p) => [p.door, ...p.pieces]));
      for (const p of map.props)
        if (index.props.get(p.prop)?.puzzle) expect(known.has(p.id), where).toBe(true);
    }
    expect(kinds).toEqual(new Set(["order", "lights", "dials"]));
  });

  it("has the signs for its dials carved no long walk from the door", () => {
    const walks: number[] = [];
    for (const { it: dungeon } of dungeons)
      for (const p of dungeon.puzzles) {
        if (index.puzzles.get(p.puzzle)!.rule.kind !== "dials") continue;
        const at = (id: string) => dungeon.map.props.find((o) => o.id === id)!.hex;
        const floor = new Set(dungeon.map.floor);
        const steps = new Map([[hexKey(at(p.door)), 0]]);
        for (const [key, n] of steps)
          for (const next of hexNeighbors(hexFromKey(key)).map(hexKey))
            if (floor.has(next) && !steps.has(next)) steps.set(next, n + 1);
        walks.push(...p.pieces.map((id) => steps.get(hexKey(at(id)))!));
      }
    walks.sort((a, b) => a - b);
    expect(walks[walks.length >> 1]).toBeLessThan(28);
    expect(walks.at(-1)).toBeLessThan(75);
  });

  it("holds in every run what quests may ask for", () => {
    for (const { it: dungeon, territory, where } of dungeons) {
      const { map } = dungeon;
      const kinds = new Set<string | undefined>();
      for (const room of Object.values(map.rooms)) kinds.add(index.rooms.get(room.template)?.find);
      for (const { prop: id } of map.props) {
        const prop = index.props.get(id);
        kinds.add(prop?.hidden ? index.props.get(prop.hidden.becomes)?.find : prop?.find);
        kinds.add(index.events.get(prop?.event ?? "")?.find);
      }
      for (const kind of findsIn(content, territory.id))
        expect(kinds.has(kind), `${where}: ${kind}`).toBe(true);
    }
  });

  it("is not there at all on somebody's first way down", () => {
    const first = content.territories.find((t) => t.newcomers)!;
    const { map } = generateDungeon(content, first.id, createRng(3));
    expect(first.secrets).toBeUndefined();
    expect(map.props.some((p) => index.props.get(p.prop)?.hidden)).toBe(false);
  });
});

describe("traps and odd encounters", () => {
  it("lie away from the start, from monsters and from each other", () => {
    for (const { it: dungeon, where } of dungeons) {
      const { map, groups } = dungeon;
      const traps = map.props.filter((p) => trapOf(p.prop));
      traps.forEach((t, i) => {
        expect(hexDistance(t.hex, map.start), where).toBeGreaterThanOrEqual(5);
        for (const other of traps.slice(i + 1))
          expect(hexDistance(t.hex, other.hex), where).toBeGreaterThanOrEqual(6);
        for (const g of groups.filter((x) => x.state === "asleep"))
          for (const m of g.monsters)
            expect(hexDistance(t.hex, m.home), where).toBeGreaterThanOrEqual(4);
      });
    }
  });

  it("keeps those who wait at an odd encounter out of sight, in the same room", () => {
    let waiting = 0;
    for (const { it: dungeon, where } of dungeons) {
      const { map, groups } = dungeon;
      for (const g of groups.filter((x) => x.state === "hidden")) {
        waiting++;
        const prop = map.props.find((p) => p.id === g.event)!;
        expect(index.props.get(prop.prop)?.event, where).toBeDefined();
        const homes = g.monsters.map((m) => hexKey(m.home));
        expect(new Set(homes).size, where).toBe(homes.length);
        for (const m of g.monsters) {
          expect(map.rooms[g.room]!.hexes).toContain(hexKey(m.home));
          expect(isWalkable(content, map, m.home), where).toBe(true);
        }
      }
    }
    expect(waiting).toBeGreaterThan(20);
  });
});

describe("what gives hidden things away", () => {
  /** The signs of a hidden thing that lie near it. */
  const signsOf = (map: DungeonMap, at: Hex, prop: string) =>
    map.props.filter((p) =>
      index.props
        .get(prop)!
        .hidden!.signs.props.some((s) => s.prop === p.prop && hexDistance(p.hex, at) <= s.within),
    );

  it("lies near every hidden door and every trap, on open floor", () => {
    for (const { it: dungeon, where } of dungeons) {
      const { map } = dungeon;
      for (const { prop, hex } of map.props) {
        if (!index.props.get(prop)?.hidden) continue;
        const signs = signsOf(map, hex, prop);
        expect(signs.length, `${where}: ${prop} at ${hexKey(hex)}`).toBeGreaterThan(0);
        for (const sign of signs) expect(isWalkable(content, map, sign.hex), where).toBe(true);
      }
    }
  });

  it("is turned towards it, or lies along the row in which a blade strikes", () => {
    let turnedTo = 0;
    for (const { it: dungeon } of dungeons)
      for (const { prop, hex, faces } of dungeon.map.props) {
        if (!index.props.get(prop)?.hidden) continue;
        const line = trapOf(prop)?.line !== undefined;
        for (const sign of signsOf(dungeon.map, hex, prop)) {
          if (sign.faces === undefined || hexDistance(sign.hex, hex) !== 1) continue;
          if (line) expect(sign.faces).toBe(faces);
          else {
            // `faces` counts clockwise from the east.
            const [q, r] = [
              [1, 0],
              [0, 1],
              [-1, 1],
              [-1, 0],
              [0, -1],
              [1, -1],
            ][sign.faces] as [number, number];
            const to = { q: sign.hex.q + q, r: sign.hex.r + r };
            if (hexKey(to) === hexKey(hex)) turnedTo++;
          }
        }
      }
    expect(turnedTo).toBeGreaterThan(200);
  });

  it("lies here and there where there is no trap, so that it makes one careful and not certain", () => {
    const signs = new Set(
      content.traps.flatMap((t) => index.props.get(t.prop)!.hidden!.signs.props.map((s) => s.prop)),
    );
    // Those that lie nowhere else.
    for (const room of [...content.scenes.flatMap((s) => s.pieces.map((p) => p.prop))])
      signs.delete(room);
    let harmless = 0;
    for (const { it: dungeon } of dungeons) {
      const traps = dungeon.map.props.filter((p) => trapOf(p.prop));
      for (const p of dungeon.map.props)
        if (
          signs.has(p.prop) &&
          p.faces !== undefined &&
          traps.every((t) => hexDistance(t.hex, p.hex) > 3)
        )
          harmless++;
    }
    expect(harmless).toBeGreaterThan(dungeons.length / 2);
  });
});

describe("where a trap lies", () => {
  it("is one of the places it is made for", () => {
    for (const { it: dungeon, where } of dungeons) {
      const { map } = dungeon;
      const doors = new Set(Object.values(map.rooms).flatMap((r) => r.behind?.door ?? []));
      const shut = new Set(map.props.filter((p) => doors.has(p.id)).map((p) => hexKey(p.hex)));
      // The doors are hung last of all.
      const open = (h: Hex) => isWalkable(content, map, h) || shut.has(hexKey(h));
      const inRoom = (h: Hex) => Object.values(map.rooms).some((r) => r.hexes.includes(hexKey(h)));
      const ways = [
        [1, 0],
        [0, 1],
        [-1, 1],
      ] as const;
      const by = (h: Hex, [q, r]: readonly [number, number], n: number) => ({
        q: h.q + q * n,
        r: h.r + r * n,
      });
      const fits: Record<string, (h: Hex) => boolean> = {
        doorway: (h) =>
          hexNeighbors(h).some((n) => open(n) && inRoom(n) !== inRoom(h)) || !inRoom(h),
        corridor: (h) => !inRoom(h),
        treasure: (h) =>
          map.props.some((p) => index.props.get(p.prop)?.chest && hexDistance(p.hex, h) <= 2),
        "long-row": (h) =>
          ways.some((way) => {
            let n = 1;
            for (const to of [1, -1]) for (let k = to; open(by(h, way, k)); k += to) n++;
            return n >= 6;
          }),
        gap: (h) => ways.some((way) => !open(by(h, way, 1)) && !open(by(h, way, -1))),
      };
      for (const { prop, hex } of map.props) {
        const trap = trapOf(prop);
        if (!trap) continue;
        const known = trap.places.filter((p) => fits[p.place]);
        // Whether a way leads nowhere is the generator's to know.
        if (known.length < trap.places.length) continue;
        expect(
          known.some((p) => fits[p.place]!(hex)),
          `${where}: ${trap.id} at ${hexKey(hex)}`,
        ).toBe(true);
      }
    }
  });
});

describe("a way nobody has noticed", () => {
  it("is seen together with the floor in front of it, like any wall", () => {
    const wall = WITH_SECRETS[0]!.secrets!.hidden.doors[0]!.door;
    const { torchRadius } = content.rules.run.explore;
    // At the very edge of the light, where the floor before it is seen and its own hex is not lit.
    const floor = Array.from({ length: torchRadius + 1 }, (_, q) => ({ q, r: 0 }));
    const door = { q: torchRadius + 1, r: 0 };
    const map = handMap([...floor, door], [{ prop: wall, hex: door }]);
    expect(visibleHexes(content, exploring(map, [{ q: 0, r: 0 }])).has(hexKey(door))).toBe(true);
  });

  it("looks like the wall it is in: nothing beside it shows for its sake", () => {
    const wall = WITH_SECRETS[0]!.secrets!.hidden.doors[0]!.door;
    const door = { q: 0, r: -3 };
    const passage = [door, { q: 1, r: -4 }, { q: 2, r: -5 }];
    const map = handMap([...disc({ q: 0, r: 0 }, 2), ...passage], [{ prop: wall, hex: door }]);
    const seen = visibleHexes(content, exploring(map, [{ q: 0, r: 0 }]));
    const room = new Set(disc({ q: 0, r: 0 }, 3).map(hexKey));
    expect(seen.has(hexKey(door))).toBe(true);
    expect([...seen].filter((k) => !room.has(k))).toEqual([]);
  });
});
