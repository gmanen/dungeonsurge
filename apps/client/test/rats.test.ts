import { indexContent, loadContent, readyBuilds } from "@dungeonsurge/content";
import { createRun, hexesWithin, hexKey, hexNeighbors } from "@dungeonsurge/core";
import { MeshBasicMaterial } from "three";
import { describe, expect, it } from "vitest";
import { hexToPixel } from "../src/layout.ts";
import { COVER, createRats, escape, ratRuns, type RatRun } from "../src/scene/rats.ts";

const content = loadContent();
const index = indexContent(content);

function ratsOf(seed: number) {
  const party = readyBuilds(content).slice(0, 1);
  const { map } = createRun(content, { seed, territory: content.territories[0]!.id, party });
  const props = map.props.map((p) => ({ model: index.props.get(p.prop)!.model, hex: p.hex }));
  const rooms = Object.values(map.rooms).map((r) => new Set(r.hexes));
  return { rooms, props, runs: ratRuns(rooms, props) };
}

describe("rats", () => {
  it("sit beside one thing and run over free floor to another", () => {
    let all = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { rooms, props, runs } = ratsOf(seed);
      expect(runs).toEqual(ratsOf(seed).runs);
      all += runs.length;
      const models = new Map(props.map((p) => [hexKey(p.hex), p.model]));
      const spots = new Map(
        rooms.flatMap((r) =>
          [...r].map((key) => {
            const [q, h] = key.split(",").map(Number) as [number, number];
            const { x, y } = hexToPixel({ q, r: h }, 1);
            return [`${x.toFixed(2)},${y.toFixed(2)}`, key] as const;
          }),
        ),
      );
      for (const { hex, way } of runs) {
        expect(models.has(hex)).toBe(false);
        const keys = way.map((p) => spots.get(`${p.x.toFixed(2)},${p.y.toFixed(2)}`));
        for (const end of [keys[0], keys.at(-1)]) expect(COVER.has(models.get(end!)!)).toBe(true);
        expect(keys[0]).not.toBe(keys.at(-1));
        for (const key of keys.slice(2, -1)) expect(models.has(key!)).toBe(false);
      }
    }
    // A few in a dungeon, not one in every corner.
    expect(all / 20).toBeGreaterThan(1);
    expect(all / 20).toBeLessThan(6);
  });

  const room = new Set(hexesWithin({ q: 0, r: 0 }, 4).map(hexKey));
  const run: RatRun = {
    hex: hexKey(hexNeighbors({ q: 0, r: 0 })[0]!),
    way: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 3, y: 0 },
      { x: 5, y: 0 },
    ],
  };
  const made = () => createRats([run], new MeshBasicMaterial());
  const calm = { visible: room, people: [{ x: 1, y: 9 }], danger: false };

  it("stay until somebody comes near, then run and are gone", () => {
    const rats = made();
    rats.update(0.1, { ...calm, visible: new Set() });
    expect(rats.out).toBe(0);
    for (let i = 0; i < 50; i++) rats.update(0.1, calm);
    expect(rats.out).toBe(1);
    const near = { ...calm, people: [{ x: 1, y: 2 }] };
    rats.update(0.1, near);
    expect(rats.out).toBe(1);
    for (let i = 0; i < 20; i++) rats.update(0.1, near);
    expect(rats.out).toBe(0);
    for (let i = 0; i < 20; i++) rats.update(0.1, calm);
    expect(rats.out).toBe(0);
  });

  it("are not there where enemies are, nor in a fight", () => {
    const rats = made();
    rats.update(0.1, { ...calm, danger: true });
    rats.update(0.1, calm);
    expect(rats.out).toBe(0);
    const other = made();
    other.update(0.1, calm);
    other.update(0.1, { ...calm, danger: true });
    expect(other.out).toBe(0);
  });

  it("never run towards who comes", () => {
    expect(escape(run, { x: 1, y: 3 }).at(-1)).toEqual({ x: 5, y: 0 });
    expect(escape(run, { x: -2, y: 0 }).at(-1)).toEqual({ x: 5, y: 0 });
    expect(escape(run, { x: 4, y: 0.5 })).toEqual([{ x: 0, y: 0 }]);
  });
});
