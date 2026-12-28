import { FRONT_BITE, frontBite, indexContent } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  corridorHexes,
  createRng,
  generateDungeon,
  hexDistance,
  hexFromKey,
  hexKey,
  hexNeighbors,
  hexToWorld,
  isWalkable,
  roomAt,
  type DungeonMap,
  type Heading,
  type Room,
} from "../../src/index.ts";
import { cellOfHex } from "../../src/map/cells.ts";
import { sturdy } from "../../src/map/outline.ts";
import { content, dungeon, opened, openWays, SEEDS, TERRITORY, now } from "./helpers.ts";

const index = indexContent(content);
const territory = index.territories.get(TERRITORY)!;
const props = index.props;
const fallen = index.biomes.get(territory.biome)!.layout.collapse;
const OPPOSITE: Record<Heading, Heading> = {
  north: "south",
  south: "north",
  east: "west",
  west: "east",
};
const AHEAD: Record<Heading, { x: number; y: number }> = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 },
};

/** The rooms anybody finds: those behind shut ways have tests of their own (secrets.test.ts). */
const rooms = (map: DungeonMap): Room[] =>
  Object.values(map.rooms)
    .filter((r) => !r.behind)
    .sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
const mainRooms = (map: DungeonMap) =>
  rooms(map).filter((r) => r.path.main && r.id !== map.entrance);
const branchOf = (map: DungeonMap, b: number) =>
  rooms(map).filter((r) => !r.path.main && r.path.branch === b);
const branchCount = (map: DungeonMap) =>
  new Set(rooms(map).flatMap((r) => (r.path.main ? [] : [r.path.branch]))).size;
const templateRoom = (map: DungeonMap, template: string) =>
  rooms(map).find((r) => r.template === template)!;
const forcedRoom = (place: string) => territory.forced.find((f) => f.place === place)!.room;

