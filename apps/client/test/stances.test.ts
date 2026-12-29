import { Euler, Quaternion, Vector3 } from "three";
import { expect, test } from "vitest";
import { loadContent, readyBuilds, type Gait } from "@dungeonsurge/content";
import { FRAME } from "../src/scene/idles.ts";
import { poseHumanoid, type Motion, type Pose } from "../src/scene/pose.ts";
import { mannerOf, standPose, type Temper } from "../src/scene/stances.ts";

const TEMPERS: Temper[] = [
  "relaxed",
  "proud",
  "stern",
  "wary",
  "weary",
  "shy",
  "serving",
  "ready",
  "sly",
  "still",
  "eager",
  "appraising",
  "bearing",
];
const pose = (): Pose => ({ turns: {}, lift: 0, rate: 12 }) as unknown as Pose;
const hilt = { at: [0.22, 0.2, 0.08], way: [0, 0.9, 0.4] } as const;

test("every stance has a pose for every bone it moves, at any time", () => {
  for (const temper of TEMPERS)
    for (const torch of [true, false])
      for (const time of [0, 3.1, 47]) {
        const p = pose();
        const open = standPose(p, {
          time,
          frame: FRAME,
          manner: { temper },
          calm: 1,
          torch,
          hilt,
        });
        expect(Object.values(p.turns).flat().every(Number.isFinite), temper).toBe(true);
        // Nobody sinks far, or floats.
        expect(Math.abs(p.lift), temper).toBeLessThan(0.06);
        // The hand with the torch holds on to it.
        expect(open.R === undefined, temper).toBe(torch);
      }
});

test("a weapon at the belt gets the left hand, or both hands are away from it, folded or on a counter", () => {
  const left = (temper: Temper, at?: typeof hilt) => {
    const p = pose();
    const manner = { temper };
    standPose(p, { time: 0, frame: FRAME, manner, calm: 1, torch: false, hilt: at });
    return p.turns.armL;
  };
  const away = TEMPERS.filter((t) => JSON.stringify(left(t)) === JSON.stringify(left(t, hilt)));
  expect(away).toEqual(["shy", "serving", "appraising"]);
});

test("somebody who walks keeps the pose they had", () => {
  const p = pose();
  p.turns.hips = [0.1, 0.2, 0.3];
  standPose(p, { time: 1, frame: FRAME, manner: { temper: "proud" }, calm: 0, torch: false });
  expect(p.turns.hips).toEqual([0.1, 0.2, 0.3]);
  expect(p.lift).toBe(0);
});

test("a stance comes from the data, and nobody in a ready-made party shares one", () => {
  expect(mannerOf("brakk", undefined)).toBeUndefined();
  expect(mannerOf("nobody", "shy")).toEqual({ temper: "shy", round: undefined });
  const content = loadContent();
  const stance = (id: string) =>
    readyBuilds(content).find((b) => b.id === id)?.appearance?.parts?.stance;
  for (const { id, leader, companions } of content.parties) {
    const stances = [leader, ...companions].map(stance).filter(Boolean);
    expect(new Set(stances).size, id).toBe(stances.length);
  }
});

test("a way of running is a person's own: without one they run as everybody does", () => {
  const run = (gait?: Gait, more: Partial<Motion> = {}): Pose =>
    poseHumanoid({
      time: 0,
      stride: 1.1,
      pace: 1.4,
      windup: null,
      gesture: null,
      guard: false,
      free: true,
      down: false,
      asleep: false,
      stunned: false,
      hold: { style: "claw", both: false, shield: false },
      manner: { temper: "shy", gait },
      ...more,
    });
  const none = { lean: 0, shoulders: 0, bounce: 0, trail: 1 };
  const eager = { ...none, lean: 1, shoulders: 1, bounce: 1 };
  expect(run(none)).toEqual(run());
  const [plain, leaning] = [run(), run(eager)];
  expect(leaning.turns.chest![0]).toBeGreaterThan(plain.turns.chest![0] + 0.1);
  expect(Math.abs(leaning.turns.chest![1])).toBeGreaterThan(Math.abs(plain.turns.chest![1]));
  // It is for a run only.
  expect(run(eager, { pace: 0.4 })).toEqual(run(undefined, { pace: 0.4 }));
});

test("the hands of somebody shorter, taller or stouter lie on the same counter", () => {
  const f = FRAME;
  const hand = (
    tall: number,
    fits?: (at: readonly [number, number, number]) => [number, number, number],
  ) => {
    const p = pose();
    standPose(p, {
      time: 0,
      frame: f,
      manner: { temper: "serving", tall, fits },
      calm: 1,
      torch: false,
    });
    const turned = (part: string) => new Quaternion().setFromEuler(new Euler(...p.turns[part]!));
    // From the hand up to the ground: forearm, arm, chest.
    const at = new Vector3(0, -f.fore, 0)
      .applyQuaternion(turned("foreL"))
      .add(new Vector3(0, -f.upper, 0));
    at.applyQuaternion(turned("armL")).add(new Vector3(f.wide, f.shoulder, 0));
    at.applyQuaternion(turned("chest")).add(new Vector3(0, f.hip + f.chest + p.lift, 0));
    return at.multiplyScalar(tall);
  };
  const usual = hand(1);
  for (const tall of [0.94, 1.06]) {
    expect(Math.abs(hand(tall).y - usual.y)).toBeLessThan(0.01);
    expect(Math.abs(hand(tall).z - usual.z)).toBeLessThan(0.01);
  }
  // Wider hips move a hand that rests on them, never one on the counter.
  expect(hand(1, ([x, y, z]) => [x + 0.1, y, z]).distanceTo(usual)).toBeLessThan(1e-9);
});
