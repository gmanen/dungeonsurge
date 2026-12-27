import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { momentOf } from "../src/scene/blows.ts";
import { FRAME } from "../src/scene/idles.ts";
import type { StrikeStyle } from "../src/scene/models/gear.ts";
import {
  backAcross,
  poseHumanoid,
  poseStooped,
  type Motion,
  type Pose,
} from "../src/scene/pose.ts";

const motion = (style: StrikeStyle, t: number, more: Partial<Motion> = {}): Motion => ({
  time: 0,
  stride: 0,
  pace: 0,
  windup: null,
  gesture: { kind: "strike", style, t, seconds: 0.55, wound: true },
  guard: true,
  down: false,
  asleep: false,
  stunned: false,
  hold: { style, both: style === "heavy" || style === "thrust", shield: false },
  ...more,
});

/** Where an ankle is, over the figure's own place. */
function ankle(p: Pose, side: "L" | "R"): Vector3 {
  const at = new Matrix4().makeTranslation(0, FRAME.hip + p.lift, p.forward);
  const bone = (name: string, x: number, y: number) => {
    const turn = new Quaternion().setFromEuler(new Euler(...(p.turns[name] ?? [0, 0, 0])));
    at.multiply(new Matrix4().compose(new Vector3(x, y, 0), turn, new Vector3(1, 1, 1)));
  };
  bone("hips", p.aside ?? 0, 0);
  bone(`thigh${side}`, side === "L" ? FRAME.leg : -FRAME.leg, -FRAME.drop);
  bone(`shin${side}`, 0, -FRAME.thigh);
  bone(`foot${side}`, 0, -FRAME.shin);
  return new Vector3().setFromMatrixPosition(at);
}

const FLOOR = FRAME.hip - FRAME.drop - FRAME.thigh - FRAME.shin;
const STYLES: StrikeStyle[] = ["slash", "heavy", "thrust", "magic", "claw"];

describe("blows with the whole body", () => {
  it("a hammer too heavy to hold up stands still while its owner breathes; a sword moves with them", () => {
    const hold = { style: "heavy" as const, both: true, shield: false };
    const hands = (rests: boolean) =>
      [0, 0.4, 0.8, 1.2, 1.6].map(
        (time) =>
          poseStooped(
            motion("heavy", 0, { time, gesture: null, low: true, hold: { ...hold, rests } }),
          ).turns.handR![0],
      );
    const moved = (turns: number[]) => Math.max(...turns) - Math.min(...turns);
    expect(moved(hands(true))).toBeCloseTo(0);
    expect(moved(hands(false))).toBeGreaterThan(0.05);
  });

  it.each(STYLES)("%s: the back foot stays where it is while the front one steps in", (style) => {
    for (const beat of [0, 1]) {
      const start = poseHumanoid(motion(style, 0, { beat }));
      const hit = poseHumanoid(motion(style, 0.38, { beat }));
      const [was, is] = [ankle(start, "R"), ankle(hit, "R")];
      expect(Math.hypot(is.x - was.x, is.z - was.z)).toBeLessThan(0.07);
      expect(ankle(hit, "L").z - ankle(start, "L").z).toBeGreaterThan(0.3);
      expect(hit.forward).toBeGreaterThan(0.2);
    }
  });

  it.each(STYLES)("%s: no foot sinks into the floor", (style) => {
    for (let t = 0; t <= 1; t += 0.02)
      for (const side of ["L", "R"] as const)
        expect(ankle(poseHumanoid(motion(style, t)), side).y).toBeGreaterThan(FLOOR - 0.03);
  });

  it.each(STYLES)("%s: it ends over its own place, on guard", (style) => {
    const end = poseHumanoid(motion(style, 1));
    const rest = poseHumanoid(motion(style, 1, { gesture: null }));
    expect(end.forward).toBeCloseTo(rest.forward, 2);
    expect(end.lift).toBeCloseTo(rest.lift, 2);
  });

  it("pushed along, the feet stand still on the floor or step after it", () => {
    let was = 0;
    let slid = 0;
    for (let far = 0; far <= 1.2; far += 0.01) {
      const p = poseHumanoid(motion("slash", 0.42, { drift: [far, 0] }));
      const foot = ankle(p, "L");
      const now = foot.z + far;
      if (far > 0 && foot.y < FLOOR + 0.004) slid += Math.abs(now - was);
      was = now;
    }
    expect(slid).toBeLessThan(0.08);
  });

  it("the player's blow is on its target when it lands, however long it takes", () => {
    for (const seconds of [0.3, 0.4, 0.7, 1])
      expect(momentOf(0.28, seconds, false).swung).toBeCloseTo(1, 5);
  });
});

