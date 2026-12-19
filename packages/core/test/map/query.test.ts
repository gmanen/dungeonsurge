import { describe, expect, it } from "vitest";
import {
  corridorHexes,
  hexDistance,
  hexFromKey,
  hexKey,
  hexNeighbors,
  hexToWorld,
  isWalkable,
  mapBounds,
  propAt,
  roomAt,
  walkPath,
  wallHexes,
} from "../../src/index.ts";
import { content, dungeon, handMap, line } from "./helpers.ts";

describe("finding the way", () => {
  it("walks around a table in the way", () => {
    const floor = [...line(5), ...line(5, -1)];
    const map = handMap(floor, [{ prop: "table", hex: { q: 2, r: 0 } }]);
    const path = walkPath(content, map, { q: 0, r: 0 }, { q: 4, r: 0 })!;
    expect(path[0]).toEqual({ q: 0, r: 0 });
    expect(path.at(-1)).toEqual({ q: 4, r: 0 });
    expect(path.some((h) => h.q === 2 && h.r === 0)).toBe(false);
    for (let i = 1; i < path.length; i++) {
      expect(hexDistance(path[i - 1]!, path[i]!)).toBe(1);
      expect(isWalkable(content, map, path[i]!)).toBe(true);
    }
  });

  it("finds no way into rock or onto a chest, but can stop next to the chest", () => {
    const map = handMap(line(6), [{ prop: "chest", hex: { q: 5, r: 0 } }]);
    expect(walkPath(content, map, { q: 0, r: 0 }, { q: 3, r: 3 })).toBeNull();
    expect(walkPath(content, map, { q: 0, r: 0 }, { q: 5, r: 0 })).toBeNull();
    const toChest = walkPath(content, map, { q: 0, r: 0 }, { q: 5, r: 0 }, { adjacent: true })!;
    expect(toChest.at(-1)).toEqual({ q: 4, r: 0 });
    expect(walkPath(content, map, { q: 4, r: 0 }, { q: 5, r: 0 }, { adjacent: true })).toEqual([
      { q: 4, r: 0 },
    ]);
  });

  it("reaches the boss room from the start of every dungeon", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { map } = dungeon(seed);
      const end = map.rooms[map.end]!;
      const path = walkPath(content, map, map.start, end.centre, { adjacent: true });
      expect(path).not.toBeNull();
      expect(roomAt(map, path!.at(-1)!)?.id).toBe(end.id);
    }
  });
});

describe("drawing the map", () => {
  it("gives walls: rock next to floor, all of it", () => {
    const { map } = dungeon(9);
    const floor = new Set(map.floor);
    const walls = wallHexes(map);
    expect(walls.every((w) => !floor.has(w))).toBe(true);
    expect(walls.every((w) => hexNeighbors(hexFromKey(w)).some((n) => floor.has(hexKey(n))))).toBe(
      true,
    );
    const wallSet = new Set(walls);
    for (const key of map.floor) {
      for (const n of hexNeighbors(hexFromKey(key))) {
        if (!floor.has(hexKey(n))) expect(wallSet.has(hexKey(n))).toBe(true);
      }
    }
  });

  it("tells rooms from corridors", () => {
    const { map } = dungeon(9);
    for (const room of Object.values(map.rooms)) expect(roomAt(map, room.centre)).toBe(room);
    const corridor = corridorHexes(map);
    expect(corridor.length).toBeGreaterThan(0);
    expect(corridor.every((k) => roomAt(map, hexFromKey(k)) === null)).toBe(true);
    expect(roomAt(map, { q: 999, r: 999 })).toBeNull();
  });

  it("frames the whole map, walls included", () => {
    const { map } = dungeon(9);
    const b = mapBounds(map);
    for (const key of [...map.floor, ...wallHexes(map)]) {
      const h = hexFromKey(key);
      const p = hexToWorld(h);
      expect(h.q).toBeGreaterThanOrEqual(b.minQ);
      expect(h.q).toBeLessThanOrEqual(b.maxQ);
      expect(h.r).toBeGreaterThanOrEqual(b.minR);
      expect(h.r).toBeLessThanOrEqual(b.maxR);
      expect(p.x).toBeGreaterThan(b.minX);
      expect(p.x).toBeLessThan(b.maxX);
      expect(p.y).toBeGreaterThan(b.minY);
      expect(p.y).toBeLessThan(b.maxY);
    }
  });

  it("finds the prop standing on a hex", () => {
    const { map } = dungeon(9);
    for (const p of map.props) expect(propAt(content, map, p.hex)).toBe(p);
    expect(propAt(content, map, { q: 999, r: 999 })).toBeNull();
  });
});
