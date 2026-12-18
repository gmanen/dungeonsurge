import { describe, expect, it } from "vitest";
import {
  createRng,
  hexAdd,
  hexDistance,
  hexKey,
  hexLine,
  hexNeighbors,
  hexToWorld,
  hexesWithin,
  isWalkable,
  litHexes,
  memberHexes,
  seesHex,
  visibleHexes,
  wallHexes,
  type Hex,
  type RunState,
} from "../../src/index.ts";
import { content, disc, dungeon, exploring, handMap, line, withExplore, now } from "./helpers.ts";

const torch = content.rules.run.explore.torchRadius;

/**
 * Two rooms of radius 3, their middles 10 hexes apart on a row, joined by a
 * straight corridor: the far room is in plain sight down the corridor, but
 * out of torchlight.
 */
function twoRooms(lightInFarRoom?: string) {
  const near = { q: 0, r: 0 };
  const far = { q: 10, r: 0 };
  const floor = [...disc(near, 3), ...line(11), ...disc(far, 3)];
  const props = lightInFarRoom ? [{ prop: lightInFarRoom, hex: { q: 11, r: -1 } }] : [];
  return { map: handMap(floor, props), near, far };
}

describe("line of sight in the dungeon", () => {
  it("is stopped by rock: a hex round a bend is out of sight", () => {
    // An L-shaped corridor: east along r = 0, then south-east down q = 6.
    const floor = [...line(7), ...Array.from({ length: 6 }, (_, i) => ({ q: 6, r: i }))];
    const map = handMap(floor);
    expect(seesHex(content, map, { q: 0, r: 0 }, { q: 6, r: 0 })).toBe(true);
    expect(seesHex(content, map, { q: 0, r: 0 }, { q: 6, r: 5 })).toBe(false);
  });

  it("is stopped by a bookcase but not by a crate", () => {
    const shelf = handMap(line(7), [{ prop: "bookcase", hex: { q: 3, r: 0 } }]);
    const crate = handMap(line(7), [{ prop: "crate", hex: { q: 3, r: 0 } }]);
    expect(seesHex(content, shelf, { q: 0, r: 0 }, { q: 6, r: 0 })).toBe(false);
    expect(seesHex(content, crate, { q: 0, r: 0 }, { q: 6, r: 0 })).toBe(true);
    // The bookcase itself is seen; what is behind it is not.
    expect(seesHex(content, shelf, { q: 0, r: 0 }, { q: 3, r: 0 })).toBe(true);
  });

  it("follows the combat rule: nothing solid strictly between the two hexes", () => {
    const { map } = dungeon(3);
    const floor = new Set(map.floor);
    const sightBlocking = new Set(
      map.props
        .filter((p) => content.props.find((d) => d.id === p.prop)!.blocksSight)
        .map((p) => hexKey(p.hex)),
    );
    const rng = createRng(5);
    const hexes = map.floor.map((k) => k.split(",").map(Number) as [number, number]);
    for (let i = 0; i < 3000; i++) {
      const [aq, ar] = rng.pick(hexes);
      const a = { q: aq, r: ar };
      const b = hexAdd(a, { q: rng.int(-10, 10), r: rng.int(-10, 10) });
      const expected = hexLine(a, b)
        .slice(1, -1)
        .every((h) => floor.has(hexKey(h)) && !sightBlocking.has(hexKey(h)));
      expect(seesHex(content, map, a, b)).toBe(expected);
    }
  });
});

describe("walking", () => {
  it("cannot enter rock or a table, but can step over rubble", () => {
    const map = handMap(line(4), [
      { prop: "table", hex: { q: 1, r: 0 } },
      { prop: "rubble", hex: { q: 2, r: 0 } },
    ]);
    expect(isWalkable(content, map, { q: 0, r: 0 })).toBe(true);
    expect(isWalkable(content, map, { q: 1, r: 0 })).toBe(false);
    expect(isWalkable(content, map, { q: 2, r: 0 })).toBe(true);
    expect(isWalkable(content, map, { q: 0, r: 1 })).toBe(false);
  });
});

