import { describe, expect, it } from "vitest";
import {
  corridorHexes,
  hexFromKey,
  hexKey,
  hexNeighbors,
  hexToWorld,
  mapBounds,
  propAt,
  roomAt,
  wallHexes,
} from "../../src/index.ts";
import { content, dungeon, handMap, line } from "./helpers.ts";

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
