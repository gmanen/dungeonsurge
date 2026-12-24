import { loadTown, type Town } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { sceneToTown, townToScene } from "../src/scene/town.ts";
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