/** Where the right hand is, over the figure's own place (its weapon's grip). */
function hand(p: Pose): Vector3 {
  const at = new Matrix4().makeTranslation(0, FRAME.hip + p.lift, p.forward);
  const bone = (name: string, x: number, y: number) => {
    const turn = new Quaternion().setFromEuler(new Euler(...(p.turns[name] ?? [0, 0, 0])));
    at.multiply(new Matrix4().compose(new Vector3(x, y, 0), turn, new Vector3(1, 1, 1)));
  };
  bone("hips", p.aside ?? 0, 0);
  bone("chest", 0, FRAME.chest);
  bone("armR", -FRAME.wide, FRAME.shoulder);
  bone("foreR", 0, -FRAME.upper);
  bone("handR", 0, -FRAME.fore);
  return new Vector3().setFromMatrixPosition(at);
}

describe("spells", () => {
  const over = (kind: "cast" | "bless") =>
    hand(
      poseHumanoid(
        motion("slash", 0, {
          gesture: { kind, style: "slash", t: 0.4, seconds: 0.7, wound: true },
          hold: { style: "slash", both: false, shield: true },
        }),
      ),
    );

  it("one at an enemy ends out in front, one for a friend up high", () => {
    const [cast, bless] = [over("cast"), over("bless")];
    expect(cast.z).toBeGreaterThan(bless.z + 0.2);
    expect(bless.y).toBeGreaterThan(cast.y + 0.3);
  });
});

describe("being struck", () => {
  const struck = (t: number, ahead: number, left: number, more: Partial<Motion> = {}) =>
    poseHumanoid(
      motion("slash", t, {
        gesture: { kind: "hit", style: "slash", t },
        blow: { ahead, left, hard: 1 },
        ...more,
      }),
    );

  it("gives way from the blow, and a foot steps after the body", () => {
    const [from, behind, left] = [struck(0.3, 1, 0), struck(0.3, -1, 0), struck(0.3, 0, 1)];
    expect(from.forward).toBeLessThan(-0.1);
    expect(behind.forward).toBeGreaterThan(0.1);
    expect(left.aside).toBeLessThan(-0.1);
    expect(ankle(from, "R").z).toBeLessThan(ankle(struck(0, 1, 0), "R").z - 0.15);
    expect(ankle(behind, "L").z).toBeGreaterThan(ankle(struck(0, 1, 0), "L").z + 0.15);
  });

  it("a hammer too heavy to hold up stays on the floor, from wherever its owner is struck", () => {
    const hold = { style: "heavy" as const, both: true, shield: false, rests: true };
    /** How high the far end of what the right hand holds is. */
    const head = (more: Partial<Motion>) => {
      const p = poseStooped(motion("heavy", 0, { gesture: null, low: true, hold, ...more }));
      const at = new Matrix4().makeTranslation(0, FRAME.hip + p.lift, 0);
      const joints: Array<[string, number, number]> = [
        ["hips", 0, 0],
        ["chest", 0, FRAME.chest],
        ["armR", -FRAME.wide, FRAME.shoulder],
        ["foreR", 0, -FRAME.upper],
        ["handR", 0, -FRAME.fore],
      ];
      for (const [name, x, y] of joints) {
        const turn = new Quaternion().setFromEuler(new Euler(...(p.turns[name] ?? [0, 0, 0])));
        at.multiply(new Matrix4().compose(new Vector3(x, y, 0), turn, new Vector3(1, 1, 1)));
      }
      return new Vector3(0, 0, 1).applyMatrix4(at).y;
    };
    const rest = head({});
    for (const [ahead, left] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const)
      for (const t of [0.1, 0.2, 0.3, 0.5, 0.7]) {
        const hit = head({
          gesture: { kind: "hit", style: "heavy", t },
          blow: { ahead, left, hard: 1.3 },
        });
        expect(Math.abs(hit - rest), `${ahead} ${left} ${t}`).toBeLessThan(0.15);
      }
  });

  it("does not hide a blow that is being drawn back", () => {
    const windup = { style: "slash", t: 1 } as const;
    const calm = poseHumanoid(motion("slash", 0, { gesture: null, windup }));
    const hit = struck(0.3, 1, 0, { windup });
    expect(hit.turns.armR).toEqual(calm.turns.armR);
    expect(hit.turns.handR).toEqual(calm.turns.handR);
  });
});

it("nobody falls on their back with their feet towards the camera", () => {
  for (let angle = -3; angle <= 3; angle += 0.1) {
    const lies = angle + backAcross(angle, 0.7) - 0.7;
    expect(Math.abs(Math.cos(lies))).toBeLessThan(0.5);
  }
});