describe("light", () => {
  it("a party member's torch lights 3 hexes around them", () => {
    expect(torch).toBe(3);
    const map = handMap(disc({ q: 0, r: 0 }, 8));
    const lit = litHexes(content, exploring(map, [{ q: 0, r: 0 }]));
    expect(lit.has("3,0")).toBe(true);
    expect(lit.has("0,-3")).toBe(true);
    expect(lit.has("4,0")).toBe(false);
    expect([...lit].every((k) => hexDistance(parse(k), { q: 0, r: 0 }) <= 3)).toBe(true);
  });

  it("a downed member's torch lights nothing", () => {
    const map = handMap(disc({ q: 0, r: 0 }, 8));
    expect(litHexes(content, exploring(map, [{ q: 0, r: 0 }], [0])).size).toBe(0);
  });

  it("a brazier lights its room where it can see, not behind a pillar", () => {
    const room = { q: 20, r: 0 };
    const map = handMap(
      [...disc({ q: 0, r: 0 }, 2), ...disc(room, 4)],
      [
        { prop: "brazier", hex: room },
        { prop: "pillar", hex: { q: 21, r: 0 } },
      ],
    );
    const lit = litHexes(content, exploring(map, [{ q: 0, r: 0 }]));
    const roomHexes = hexesWithin(room, 4);
    for (const h of roomHexes) {
      if (seesHex(content, map, room, h)) expect(lit.has(hexKey(h))).toBe(true);
    }
    for (const behind of ["22,0", "23,0", "24,0"]) expect(lit.has(behind)).toBe(false);
    const share = roomHexes.filter((h) => lit.has(hexKey(h))).length / roomHexes.length;
    expect(share).toBeGreaterThan(0.75);
    expect(lit.has("25,0")).toBe(false);
  });
});

describe("what the party sees", () => {
  it("does not see an unlit room down the corridor, but sees a lit one", () => {
    const dark = twoRooms();
    const seenDark = visibleHexes(content, exploring(dark.map, [dark.near]));
    expect(seenDark.has(hexKey(dark.far))).toBe(false);
    expect(seenDark.has("2,0")).toBe(true);

    const bright = twoRooms("brazier");
    const seenBright = visibleHexes(content, exploring(bright.map, [bright.near]));
    expect(seenBright.has(hexKey(bright.far))).toBe(true);
  });

  it("does not see past its sight range, even in light", () => {
    const map = handMap(line(30), [{ prop: "brazier", hex: { q: 12, r: 0 } }]);
    const seen = visibleHexes(content, exploring(map, [{ q: 0, r: 0 }]));
    const range = content.rules.run.explore.sightRange;
    expect(seen.has(`${range},0`)).toBe(true);
    expect(seen.has(`${range + 1},0`)).toBe(false);
  });

  it("sees the hexes next to a member even in the dark", () => {
    const dark = withExplore({ torchRadius: 0 });
    const map = handMap(disc({ q: 0, r: 0 }, 5));
    const seen = visibleHexes(dark, exploring(map, [{ q: 0, r: 0 }]));
    for (const n of hexNeighbors({ q: 0, r: 0 })) expect(seen.has(hexKey(n))).toBe(true);
    expect(seen.has("2,0")).toBe(false);
  });

  it("sees what any standing member sees, and nothing through a downed one's eyes", () => {
    const { map, near, far } = twoRooms();
    const both = visibleHexes(content, exploring(map, [near, far]));
    expect(both.has(hexKey(near))).toBe(true);
    expect(both.has(hexKey(far))).toBe(true);
    const oneDown = visibleHexes(content, exploring(map, [near, far], [1]));
    expect(oneDown.has(hexKey(far))).toBe(false);
  });

  it("sees the walls of the floor it sees", () => {
    const map = handMap(disc({ q: 0, r: 0 }, 2));
    const seen = visibleHexes(content, exploring(map, [{ q: 0, r: 0 }]));
    for (const wall of wallHexes(map)) expect(seen.has(wall)).toBe(true);
    expect(seen.has("5,0")).toBe(false);
  });

  it("in a fight, sees from where the fighters' bodies stand", () => {
    const { map, near, far } = twoRooms();
    const centre = { q: 8, r: 0 };
    const local = { q: far.q - centre.q, r: far.r - centre.r };
    const state = {
      ...exploring(map, [near]),
      fight: {
        centre,
        radius: 8,
        units: { "p-0": { member: 0 }, "m-0": { group: "g0", monster: 0 } },
        action: {
          combat: { units: { "p-0": { downed: false }, "m-0": { downed: false } } },
          bodies: { "p-0": { pos: hexToWorld(local) }, "m-0": { pos: hexToWorld({ q: 0, r: 0 }) } },
        },
      },
    } as unknown as RunState;
    expect(memberHexes(state)).toEqual([{ member: 0, hex: far }]);
    const seen = visibleHexes(content, state);
    expect(seen.has(hexKey(far))).toBe(true);
    expect(seen.has(hexKey(near))).toBe(false);
  });

  it("is quick enough to ask every frame on a whole dungeon", () => {
    const { map } = dungeon(11);
    const members = map.floor.slice(0, 1).flatMap((k) => {
      const h = parse(k);
      return [h, ...hexNeighbors(h)].filter((n) => map.floor.includes(hexKey(n))).slice(0, 4);
    });
    const state = exploring(map, members);
    visibleHexes(content, state);
    const t0 = now();
    for (let i = 0; i < 100; i++) visibleHexes(content, state);
    expect((now() - t0) / 100).toBeLessThan(5);
  });
});

function parse(key: string): Hex {
  const [q, r] = key.split(",").map(Number);
  return { q: q!, r: r! };
}