describe("the dungeon's shape", () => {
  it("has the entrance, the legs' rooms and the side paths' rooms, as the territory says", () => {
    for (const seed of SEEDS) {
      const { map } = dungeon(seed);
      expect(map.legs.length).toBeGreaterThanOrEqual(territory.path.legs.min);
      expect(map.legs.length).toBeLessThanOrEqual(territory.path.legs.max);
      const { path } = territory;
      if (!("roomsPerLeg" in path)) throw new Error("this territory names its rooms");
      for (const leg of map.legs) {
        expect(leg.rooms).toBeGreaterThanOrEqual(path.roomsPerLeg.min);
        expect(leg.rooms).toBeLessThanOrEqual(path.roomsPerLeg.max);
      }
      const branches = branchCount(map);
      expect(branches).toBeGreaterThanOrEqual(territory.branches.count.min);
      expect(branches).toBeLessThanOrEqual(territory.branches.count.max);
      let sideRooms = 0;
      for (let b = 0; b < branches; b++) {
        const n = branchOf(map, b).length;
        expect(n).toBeGreaterThanOrEqual(territory.branches.rooms.min);
        expect(n).toBeLessThanOrEqual(territory.branches.rooms.max);
        sideRooms += n;
      }
      const legRooms = map.legs.reduce((n, l) => n + l.rooms, 0);
      expect(rooms(map)).toHaveLength(1 + legRooms + sideRooms);
      expect(mainRooms(map)).toHaveLength(legRooms);
      expect(map.rooms[map.entrance]!.template).toBe(territory.entrance);
    }
  });

  it("leaves no deep hole in the front of a room, where the player would look into the dark", () => {
    for (const seed of SEEDS)
      for (const room of rooms(dungeon(seed).map))
        expect(frontBite(room.hexes.map(hexFromKey)), `${seed} ${room.id}`).toBeLessThanOrEqual(
          FRONT_BITE,
        );
  });

  it("never turns straight back, nor keeps going the same way, from one leg to the next", () => {
    for (const seed of SEEDS) {
      const { legs } = dungeon(seed).map;
      for (let i = 1; i < legs.length; i++) {
        expect(legs[i]!.heading).not.toBe(legs[i - 1]!.heading);
        expect(legs[i]!.heading).not.toBe(OPPOSITE[legs[i - 1]!.heading]);
      }
    }
  });

  it("advances each leg's rooms the leg's way, one room after the other", () => {
    for (const seed of SEEDS) {
      const { map } = dungeon(seed);
      let prev = map.rooms[map.entrance]!;
      for (const room of mainRooms(map)) {
        const leg = map.legs[(room.path as { leg: number }).leg]!;
        const a = hexToWorld(prev.centre);
        const b = hexToWorld(room.centre);
        const ahead = AHEAD[leg.heading];
        const along = (b.x - a.x) * ahead.x + (b.y - a.y) * ahead.y;
        const across = Math.abs((b.x - a.x) * ahead.y - (b.y - a.y) * ahead.x);
        expect(along).toBeGreaterThan(across * 0.5);
        prev = room;
      }
    }
  });

  it("joins each main-path room to the one before it, and each side path to the main path", () => {
    for (const seed of SEEDS) {
      const { map } = dungeon(seed);
      let prev = map.rooms[map.entrance]!;
      for (const room of mainRooms(map)) {
        expect(room.links).toContain(prev.id);
        expect(prev.links).toContain(room.id);
        prev = room;
      }
      for (let b = 0; b < branchCount(map); b++) {
        const first = branchOf(map, b)[0]!;
        expect(first.links.some((l) => map.rooms[l]!.path.main && l !== map.end)).toBe(true);
      }
    }
  });

  it("puts the boss room at the end of the main path", () => {
    for (const seed of SEEDS) {
      const { map } = dungeon(seed);
      const end = map.rooms[map.end]!;
      expect(index.rooms.get(end.template)!.boss).toBe(true);
      expect(end).toBe(mainRooms(map).at(-1));
      expect(end.template).toBe(forcedRoom("farthest"));
      expect(end.links).toHaveLength(1);
    }
  });

  it("puts the camp about halfway along the main path", () => {
    for (const seed of SEEDS) {
      const { map } = dungeon(seed);
      const main = mainRooms(map);
      const camp = main.findIndex((r) => r.template === forcedRoom("middle"));
      expect(camp).toBeGreaterThanOrEqual(0);
      expect(Math.abs(camp + 1 - main.length / 2)).toBeLessThanOrEqual(1);
    }
  });

  it("puts the treasure nook at the end of a side path, a dead end", () => {
    for (const seed of SEEDS) {
      const { map } = dungeon(seed);
      const nook = templateRoom(map, forcedRoom("branch"));
      expect(nook.path.main).toBe(false);
      expect(nook.forced).toBe(true);
      const branch = branchOf(map, (nook.path as { branch: number }).branch);
      expect(branch.at(-1)).toBe(nook);
      expect(nook.links).toHaveLength(1);
    }
  });

  it("never lets two rooms overlap or touch", () => {
    for (const seed of SEEDS) {
      const { map } = dungeon(seed);
      const owner = new Map<string, string>();
      for (const room of rooms(map)) {
        for (const key of room.hexes) {
          expect(owner.get(key)).toBeUndefined();
          owner.set(key, room.id);
        }
      }
      for (const [key, id] of owner) {
        for (const n of hexNeighbors(hexFromKey(key))) {
          const other = owner.get(hexKey(n));
          if (other) expect(other).toBe(id);
        }
      }
    }
  });

  it("gives rooms many outlines, and hardly ever two alike in one dungeon", () => {
    const outline = (room: Room) =>
      room.hexes
        .map(hexFromKey)
        .map((h) => hexKey({ q: h.q - room.centre.q, r: h.r - room.centre.r }))
        .sort()
        .join(" ");
    let alike = 0;
    let all = 0;
    for (const seed of SEEDS) {
      const { map } = dungeon(seed);
      const outlines = rooms(map).map(outline);
      all += outlines.length;
      alike += outlines.length - new Set(outlines).size;
      for (const room of rooms(map)) expect(room.hexes).toContain(hexKey(room.centre));
    }
    expect(alike / all).toBeLessThan(0.05);
  });

  it("never narrows a room to a single hex: whoever stands there can be walked round", () => {
    for (const seed of SEEDS.slice(0, 40)) {
      const { map } = dungeon(seed);
      for (const room of rooms(map))
        expect(
          sturdy(new Set(room.hexes.map((k) => cellOfHex(hexFromKey(k))))),
          `seed ${seed}, ${room.id}`,
        ).toBe(true);
    }
  });

  it("is the same dungeon for the same seed, and another for another seed", () => {
    const a = generateDungeon(content, TERRITORY, createRng(42));
    const b = generateDungeon(content, TERRITORY, createRng(42));
    expect(b).toEqual(a);
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
    const c = generateDungeon(content, TERRITORY, createRng(43));
    expect(c.map.floor).not.toEqual(a.map.floor);
  });

  it("says so in a sentence when the territory does not exist", () => {
    expect(() => generateDungeon(content, "nowhere", createRng(1))).toThrow(
      'There is no territory called "nowhere".',
    );
  });
});

