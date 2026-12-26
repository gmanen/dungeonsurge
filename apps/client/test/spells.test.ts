/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { Vector2 } from "three";
import { expect, test } from "vitest";
import { loadContent } from "@dungeonsurge/content";
import { hexKey, worldToHex } from "@dungeonsurge/core";
import { createReached } from "../src/fight/reached.ts";
import { UNIT } from "../src/scene/iso.ts";
import { wandering } from "../src/scene/models/gaze.ts";
import { FIGHT_MOODS, HALF, MOODS, partNames } from "../src/scene/models/kit.ts";
import { unsqueeze } from "../src/scene/models/squeezed.ts";
import { erupt, KINDS, roomAt } from "../src/scene/eruptions.ts";
import {
  fallFrom,
  layAcross,
  poseHumanoid,
  poseCrouched,
  poseStooped,
  type Fall,
  type Motion,
} from "../src/scene/pose.ts";
import { lumpsOf, roomBeside, STEPS, stepOf } from "../src/scene/spells.ts";

const everywhere = () => true;

test("a long spell gathers in even steps, the last of them before it hits", () => {
  expect([0, 0.24, 0.25, 0.5, 0.75, 0.99, 1].map(stepOf)).toEqual([
    1,
    1,
    2,
    3,
    STEPS,
    STEPS,
    STEPS,
  ]);
});

test("the largest fire comes down at the moment of the hit, the others right after it", () => {
  for (let i = 0; i < 40; i++) {
    const at = [i * 1.7, i * -0.9] as const;
    const [first, ...others] = lumpsOf(at, [at[0] + 9, at[1]], 5.5, everywhere);
    expect(first).toEqual({ at, late: 0, size: 1 });
    expect(others.length).toBeGreaterThanOrEqual(5);
    expect(others.length).toBeLessThanOrEqual(7);
    for (const lump of others) {
      expect(lump.late).toBeGreaterThan(0);
      expect(lump.late).toBeLessThan(0.15);
      expect(lump.size).toBeLessThan(0.75);
      expect(Math.hypot(lump.at[0] - at[0], lump.at[1] - at[1])).toBeLessThan(5.5);
    }
  }
});

test("no fire lands in a wall, and the one in the middle always lands", () => {
  const left = ([x]: readonly [number, number]) => x < 0;
  const lumps = lumpsOf([0, 0], [9, 0], 5.5, left);
  expect(lumps[0]!.at).toEqual([0, 0]);
  for (const lump of lumps.slice(1)) expect(lump.at[0]).toBeLessThan(0);
});

test("every kind of burst draws something, but nothing where there is no floor", () => {
  for (const kind of Object.keys(KINDS)) {
    expect(erupt(kind, [3, 4], [9, 4], 3, false, everywhere).stands.length).toBeGreaterThan(3);
    expect(erupt(kind, [3, 4], [3, 4], 3, false, () => false).stands).toEqual([]);
  }
});

test("a burst cast round oneself leaves the middle free, an ally's has fewer pieces", () => {
  for (const kind of Object.keys(KINDS)) {
    const own = erupt(kind, [3, 4], [3, 4], 6, false, everywhere).stands;
    for (const { foot } of own) expect(Math.hypot(foot[0] - 3, foot[1] - 4)).toBeGreaterThan(0.7);
    const ally = erupt(kind, [3, 4], [3, 4], 6, true, everywhere).stands;
    expect(ally.length).toBeLessThan(own.length);
  }
});

const motion = (more: Partial<Motion>): Motion => ({
  time: 0,
  stride: 0,
  pace: 0,
  windup: null,
  gesture: null,
  guard: true,
  down: false,
  asleep: false,
  stunned: false,
  hold: { style: "slash", both: false, shield: false },
  ...more,
});

test("a monster on guard does not stand like a statue", () => {
  const chests = [0, 0.4, 0.8, 1.2].map((time) => poseStooped(motion({ time })).turns.chest![0]);
  expect(Math.max(...chests) - Math.min(...chests)).toBeGreaterThan(0.03);
});

