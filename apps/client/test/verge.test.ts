/** The line that shows where one can walk: whole, no more than the party knows, and silent about what is hidden. */
import { indexContent, loadContent } from "@dungeonsurge/content";
import {
  createRng,
  generateDungeon,
  hexesWithin,
  hexFromKey,
  hexKey,
  hexNeighbors,
  isWalkable,
  type HexKey,
} from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { waysOf } from "../src/run/world.ts";
import { createVerge, LOOK, plainness, sidesOf, type Side } from "../src/scene/verge.ts";

const content = loadContent();
const index = indexContent(content);
const none: ReadonlySet<HexKey> = new Set();
const disc = (radius: number) => new Set(hexesWithin({ q: 0, r: 0 }, radius).map(hexKey));
const maps = content.territories.flatMap((t) =>
  [1, 2, 3, 4, 5, 6].map((seed) => generateDungeon(content, t.id, createRng(seed), []).map),
);
/** A line without where it leads: what it looks like. */
const drawn = (sides: readonly Side[]) =>
  sides
    .map(({ floor, beyond, thing, from, corner, to }) =>
      JSON.stringify({ floor, beyond, thing, from, corner, to }),
    )
    .sort();

describe("the line along the floor's edge", () => {
  it("goes all the way round a room, and round what stands in it", () => {
    const pillar = hexKey({ q: 0, r: 0 });
    const open = disc(2);
    open.delete(pillar);
    const sides = sidesOf(open, new Set([pillar]));
    const round = (start: number) => {
      const seen = new Set<number>();
      for (let i = start; !seen.has(i); i = sides[i]!.next) seen.add(i);
      return seen;
    };
    const inner = round(sides.findIndex((s) => s.thing));
    expect(inner.size).toBe(6);
    expect(round(sides.findIndex((s) => !s.thing)).size).toBe(sides.length - 6);
    // Each piece ends where the next begins.
    for (const s of sides) expect(s.to).toEqual(sides[s.next]!.from);
  });

  it("lies wherever one step more is refused, and nowhere else, in every kind of dungeon", () => {
    for (const map of maps) {
      const { open, things } = waysOf(content, map);
      const refused = map.floor.flatMap((key) =>
        isWalkable(content, map, hexFromKey(key))
          ? hexNeighbors(hexFromKey(key))
              .filter((n) => !isWalkable(content, map, n))
              .map((n) => `${key}|${hexKey(n)}`)
          : [],
      );
      const sides = sidesOf(open, things);
      expect(sides.map((s) => `${s.floor}|${s.beyond}`).sort()).toEqual(refused.sort());
    }
  });

  it("shows only at floor the party has seen, and fainter where it is no longer in sight", () => {
    const [side] = sidesOf(disc(1), none);
    const floor = new Set([side!.floor]);
    expect(plainness(side!, { explored: none, visible: none })).toBe(0);
    expect(plainness(side!, { explored: floor, visible: none })).toBe(LOOK.remembered);
    expect(plainness(side!, { explored: floor, visible: floor })).toBe(LOOK.visible);
  });

  it("does not tell of something in the dark that nobody has seen yet", () => {
    const thing = hexKey({ q: 0, r: 0 });
    const open = disc(1);
    open.delete(thing);
    const side = sidesOf(open, new Set([thing])).find((s) => s.thing)!;
    const visible = new Set([side.floor]);
    expect(plainness(side, { explored: visible, visible })).toBe(0);
    expect(plainness(side, { explored: new Set([thing]), visible })).toBe(LOOK.thing);
  });

  it("is fainter round what stands in a room than along its walls", () => {
    const thing = hexKey({ q: 0, r: 0 });
    const open = disc(2);
    open.delete(thing);
    const all = new Set([...open, thing]);
    const at = (is: boolean) =>
      plainness(
        sidesOf(open, new Set([thing])).find((s) => s.thing === is)!,
        {
          explored: all,
          visible: all,
        },
      );
    expect(at(true)).toBeGreaterThan(0);
    expect(at(true)).toBeLessThan(at(false));
  });

  it("comes up on the screen where it is known, and nowhere else", () => {
    const verge = createVerge();
    verge.setOpen(disc(1), none);
    const alphas = () => {
      const color = verge.mesh.geometry.getAttribute("color");
      return Array.from({ length: color.count }, (_, i) => color.getW(i));
    };
    verge.setKnown({ explored: none, visible: none });
    verge.update(5);
    expect(Math.max(...alphas())).toBe(0);
    const one = new Set([hexKey({ q: 1, r: 0 })]);
    verge.setKnown({ explored: one, visible: one });
    verge.update(5);
    expect(Math.max(...alphas())).toBeGreaterThan(0.2);
    expect(alphas().filter((a) => a > 0).length).toBeLessThan(alphas().length / 2);
    // Something in the dungeon changes, a chest or a door: the line stays as it was.
    verge.update(5); // At rest.
    const before = alphas();
    verge.setOpen(disc(1), none);
    verge.update(0.01);
    expect(alphas()).toEqual(before);
    verge.dispose();
  });
});

describe("what is hidden", () => {
  const doors = content.props.filter((p) => p.hidden && p.blocksSight);

  it.each(doors.map((p) => p.id))("%s can't be walked through and has the line of a wall", (id) => {
    const map = maps.find((m) => Object.values(m.rooms).some((r) => r.behind))!;
    const { behind } = Object.values(map.rooms).find((r) => r.behind)!;
    const at = map.props.find((p) => p.id === behind!.door)!;
    const key = hexKey(at.hex);
    const becomes = index.props.get(id)!.hidden!.becomes;
    // The same dungeon with rock in that place, and nothing standing there.
    const rock = {
      ...map,
      floor: map.floor.filter((k) => k !== key),
      props: map.props.filter((p) => p !== at),
    };
    const wall = waysOf(content, rock);
    const walled = sidesOf(wall.open, wall.things);
    // Shut, and once somebody has noticed it.
    for (const prop of [id, becomes]) {
      const shut = { ...map, props: map.props.map((p) => (p === at ? { ...p, prop } : p)) };
      expect(isWalkable(content, shut, at.hex)).toBe(false);
      const { open, things } = waysOf(content, shut);
      const sides = sidesOf(open, things);
      expect(drawn(sides)).toEqual(drawn(walled));
      // Also at the edge of the light, where the door's own hex is still dark.
      const before = sides.find((s) => s.beyond === key)!;
      const visible = new Set([before.floor]);
      expect(plainness(before, { explored: visible, visible })).toBe(LOOK.visible);
    }
    const opened = index.props.get(becomes)!.door!.opens;
    const after = { ...map, props: map.props.map((p) => (p === at ? { ...p, prop: opened } : p)) };
    const { open, things } = waysOf(content, after);
    expect(sidesOf(open, things).some((s) => s.beyond === key)).toBe(false);
  });

  it("is a trap without any mark", () => {
    const traps = new Set(content.traps.map((t) => t.prop));
    let found = 0;
    for (const map of maps) {
      const { open, things } = waysOf(content, map);
      const plain = waysOf(content, { ...map, props: map.props.filter((p) => !traps.has(p.prop)) });
      found += map.props.length - map.props.filter((p) => !traps.has(p.prop)).length;
      expect(drawn(sidesOf(open, things))).toEqual(drawn(sidesOf(plain.open, plain.things)));
    }
    expect(found).toBeGreaterThan(0);
  });
});