describe("walking the dungeon", () => {
  it("lets the party reach every floor hex from the start, around the props that block", () => {
    for (const seed of SEEDS) {
      const map = opened(dungeon(seed).map);
      expect(isWalkable(content, map, map.start)).toBe(true);
      expect(roomAt(map, map.start)?.id).toBe(map.entrance);
      const seen = new Set([hexKey(map.start)]);
      const queue = [map.start];
      while (queue.length > 0) {
        const h = queue.pop()!;
        for (const n of hexNeighbors(h)) {
          const k = hexKey(n);
          if (seen.has(k) || !isWalkable(content, map, n)) continue;
          seen.add(k);
          queue.push(n);
        }
      }
      const walkable = map.floor.filter((k) => isWalkable(content, map, hexFromKey(k)));
      expect(seen.size).toBe(walkable.length);
    }
  });

  it("makes corridors two hexes wide, so one character standing in one never blocks the way", () => {
    expect(index.biomes.get(territory.biome)!.corridorWidth).toBe(2);
    for (const seed of SEEDS) {
      const map = openWays(dungeon(seed).map);
      const walkable = new Set(map.floor.filter((k) => isWalkable(content, map, hexFromKey(k))));
      const links = new Map(
        [...walkable].map((k) => [
          k,
          hexNeighbors(hexFromKey(k))
            .map(hexKey)
            .filter((n) => walkable.has(n)),
        ]),
      );
      for (const stand of corridorHexes(map).filter((k) => walkable.has(k))) {
        // Everybody else can still reach every other walkable hex.
        const from = [...links.get(stand)!][0]!;
        const seen = new Set([from, stand]);
        const queue = [from];
        while (queue.length > 0) {
          for (const k of links.get(queue.pop()!)!) {
            if (seen.has(k)) continue;
            seen.add(k);
            queue.push(k);
          }
        }
        expect(seen.size, `seed ${seed}, someone standing on ${stand}`).toBe(walkable.size);
      }
    }
  });

  it("never puts a prop that blocks on a corridor or in a doorway", () => {
    for (const seed of SEEDS) {
      const map = openWays(dungeon(seed).map);
      const corridor = new Set(corridorHexes(map));
      const floor = new Set(map.floor);
      for (const p of map.props) {
        if (!props.get(p.prop)!.blocksMove || p.prop === fallen.prop) continue;
        const key = hexKey(p.hex);
        if (!floor.has(key)) continue; // hung in a wall
        expect(corridor.has(key)).toBe(false);
        expect(hexNeighbors(p.hex).some((n) => corridor.has(hexKey(n)))).toBe(false);
      }
    }
  });
});

describe("collapses", () => {
  const heapsOf = (map: DungeonMap) =>
    new Set(map.props.filter((p) => p.prop === fallen.prop).map((p) => hexKey(p.hex)));

  it("close the way and the view, so that nobody looks for a way through", () => {
    expect(props.get(fallen.prop)!.blocksMove).toBe(true);
    expect(props.get(fallen.prop)!.blocksSight).toBe(true);
  });

  it("block some corridors, each with a heap across its whole width and a light before it", () => {
    let blocked = 0;
    for (const seed of SEEDS) {
      const { map } = dungeon(seed);
      const heaps = heapsOf(map);
      const inCorridor = new Set(corridorHexes(map));
      const stones = [...heaps].filter((k) => inCorridor.has(k));
      if (stones.length === 0) continue;
      blocked++;
      const lights = map.props.filter((p) => p.prop === fallen.light).map((p) => p.hex);
      for (const k of stones)
        expect(
          lights.some((l) => hexDistance(l, hexFromKey(k)) <= 4),
          `seed ${seed}, ${k}`,
        ).toBe(true);
    }
    expect(blocked / SEEDS.length).toBeGreaterThan(0.8);
  });

  it("take part of some rooms, never of a forced one, and leave most of the floor", () => {
    let hit = 0;
    let all = 0;
    for (const seed of SEEDS) {
      const { map } = dungeon(seed);
      const heaps = heapsOf(map);
      for (const room of rooms(map)) {
        const under = room.hexes.filter((k) => heaps.has(k)).length;
        if (room.forced) expect(under).toBe(0);
        else all++;
        if (under > 0) hit++;
        expect(under / room.hexes.length).toBeLessThanOrEqual(0.3);
      }
    }
    expect(hit / all).toBeGreaterThan(fallen.rooms * 0.5);
    expect(hit / all).toBeLessThan(fallen.rooms * 1.2);
  });
});