test("a step aside moves the feet across instead of ahead", () => {
  const reach = (aside: number, axis: 0 | 2) => {
    const at = Array.from({ length: 16 }, (_, i) => {
      const stride = (i / 16) * Math.PI * 2;
      const { hips, thighL } = poseHumanoid(motion({ stride, pace: 0.5, aside })).turns;
      return hips![axis] + thighL![axis];
    });
    return Math.max(...at) - Math.min(...at);
  };
  expect(reach(1, 2)).toBeGreaterThan(0.3);
  expect(reach(0, 2)).toBeLessThan(0.01);
  expect(reach(1, 0)).toBeLessThan(reach(0, 0));
});

test("whoever runs aside turns the hips that way, keeps facing the enemy and does not tangle the legs", () => {
  for (const aside of [-1, -0.7, 0.7, 1])
    for (let i = 0; i < 16; i++) {
      const stride = (i / 16) * Math.PI * 2;
      const { thighL, thighR, hips, chest } = poseHumanoid(
        motion({ stride, pace: 1, aside }),
      ).turns;
      const ahead = poseHumanoid(motion({ stride, pace: 1, aside: 0 })).turns;
      expect(Math.sign(hips![1])).toBe(Math.sign(aside));
      expect(hips![1] + chest![1]).toBeCloseTo(ahead.hips![1] + ahead.chest![1]);
      // The left leg stays left of the right one, but for a hand's width.
      expect(thighL![2] - thighR![2]).toBeGreaterThan(-0.2);
    }
});

test("falls differ, and follow the blow", () => {
  expect(fallFrom(-1, 0, 0.1)).toBe("front");
  expect(fallFrom(0, 1, 0.1)).toBe("side");
  expect(new Set([0.1, 0.6, 0.9].map((c) => fallFrom(1, 0, c))).size).toBe(3);
  const end = (how: Fall) =>
    JSON.stringify(poseStooped(motion({ down: true, fall: { how, side: 1, t: 5 } })));
  expect(new Set((["back", "front", "side"] as const).map(end)).size).toBe(3);
});

test("a body on its side lies across the view, whichever way it faced", () => {
  const away = -Math.PI / 3;
  for (let angle = -3; angle <= 3; angle += 0.25) {
    // It lies square to where it faces.
    const lies = angle + layAcross("side", angle, away) + Math.PI / 2;
    expect(Math.abs(Math.cos(lies - away))).toBeLessThan(0.45);
    expect(layAcross("front", angle, away)).toBe(0);
  }
  expect(layAcross("knees-side", away, away)).toBeCloseTo(0);
});

test("a blow from the left does not look like one from the right", () => {
  const chest = (left: number) =>
    poseStooped(
      motion({
        gesture: { kind: "hit", style: "slash", t: 0.2 },
        blow: { ahead: 0, left, hard: 1 },
      }),
    ).turns.chest;
  expect(chest(1)).not.toEqual(chest(-1));
});

test("a robe down to the ground keeps the steps short", () => {
  const widest = (robed: boolean) =>
    Math.max(
      ...Array.from({ length: 16 }, (_, i) =>
        Math.abs(
          poseStooped(motion({ guard: false, stride: (i / 16) * Math.PI * 2, pace: 0.5, robed }))
            .turns.thighL![0],
        ),
      ),
    );
  expect(widest(true)).toBeLessThan(widest(false));
});

test("a mark on the floor ends where the floor does", () => {
  const room = roomAt([0, 0], 2, ([x]) => x < 1);
  // Eight ways round, the first towards the wall and the fifth away from it.
  expect(room[0]).toBeLessThanOrEqual(1);
  expect(room[0]).toBeGreaterThan(0.6);
  expect(room[4]).toBeGreaterThan(2);
});

test("ground on fire or frozen does not show on a wall or behind it", () => {
  const floor: string[] = [];
  for (let q = -9; q <= 9; q++)
    for (let r = -9; r <= 9; r++)
      // One row of wall, and another room behind it.
      if (r !== 2) floor.push(hexKey({ q, r }));
  const room = new Set(floor);
  const reached = createReached();
  const rays = reached.rays(loadContent(), { floor }, { x: 0, y: 0 }, 4 * UNIT);
  let far = 0;
  for (const { angle, edge } of rays) {
    const [x, y] = [Math.cos(angle) * edge, Math.sin(angle) * edge];
    // A hair back towards the middle: its edge lies on the wall's foot.
    const at = worldToHex({ x: x * 0.96, y: y * 0.96 });
    expect(room.has(hexKey(at))).toBe(true);
    expect(at.r).toBeLessThan(2);
    far = Math.max(far, edge);
  }
  expect(far).toBeCloseTo(4);
});

