import { loadTown, type Town } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { sceneToTown, townToScene } from "../src/scene/town.ts";
import { gatherFolk, moveFolk, peopled } from "../src/town/folk.ts";
import {
  atDoor,
  before,
  clear,
  heightAt,
  seenAt,
  walk,
  type Spot,
  type Walker,
} from "../src/town/walk.ts";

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