describe("what stands in the dungeon", () => {
  it("puts the stairs up in the entrance and the party next to them", () => {
    const camp = index.rooms.get(territory.entrance)!.camp!;
    for (const seed of SEEDS) {
      const { map } = dungeon(seed);
      const entrance = map.rooms[map.entrance]!;
      const stairs = map.props.filter((p) => p.prop === camp);
      expect(stairs).toHaveLength(1);
      expect(stairs[0]!.hex).toEqual(entrance.centre);
      expect(hexDistance(map.start, entrance.centre)).toBe(1);
    }
  });

  it("gives every room the camp and the sure chest its template asks for", () => {
    for (const seed of SEEDS) {
      const { map } = dungeon(seed);
      for (const room of rooms(map)) {
        const t = index.rooms.get(room.template)!;
        const inRoom = map.props
          .filter((p) => roomAt(map, p.hex)?.id === room.id)
          .map((p) => p.prop);
        if (t.camp) expect(inRoom).toContain(t.camp);
        if (t.chest?.chance === 1) expect(inRoom).toContain(t.chest.prop);
      }
    }
  });

  it("sets out a room's own furniture where its template says or a hex aside", () => {
    let pieces = 0;
    let asked = 0;
    for (const seed of SEEDS) {
      const { map } = dungeon(seed);
      for (const room of rooms(map)) {
        const { furniture } = index.rooms.get(room.template)!;
        if (!furniture) continue;
        const spots = furniture.map((f) => ({
          prop: f.prop,
          hex: { q: room.centre.q + f.at.q, r: room.centre.r + f.at.r },
        }));
        const there = map.props.filter((p) =>
          spots.some((s) => s.prop === p.prop && hexDistance(s.hex, p.hex) <= 1),
        );
        pieces += there.length;
        asked += furniture.length;
      }
    }
    expect(asked).toBeGreaterThan(0);
    // Doorways cost a few.
    expect(pieces / asked).toBeGreaterThan(0.9);
  });

  it("puts what stands along a wall against one, and seats at their table", () => {
    const table = index.scenes.get("meal-table")!;
    const near = table.pieces.filter((p) => p.prop === "stool").length;
    let tables = 0;
    for (const seed of SEEDS) {
      const { map } = dungeon(seed);
      const floor = new Set(map.floor);
      for (const p of map.props.filter((x) => x.prop === "bookcase"))
        expect(
          hexNeighbors(p.hex).some((n) => !floor.has(hexKey(n))),
          `seed ${seed}, ${hexKey(p.hex)}`,
        ).toBe(true);
      for (const t of map.props.filter((x) => x.prop === "table")) {
        tables++;
        const seats = map.props.filter(
          (p) => p.prop === "stool" && hexDistance(p.hex, t.hex) === 1,
        );
        expect(seats.length).toBeGreaterThanOrEqual(near);
      }
    }
    expect(tables).toBeGreaterThan(0);
  });

  it("gives a room that comes up again its other version", () => {
    let twice = 0;
    for (const seed of SEEDS) {
      const count = new Map<string, number>();
      for (const room of rooms(dungeon(seed).map))
        count.set(room.template, (count.get(room.template) ?? 0) + 1);
      for (const { id, again } of content.rooms) {
        if (!again) continue;
        const [first, second] = [count.get(id) ?? 0, count.get(again) ?? 0];
        expect(first - second, `seed ${seed}: ${id}`).toBeGreaterThanOrEqual(0);
        expect(first - second, `seed ${seed}: ${id}`).toBeLessThanOrEqual(1);
        if (second > 0) twice++;
      }
    }
    expect(twice).toBeGreaterThan(5);
  });

  it("puts a chest where its room was set out for it, if it is free", () => {
    let own = 0;
    let all = 0;
    for (const seed of SEEDS) {
      const { map } = dungeon(seed);
      for (const room of rooms(map)) {
        const chest = index.rooms.get(room.template)!.chest;
        if (!chest?.at) continue;
        all++;
        const [q, r] = [room.centre.q + chest.at.q, room.centre.r + chest.at.r];
        if (map.props.some((p) => p.prop === chest.prop && p.hex.q === q && p.hex.r === r)) own++;
      }
    }
    expect(all).toBeGreaterThan(0);
    expect(own / all).toBeGreaterThan(0.7);
  });

  it("lights about the biome's share of rooms, and hangs lights along corridors", () => {
    const biome = index.biomes.get(territory.biome)!;
    let lit = 0;
    let total = 0;
    let corridorLights = 0;
    let corridorLength = 0;
    // Rooms set out by hand, their scenes and collapses bring their own lights: here are none.
    const none = { min: 0, max: 0 };
    const bare = {
      ...content,
      rooms: content.rooms.map(({ furniture: _, scenes: __, shapes: ___, ...r }) => r),
      biomes: content.biomes.map((b) => ({
        ...b,
        layout: { ...b.layout, collapse: { ...fallen, rooms: 0, ways: none, deadEnds: none } },
      })),
    };
    for (const seed of SEEDS) {
      const { map } = generateDungeon(bare, TERRITORY, createRng(seed));
      const corridor = new Set(corridorHexes(map));
      corridorLength += corridor.size;
      for (const room of rooms(map)) {
        total++;
        const hexes = new Set(room.hexes);
        if (map.props.some((p) => biome.lights.includes(p.prop) && hexes.has(hexKey(p.hex)))) lit++;
      }
      corridorLights += map.props.filter(
        (p) =>
          biome.lights.includes(p.prop) &&
          (corridor.has(hexKey(p.hex)) ||
            hexNeighbors(p.hex).some((n) => corridor.has(hexKey(n)))) &&
          !roomAt(map, p.hex),
      ).length;
    }
    expect(lit / total).toBeGreaterThan(biome.litRooms - 0.1);
    expect(lit / total).toBeLessThan(biome.litRooms + 0.15);
    const every = corridorLength / corridorLights;
    expect(every).toBeGreaterThan(biome.corridorLightEvery * 0.6);
    expect(every).toBeLessThan(biome.corridorLightEvery * 1.6);
  });

  it("gives props unique ids, and never two props one hex", () => {
    for (const seed of SEEDS) {
      const { map, groups } = dungeon(seed);
      expect(new Set(map.props.map((p) => p.id)).size).toBe(map.props.length);
      expect(new Set(map.props.map((p) => hexKey(p.hex))).size).toBe(map.props.length);
      expect(new Set(groups.map((g) => g.id)).size).toBe(groups.length);
    }
  });
});