test.each([
  "thessaly",
  "corvin",
  "maren",
  "hale",
  "rhosyn",
  "brakk",
  "dorn",
  "finch",
  "odo",
  "quill",
  "isolde",
  "elin",
  "orwen",
  "pim",
  "wren",
  "ilse",
  "rurik",
  "tomas",
  "aldric",
  "ysolt",
  "veska",
  "anselma",
  "shade",
])(
  "the face of %s shows every mood of a fight, and the rarer ones where its eyes close in steps",
  async (who) => {
    const namesIn = async (folder: string): Promise<string[]> => {
      const file = readFileSync(new URL(`../public/${folder}/${who}.glb`, import.meta.url));
      return partNames(await unsqueeze(new Uint8Array(file).buffer));
    };
    const names = await namesIn("characters");
    for (const mood of FIGHT_MOODS) expect(names).toContain(`face:${who}:${mood}`);
    if (!names.includes(`face:${who}${HALF}`)) return;
    // Two moods too fine for the distance of a fight: they are in the file for close-ups, with all the others.
    const near = await namesIn("closeups");
    for (const mood of MOODS) expect(near).toContain(`face:${who}:${mood}`);
  },
);

test.each(readdirSync(new URL("../public/closeups/", import.meta.url)))(
  "the head for close-ups in %s fits on its body, and is not too much for a phone",
  async (name) => {
    const read = async (folder: string) => {
      const file = readFileSync(new URL(`../public/${folder}/${name}`, import.meta.url));
      const whole = await unsqueeze(new Uint8Array(file).buffer);
      const length = new DataView(whole).getUint32(12, true);
      const json = JSON.parse(new TextDecoder().decode(new Uint8Array(whole, 20, length))) as {
        nodes: Array<{ name: string; mesh?: number }>;
        skins: Array<{ joints: number[] }>;
        meshes: Array<{ name: string; primitives: Array<{ indices: number }> }>;
        accessors: Array<{ count: number }>;
      };
      return { json, size: file.byteLength };
    };
    const [near, body] = await Promise.all([read("closeups"), read("characters")]);
    expect(near.size).toBeLessThan(800_000);
    const bones = new Set(body.json.nodes.flatMap((n) => (n.mesh === undefined ? [n.name] : [])));
    for (const { joints } of near.json.skins)
      for (const joint of joints) expect(bones).toContain(near.json.nodes[joint]?.name);
    for (const { name: part, primitives } of near.json.meshes) {
      const triangles = near.json.accessors[primitives[0]!.indices]!.count / 3;
      expect(triangles).toBeLessThanOrEqual(part.startsWith("hair:") ? 45_000 : 8_000);
    }
    expect(near.json.meshes.some((m) => m.name.startsWith("iris:"))).toBe(true);
  },
);

test("eyes with nothing to look at stay a while, then are elsewhere at once, and never leave the lids", () => {
  const at = new Vector2();
  // Any numbers will do, the same each time.
  let seed = 5;
  const look = wandering(at, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
  let jumps = 0;
  let still = 0;
  for (let i = 0; i < 60 * 60; i++) {
    const before = at.clone();
    look(1 / 60);
    if (at.equals(before)) still++;
    else jumps++;
    expect(Math.abs(at.x)).toBeLessThanOrEqual(0.36);
    expect(Math.abs(at.y)).toBeLessThanOrEqual(0.16);
  }
  expect(jumps).toBeGreaterThan(10);
  expect(jumps).toBeLessThan(60);
  expect(still).toBeGreaterThan(3500);
});

test("a goblin sinks over its bow, where others straighten", () => {
  const drawn = motion({ guard: true, windup: { style: "shoot", t: 0.95 } });
  const [low, tall] = [poseCrouched(drawn), poseStooped(drawn)];
  expect(low.lift).toBeLessThan(tall.lift - 0.1);
  expect(low.turns.chest![0]).toBeGreaterThan(tall.turns.chest![0] + 0.2);
  expect(low.turns.thighL![2] - low.turns.thighR![2]).toBeGreaterThan(0.5);
});

test("a volley that lands on one spot covers little more than twice what one bolt does", () => {
  expect(roomBeside(0)).toBe(1);
  const covered = [0, 1, 2, 3, 4].reduce((sum, others) => sum + roomBeside(others) ** 2, 0);
  expect(covered).toBeLessThan(2.2);
});
