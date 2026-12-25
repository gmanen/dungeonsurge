import { loadCity, loadTown, type Town } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { sceneToTown, townToScene } from "../src/scene/town.ts";
import {
  Bone,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  MeshBasicMaterial,
  Scene,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from "three";
import { standStill } from "../src/scene/bystander.ts";
import { gatherFolk, moveFolk, peopled, settled } from "../src/town/folk.ts";
import {
  atDoor,
  before,
  clear,
  doorstep,
  gather,
  heightAt,
  seenAt,
  tappable,
  walk,
  yardOf,
  type Spot,
  type Walker,
} from "../src/town/walk.ts";
import { Ground, openLine, route } from "../src/town/way.ts";

const plan = loadTown();
const built = new Set(["smithy", "entrance", "gatehouse"]);
const ways = (["entrance", "gatehouse"] as const).map((model): Town => ({
  ...plan,
  entrance: { ...plan.entrance, model },
}));
const party = (at: Spot): Walker[] =>
  [0, 1, 2, 3].map((i) => ({ at: [at[0], at[1] - i * 1.5], facing: [0, 1] }));
function go(town: Town, from: Walker[], way: Spot | null, goal: Spot | null, seconds: number) {
  let now = from;
  for (let t = 0; t < seconds; t += 1 / 30) now = walk(town, built, now, way, goal, 1 / 30);
  return now;
}

describe("walking in the town", () => {
  it("turns the plan's directions into the scene's and back", () => {
    const [x, z] = townToScene([3, 7]);
    const [right, away] = sceneToTown(x, z);
    expect(right).toBeCloseTo(3);
    expect(away).toBeCloseTo(7);
  });
  for (const town of ways) {
    describe(`with the ${town.entrance.model}`, () => {
      it("everybody can walk down to the door, and up again", () => {
        const down = go(town, party(plan.start), [0, 1], null, 6);
        expect(atDoor(town, down[0]!.at)).toBe(true);
        expect(heightAt(town, down[0]!.at)).toBeCloseTo(-3);
        const up = go(town, down, [0, -1], null, 6);
        expect(up.every((w) => heightAt(town, w.at) > -0.01)).toBe(true);
      });
      it("goes down by the stair when sent there from the side, and comes back out", () => {
        const down = go(town, party([-9, -6]), null, [0, 2.8], 10);
        expect(atDoor(town, down[0]!.at)).toBe(true);
        const out = go(town, down, null, [8, -9], 10);
        expect(out[0]!.at[0]).toBeCloseTo(8, 0);
      });
      it("nobody gets below the ground but by the stair", () => {
        for (let a = 0; a < 360; a += 15) {
          const turn = (a * Math.PI) / 180;
          const from: Spot = [Math.sin(turn) * 11, Math.cos(turn) * 11];
          // From right in front it is the stair one comes to.
          if (from[1] < -9.5) continue;
          let now: Walker[] = [{ at: from, facing: [0, 1] }];
          for (let i = 0; i < 40; i++) {
            const [x, y] = now[0]!.at;
            const far = Math.hypot(x, y) || 1;
            now = walk(town, built, now, [-x / far, -y / far], null, 1 / 30);
          }
          expect(heightAt(town, now[0]!.at)).toBeCloseTo(0);
          expect(Math.hypot(...now[0]!.at)).toBeGreaterThan(3.5);
        }
      });
      it("a click on the door is a click down there, one beside it is not", () => {
        // The foot of the door as the camera sees it on flat ground.
        const at = seenAt(town, [0, 3 - 3 * 1.19]);
        expect(at[1]).toBeCloseTo(3, 0);
        expect(seenAt(town, [12, 3])).toEqual([12, 3]);
      });
    });
  }
  it("nobody walks through the smithy, and its name shows in front of it", () => {
    const smithy = plan.buildings.find((b) => b.id === "smithy")!;
    expect(clear(plan, built, smithy.at)).not.toEqual(smithy.at);
    const a = (smithy.turn * Math.PI) / 180;
    const front: Spot = [smithy.at[0] + Math.sin(a) * 4.5, smithy.at[1] - Math.cos(a) * 4.5];
    expect(before(plan, built, front)?.id).toBe("smithy");
    expect(before(plan, built, plan.start)).toBeNull();
  });
  it("wherever one is sent, one stands in the square and not in a house", () => {
    const all = new Set([
      ...[...plan.buildings, ...plan.stalls].map((b) => b.id),
      ...plan.background.map((b) => b.model),
      "gatehouse",
    ]);
    for (let x = -30; x <= 30; x += 1.5)
      for (let y = -30; y <= 30; y += 1.5) {
        // Walking on from there leads nowhere else: it is a place to stand.
        let at = clear(plan, all, [x, y]);
        for (let i = 0; i < 12; i++) at = clear(plan, all, at);
        const again = clear(plan, all, at);
        expect(Math.hypot(again[0] - at[0], again[1] - at[1]), `${x}, ${y}`).toBeLessThan(0.05);
      }
    // The far corners, where the party once was lost to sight.
    for (const side of [-1, 1]) {
      const [x, y] = clear(plan, all, [side * 22, 18]);
      expect(Math.abs(x)).toBeLessThan(18);
      expect(y).toBeLessThan(14.5);
    }
  });
  it("one gets to the front of every house and stall", () => {
    const places = [...plan.buildings, ...plan.stalls];
    const all = new Set(places.map((b) => b.id));
    for (const { id, at, turn } of places) {
      const a = (turn * Math.PI) / 180;
      const off = plan.stalls.some((s) => s.id === id) ? 2.6 : 4;
      const front = clear(plan, all, [at[0] + Math.sin(a) * off, at[1] - Math.cos(a) * off]);
      expect(before(plan, all, front)?.id).toBe(id);
    }
  });
  it("nobody walks through what stands before a house: tables, hides, the globe", () => {
    const all = new Set(plan.buildings.map((b) => b.id));
    const things = plan.buildings.flatMap(yardOf);
    expect(things.length).toBeGreaterThan(20);
    for (const { at, wide } of things) {
      let now: Spot = [at[0] + 0.05, at[1] - 0.05];
      for (let i = 0; i < 12; i++) now = clear(plan, all, now);
      for (const other of things)
        expect(Math.hypot(now[0] - other.at[0], now[1] - other.at[1])).toBeGreaterThan(other.wide);
      expect(Math.hypot(now[0] - at[0], now[1] - at[1]), at.join()).toBeGreaterThan(wide + 0.35);
    }
    // They turn with the house: the inn's right table lies here (town.json has the inn at 12 degrees).
    const inn = yardOf({ id: "inn", name: "", at: [-9.8, 16], turn: 12 })[1]!.at;
    expect(inn[0]).toBeCloseTo(-5.41, 1);
    expect(inn[1]).toBeCloseTo(11.21, 1);
  });
  it("the party gets from house to house without anybody staying behind", () => {
    const all = new Set([...plan.buildings, ...plan.stalls].map((b) => b.id));
    const front = ({ at, turn }: { at: Spot; turn: number }): Spot => {
      const a = (turn * Math.PI) / 180;
      return clear(plan, all, [at[0] + Math.sin(a) * 7.5, at[1] - Math.cos(a) * 7.5]);
    };
    for (const house of plan.buildings) {
      const a = (house.turn * Math.PI) / 180;
      const door: Spot = [house.at[0] + Math.sin(a) * 4, house.at[1] - Math.cos(a) * 4];
      let now = party(front(house));
      for (const goal of [door, front(house)])
        for (let t = 0; t < 6; t += 1 / 30) now = walk(plan, all, now, null, goal, 1 / 30);
      const [first, last] = [now[0]!.at, now[3]!.at];
      const there = front(house);
      expect(Math.hypot(first[0] - there[0], first[1] - there[1]), house.id).toBeLessThan(0.6);
      expect(Math.hypot(first[0] - last[0], first[1] - last[1]), house.id).toBeLessThan(7);
    }
  });
  it("the people of the town stand and walk where there is room", () => {
    const all = new Set([...plan.buildings, ...plan.stalls].map((b) => b.id));
    let folk = gatherFolk(plan);
    const been = new Set<string>();
    for (let t = 0; t < 90; t += 0.1) {
      folk = moveFolk(plan, folk, [], 0.1);
      for (const { id, at } of folk) {
        const free = clear(plan, all, at);
        expect(Math.hypot(free[0] - at[0], free[1] - at[1]), `${id} at ${at.join()}`).toBeLessThan(
          0.4,
        );
        const end = plan.folk.find((f) => f.id === id)?.way?.at(-1);
        if (end && Math.hypot(end[0] - at[0], end[1] - at[1]) < 0.1) been.add(id);
      }
    }
    expect([...been].sort()).toEqual(plan.folk.flatMap((f) => (f.way ? [f.id] : [])).sort());
  });
  it("one who walks waits for the party, and the party walks round whoever stands", () => {
    const porter = plan.folk.find((f) => f.way)!;
    const before = gatherFolk(plan).map((f) => ({ ...f, rest: 0 }));
    const next = porter.way![0]!;
    const far = Math.hypot(next[0] - porter.at[0], next[1] - porter.at[1]);
    const near: Spot = [
      porter.at[0] + (next[0] - porter.at[0]) / far,
      porter.at[1] + (next[1] - porter.at[1]) / far,
    ];
    const at = (folk: typeof before) => folk.find((f) => f.id === porter.id)!.at;
    expect(at(moveFolk(plan, before, [{ at: near }], 0.1))).toEqual(porter.at);
    expect(at(moveFolk(plan, before, [], 0.1))).not.toEqual(porter.at);
    const smith = plan.folk[0]!.at;
    const [x, y] = clear(peopled(plan, before), built, [smith[0] + 0.1, smith[1]]);
    expect(Math.hypot(x - smith[0], y - smith[1])).toBeGreaterThan(0.6);
  });
  it("those who follow neither stand in each other nor stay behind", () => {
    const now = go(plan, party([10, -14]), [-1, 0], null, 3);
    now.forEach((w, i) =>
      now.slice(i + 1).forEach((o) => {
        expect(Math.hypot(w.at[0] - o.at[0], w.at[1] - o.at[1])).toBeGreaterThan(1);
      }),
    );
    expect(Math.hypot(now[0]!.at[0] - now[3]!.at[0], now[0]!.at[1] - now[3]!.at[1])).toBeLessThan(
      7,
    );
  });
});

describe("walking in the city of guilds", () => {
  const city = loadCity();
  const all = new Set(
    [...city.buildings, ...city.stalls]
      .map((b) => b.id)
      .concat(city.background.map((b) => b.model)),
  );
  const ground = new Ground(city, all);
  /** The guilds' gates to the square; one may have another at its back. */
  const fronts = city.background.filter(
    (b) => b.model === "guild-gate" && Math.hypot(...b.at) < 60,
  );
  const settle = (at: Spot): Spot => {
    for (let i = 0; i < 12; i++) at = clear(city, all, at);
    return at;
  };

  it("one enters the dungeon from the door, on level ground, and from nowhere else", () => {
    let now: Walker[] = [{ at: city.start, facing: [0, 1] }];
    for (let t = 0; t < 6; t += 1 / 30) now = walk(city, all, now, [0, 1], null, 1 / 30);
    expect(atDoor(city, now[0]!.at)).toBe(true);
    expect(heightAt(city, now[0]!.at)).toBe(0);
    expect(atDoor(city, city.start)).toBe(false);
    expect(atDoor(city, [9, -1.5])).toBe(false);
  });
  it("nobody gets into the mountain or through a column", () => {
    for (let x = -90; x <= 90; x += 1.5)
      for (let y = -12; y <= 12; y += 1.5) {
        const [u, v] = settle([x, y]);
        expect(v, `${x}, ${y}`).toBeLessThan(Math.abs(u) <= 11.1 ? -0.9 : -2.8);
        for (const c of [4.35, 7.7, 11])
          expect(Math.hypot(Math.abs(u) - c, v + (c < 5 ? 3.5 : 2.9))).toBeGreaterThan(1.3);
      }
  });
  it("the way from the square through each guild's gate is free", () => {
    const gates = fronts;
    expect(gates).toHaveLength(6);
    for (const { at } of gates) {
      const far = Math.hypot(...at);
      const on = (r: number): Spot => [(at[0] / far) * r, (at[1] / far) * r];
      let now: Walker[] = [{ at: on(24), facing: [0, 1] }];
      for (let t = 0; t < 9; t += 1 / 30) now = walk(city, all, now, null, on(far + 5), 1 / 30);
      expect(Math.hypot(...now[0]!.at), at.join()).toBeGreaterThan(far + 4);
    }
  });
  it("wherever one is sent, one stands inside the wall, on a place to stand", () => {
    for (let x = -100; x <= 100; x += 3)
      for (let y = -100; y <= 6; y += 3) {
        const at = settle([x, y]);
        const again = clear(city, all, at);
        expect(Math.hypot(again[0] - at[0], again[1] - at[1]), `${x}, ${y}`).toBeLessThan(0.05);
        const beyond = ("round" in city.edge && city.edge.beyond) || [];
        if (!beyond.some(([u, v, wide]) => Math.hypot(at[0] - u, at[1] - v) < wide + 0.1))
          expect(Math.hypot(...at)).toBeLessThan(95.5);
      }
  });
  /** Whether a straight line from one to the other goes through a guild's wall. */
  const parted = (a: Spot, b: Spot): boolean =>
    city.background.some(({ model, at, turn }) => {
      if (!model.startsWith("guild-wall")) return false;
      const t = (turn * Math.PI) / 180;
      const local = ([x, y]: Spot): Spot => [
        (x - at[0]) * Math.cos(t) + (y - at[1]) * Math.sin(t),
        -(x - at[0]) * Math.sin(t) + (y - at[1]) * Math.cos(t),
      ];
      const [[u, v], [p, q]] = [local(a), local(b)];
      if (v * q >= 0) return false;
      return Math.abs(u + ((p - u) * v) / (v - q)) < (model === "guild-wall" ? 3 : 1.5);
    });
  it("a party that arrives beside a wall is on one side of it", () => {
    const apart: string[] = [];
    for (const { model, at, turn } of city.background) {
      if (!model.startsWith("guild-wall")) continue;
      const t = (turn * Math.PI) / 180;
      for (const side of [-1.2, 1.2]) {
        const beside: Spot = [at[0] - Math.sin(t) * side, at[1] + Math.cos(t) * side];
        const [first, ...others] = gather(city, all, beside, 4);
        if (others.some((other) => parted(first!.at, other.at))) apart.push(beside.join());
      }
    }
    expect(apart).toEqual([]);
  });
  it("nobody is left behind when the first turns sharply behind a gate", () => {
    for (const { at } of fronts)
      for (const side of [-1, 1]) {
        const far = Math.hypot(...at);
        const [ox, oy] = [at[0] / far, at[1] / far];
        let party = gather(city, all, [ox * (far - 8), oy * (far - 8)], 4);
        const go = (way: Spot, seconds: number) => {
          for (let t = 0; t < seconds; t += 1 / 30)
            party = walk(city, all, party, way, null, 1 / 30);
        };
        go([ox, oy], 1.9);
        go([-oy * side, ox * side], 2);
        for (let t = 0; t < 3; t += 1 / 30) party = walk(city, all, party, null, null, 1 / 30);
        for (const [i, { at: here }] of party.entries())
          expect(
            Math.hypot(here[0] - party[0]!.at[0], here[1] - party[0]!.at[1]),
            `${i} at ${at.join()} ${side}`,
          ).toBeLessThan(6);
      }
  });
  it("a tap beyond a wall leads through the gate, and everybody comes along", () => {
    let walls = 0;
    for (const { at } of fronts)
      for (const side of [-1, 1]) {
        const far = Math.hypot(...at);
        const [ox, oy] = [at[0] / far, at[1] / far];
        /** So far beyond the gate, and so far beside it. */
        const by = (out: number, aside: number): Spot => [
          ox * (far + out) - oy * aside,
          oy * (far + out) + ox * aside,
        ];
        let party = gather(city, all, by(-3, 5.5 * side), 4);
        const goal = settle(by(4, 5.5 * side));
        // A gate at the end of its guild's wall has the wall on one side only.
        if (!parted(party[0]!.at, goal)) continue;
        walls++;
        let way = route(ground, party[0]!.at, goal);
        expect(way.length).toBeGreaterThan(1);
        expect(way.at(-1)).toEqual(goal);
        for (let t = 0; t < 14; t += 1 / 30) {
          party = walk(city, all, party, null, way[0] ?? null, 1 / 30);
          const [first] = party;
          if (way[0] && Math.hypot(way[0][0] - first!.at[0], way[0][1] - first!.at[1]) < 0.4)
            way = way.slice(1);
        }
        for (const [i, { at: here }] of party.entries()) {
          expect(parted(here, goal), `${i} at ${at.join()} ${side}`).toBe(false);
          expect(Math.hypot(here[0] - goal[0], here[1] - goal[1])).toBeLessThan(7);
        }
      }
    expect(walls).toBeGreaterThan(8);
  });
  it.each([
    ["smiths", [-41, -12.3], "smiths-hall"],
    ["jewelers", [31.5, -28.8], "jewelers-hall"],
    ["alchemists", [40.5, -11.1], "alchemists-hall"],
    ["tailors", [18.9, -37.5], "tailors-hall"],
    ["leatherworkers", [-29, -30.4], "leather-hall"],
    ["adventurers", [-16.3, -38.7], "adventurers-hall"],
  ] as const)(
    "in the %s' court one walks round people, and gets before each house",
    (_, gate, hall) => {
      const people = peopled(city, gatherFolk(city));
      const map = new Ground(settled(city), all);
      const middle = city.buildings.find(({ id }) => id === hall)!.at;
      const fronts = city.buildings.filter(
        ({ at }) => Math.hypot(at[0] - middle[0], at[1] - middle[1]) < 27,
      );
      expect(fronts.length).toBeGreaterThan(2);
      let from: Spot = [...gate];
      for (const { id, name, at, turn } of fronts)
        for (const aside of [-3, 0, 3]) {
          const a = (turn * Math.PI) / 180;
          // Where a tap on the ground before it may land.
          let goal: Spot = [
            at[0] + aside * Math.cos(a) + 7 * Math.sin(a),
            at[1] + aside * Math.sin(a) - 7 * Math.cos(a),
          ];
          for (let i = 0; i < 12; i++) goal = clear(people, all, goal);
          let way = route(map, from, goal);
          let one: Walker[] = [{ at: from, facing: [0, 1] }];
          for (let t = 0; t < 40 && way[0]; t += 1 / 20) {
            one = walk(people, all, one, null, way[0], 1 / 20);
            const [u, v] = one[0]!.at;
            if (Math.hypot(way[0][0] - u, way[0][1] - v) < (way.length > 1 ? 0.4 : 0.15))
              way = way.slice(1);
          }
          expect(way, `to ${id} ${aside}`).toEqual([]);
          expect(name).toBeTruthy();
          from = one[0]!.at;
        }
    },
  );
  it("a tap on a building leads to its door, on the side one sees", () => {
    ground.work();
    for (const place of tappable(city)) {
      const { id, at, turn } = place;
      // Outside the walls one gets only a few steps.
      if (Math.hypot(...at) > 90) continue;
      const goal = doorstep(city, all, place);
      const a = (turn * Math.PI) / 180;
      const out = (goal[0] - at[0]) * Math.sin(a) - (goal[1] - at[1]) * Math.cos(a);
      expect(out, `${id} at ${at.join()}`).toBeGreaterThan(0);
      expect(Math.hypot(goal[0] - at[0], goal[1] - at[1])).toBeLessThan(11);
    }
    for (const place of [...city.buildings, ...city.stalls]) {
      const goal = doorstep(city, all, place);
      expect(before(city, all, goal)?.id).toBe(place.id);
      expect(route(ground, city.start, goal).at(-1), place.id).toEqual(goal);
    }
  });
  it("nobody stays behind at the corner of a house or a gate", () => {
    const door = (id: string): Spot =>
      settle(
        doorstep(
          city,
          all,
          city.buildings.find((b) => b.id === id)!,
        ),
      );
    for (const [from, to] of [
      ["leather-hall", "tailors-looms"],
      ["alchemists-hall", "leather-tannery"],
      ["jewelers-lodging", "smiths-forges"],
      ["inn", "adventurers-hall"],
    ] as const) {
      let party = gather(city, all, door(from), 4);
      let way = route(ground, party[0]!.at, door(to));
      for (let t = 0; t < 60; t += 1 / 20) {
        party = walk(city, all, party, null, way[0] ?? null, 1 / 20);
        const [x, y] = party[0]!.at;
        if (way[0] && Math.hypot(way[0][0] - x, way[0][1] - y) < 0.4) way = way.slice(1);
      }
      for (const { at } of party)
        expect(
          Math.hypot(at[0] - party[0]!.at[0], at[1] - party[0]!.at[1]),
          `${from} to ${to}`,
        ).toBeLessThan(8);
    }
  });
  it("no way leads along the foot of the city's wall, only out through its gates", () => {
    const beyond = ("round" in city.edge && city.edge.beyond) || [];
    const gates = city.background.filter(({ model }) => model === "city-gate");
    for (const [i, [u, v]] of beyond.entries())
      for (const [p, q] of beyond.slice(i + 1))
        for (const [x, y] of route(ground, settle([u, v]), settle([p, q])))
          if (Math.hypot(x, y) > 90.1)
            expect(
              Math.min(...gates.map(({ at }) => Math.hypot(at[0] - x, at[1] - y))),
              `${x}, ${y}`,
            ).toBeLessThan(8);
  });
  it("what the map says is free is what the whole town says", () => {
    ground.work();
    for (let square = 0; square < ground.squares; square += 7) {
      const at = ground.middle(square);
      const free = clear(city, all, at);
      const is = Math.hypot(free[0] - at[0], free[1] - at[1]) < 0.05;
      expect(ground.area(square) > 0, at.join()).toBe(is);
    }
  });
  it("a tap anywhere leads somewhere one gets to, and there if one can", () => {
    let there = 0;
    let shut = 0;
    for (let x = -88; x <= 88; x += 11)
      for (let y = -88; y <= -2; y += 9.5) {
        const goal = settle([x, y]);
        let way = route(ground, city.start, goal);
        const end = way.at(-1)!;
        if (Math.hypot(end[0] - goal[0], end[1] - goal[1]) < 0.01) there++;
        else shut++;
        let one: Walker[] = [{ at: city.start, facing: [0, 1] }];
        for (let t = 0; t < 60 && way[0]; t += 1 / 20) {
          one = walk(city, all, one, null, way[0], 1 / 20);
          const [u, v] = one[0]!.at;
          if (Math.hypot(way[0][0] - u, way[0][1] - v) < (way.length > 1 ? 0.4 : 0.15))
            way = way.slice(1);
        }
        expect(way, `to ${goal.join()}`).toEqual([]);
      }
    expect(there).toBeGreaterThan(100);
    // The meadow behind the walls: no gate leads there.
    expect(shut).toBeGreaterThan(0);
  });
  it("in the town of today a tap on the dungeon's door leads down the stair", () => {
    const town = loadTown();
    const its = new Set([...town.buildings, ...town.stalls].map((b) => b.id));
    for (const model of ["entrance", "gatehouse"] as const) {
      const plan = { ...town, entrance: { ...town.entrance, model } };
      const door: Spot = [plan.entrance.at[0], plan.entrance.at[1] + 3.2];
      for (const from of [town.start, [-9, 3], [9, 3]] as Spot[]) {
        const start = clear(plan, its, from);
        let way = route(new Ground(plan, its), start, door);
        let one: Walker[] = [{ at: start, facing: [0, 1] }];
        for (let t = 0; t < 30 && way[0]; t += 1 / 30) {
          one = walk(plan, its, one, null, way[0], 1 / 30);
          const [u, v] = one[0]!.at;
          if (Math.hypot(way[0][0] - u, way[0][1] - v) < (way.length > 1 ? 0.4 : 0.15))
            way = way.slice(1);
        }
        expect(atDoor(plan, one[0]!.at), `${model} from ${from.join()}`).toBe(true);
      }
    }
  });
  it("from the outer streets one gets through the guild's court to the dungeon's square", () => {
    const beyond = ("round" in city.edge && city.edge.beyond) || [];
    expect(beyond.length).toBeGreaterThan(1);
    for (const [u, v] of beyond) {
      const way = route(ground, [u, v], [-12, -17]);
      expect(way.at(-1)).toEqual([-12, -17]);
      const [long, straight] = [
        way.reduce((sum, at, i) => {
          const from = way[i - 1] ?? [u, v];
          return sum + Math.hypot(at[0] - from[0]!, at[1] - from[1]!);
        }, 0),
        Math.hypot(u + 12, v + 17),
      ];
      expect(long / straight).toBeLessThan(1.1);
    }
  });
  it("whoever strolls walks where there is room, as far as the party gets", () => {
    const { round } = city.edge as { round: number };
    for (const { id, at, way = [] } of city.folk)
      way.forEach((to, i) => {
        const from = way[i - 1] ?? at;
        if (Math.hypot(...from) > round || Math.hypot(...to) > round) return;
        expect(openLine(city, all, from, to), `${id} to ${to.join()}`).toBe(true);
      });
  });
  it("its people and the party's first place have room", () => {
    for (const { id, at } of [...city.folk, { id: "start", at: city.start }]) {
      const free = clear(city, all, at);
      expect(Math.hypot(free[0] - at[0], free[1] - at[1]), id).toBeLessThan(0.4);
    }
  });
});

describe("somebody who only stands there", () => {
  /** An arm of one triangle on a bone that is raised and moved. */
  const figure = (facing = 1.1) => {
    const root = new Group();
    const bone = new Bone();
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    geometry.setAttribute("skinIndex", new Uint16BufferAttribute(new Array(12).fill(0), 4));
    const whole = [1, 0, 0, 0];
    geometry.setAttribute(
      "skinWeight",
      new Float32BufferAttribute([...whole, ...whole, ...whole], 4),
    );
    const skin = new SkinnedMesh(geometry, new MeshBasicMaterial());
    root.add(bone, skin);
    skin.bind(new Skeleton([bone]));
    bone.position.set(0, 1, 0);
    bone.rotation.z = 0.7;
    root.position.set(4, 0, -3);
    root.rotation.y = facing;
    root.scale.setScalar(1.5);
    const scene = new Scene();
    scene.add(root);
    scene.updateMatrixWorld(true);
    return { scene, root, bone, skin };
  };
  const cornerOf = (skin: SkinnedMesh) =>
    skin.localToWorld(skin.applyBoneTransform(1, new Vector3(1, 0, 0)));

  it("stands as the figure stood, whatever its bones do afterwards", () => {
    const { scene, root, bone, skin } = figure();
    const before = cornerOf(skin);
    const still = standStill(root);
    const copy = scene.children.at(-1)!.children[0] as SkinnedMesh;
    scene.updateMatrixWorld(true);
    bone.rotation.z = 2;
    const m = new Matrix4().fromArray(copy.skeleton.boneMatrices!, 0);
    const now = new Vector3(1, 0, 0)
      .applyMatrix4(copy.bindMatrix)
      .applyMatrix4(m)
      .applyMatrix4(copy.bindMatrixInverse)
      .applyMatrix4(copy.matrixWorld);
    expect(now.distanceTo(before)).toBeLessThan(1e-5);
    still.dispose();
    expect(scene.children).toEqual([root]);
  });
  it("breathes on its feet, whichever way it faces", () => {
    for (const facing of [0, 1.5, 2.6, -2.6]) {
      const { scene, root, skin } = figure(facing);
      const before = cornerOf(skin);
      standStill(root).breathe(3);
      scene.updateMatrixWorld(true);
      const copy = scene.children.at(-1)!.children[0] as SkinnedMesh;
      const now = new Vector3(1, 0, 0)
        .applyMatrix4(copy.bindMatrix)
        .applyMatrix4(new Matrix4().fromArray(copy.skeleton.boneMatrices!, 0))
        .applyMatrix4(copy.bindMatrixInverse)
        .applyMatrix4(copy.matrixWorld);
      expect(now.distanceTo(before), `facing ${facing}`).toBeLessThan(0.05);
    }
  });
  it("is not made of somebody who is hidden", () => {
    const { root } = figure();
    root.visible = false;
    expect(() => standStill(root)).toThrow();
  });
});