describe("the monsters waiting in the dungeon", () => {
  it("gives every room with encounters one sleeping group from its pool, and no other room any", () => {
    for (const seed of SEEDS) {
      const { map, groups } = dungeon(seed);
      for (const room of rooms(map)) {
        const t = index.rooms.get(room.template)!;
        const mine = groups.filter((g) => g.room === room.id && g.state !== "hidden");
        if (!t.encounters) {
          expect(mine).toHaveLength(0);
          continue;
        }
        expect(mine).toHaveLength(1);
        const group = mine[0]!;
        expect(t.encounters).toContain(group.encounter);
        expect(group.state).toBe("asleep");
        const encounter = index.encounters.get(group.encounter)!;
        expect(group.monsters.map((m) => m.monster)).toEqual(
          encounter.monsters.map((m) => m.monster),
        );
        group.monsters.forEach((m, i) => {
          expect(m.down).toBe(false);
          expect(m.elite).toEqual(encounter.monsters[i]!.elite);
        });
      }
    }
  });

  it("puts each monster at home on a free hex of its room, near the middle", () => {
    for (const seed of SEEDS) {
      const { map, groups } = dungeon(seed);
      const homes = new Set<string>();
      for (const g of groups.filter((x) => x.state !== "hidden")) {
        const room = map.rooms[g.room]!;
        for (const m of g.monsters) {
          expect(isWalkable(content, map, m.home)).toBe(true);
          expect(roomAt(map, m.home)?.id).toBe(room.id);
          expect(homes.has(hexKey(m.home))).toBe(false);
          expect(hexKey(m.home)).not.toBe(hexKey(map.start));
          homes.add(hexKey(m.home));
        }
      }
    }
  });

  it("keeps the encounter's layout where the room is free", () => {
    let kept = 0;
    let total = 0;
    for (const seed of SEEDS) {
      const { groups } = dungeon(seed);
      for (const g of groups.filter((x) => x.state !== "hidden")) {
        const encounter = index.encounters.get(g.encounter)!;
        const a = encounter.monsters[0]!.position;
        const ha = g.monsters[0]!.home;
        g.monsters.forEach((m, i) => {
          const p = encounter.monsters[i]!.position;
          total++;
          if (m.home.q - ha.q === p.q - a.q && m.home.r - ha.r === p.r - a.r) kept++;
        });
      }
    }
    expect(kept / total).toBeGreaterThan(0.6);
  });
});

describe("generation speed", () => {
  it("generates a dungeon in a few milliseconds", () => {
    const t0 = now();
    for (let seed = 1000; seed < 1050; seed++) generateDungeon(content, TERRITORY, createRng(seed));
    const each = (now() - t0) / 50;
    expect(each).toBeLessThan(50);
  });
});
