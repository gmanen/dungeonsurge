/** The Adventurer's own skills: what each is for, and that their damage is consistent. */
import { skillMove, type Move } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { dodgeWait } from "../../src/index.ts";
import { content } from "../helpers.ts";
import { begin, body, of, play, scene, unit, type Place } from "./helpers.ts";

const root = content.jobs.find((j) => j.parents.length === 0 && j.holder !== "companion")!;
const own = content.skills.filter((s) => s.job === root.id);
const blows = own.flatMap((s) => {
  const move = skillMove(content, s, { [s.id]: 1 });
  return move && move.power > 0 ? [move] : [];
});

const strikesOne = ({ shape }: Move) =>
  shape.type === "single" || (shape.type === "line" && !shape.through);
/** It decides where enemies are or go, besides wounding them. */
const controls = (m: Move) => !!m.applies || !!m.leaves || (m.push ?? 0) > 0.5;
/** The rule of docs/design/06-08-combat.md, "How hard a skill hits". */
const fair = (m: Move) =>
  (1 + 0.15 * (m.cooldown ?? 0)) * (strikesOne(m) ? 1 : 0.6) * (controls(m) ? 0.75 : 1);

const teach = (skills: Record<string, number>, monsters: Array<[string, Place]>, leader?: string) =>
  scene({ brakk: [0, 0], monsters }, { skills: { brakk: skills }, ...(leader ? { leader } : {}) });
const lost = (events: ReturnType<typeof play>, id: string) =>
  of(events, "damaged")
    .filter((e) => e.unit === id)
    .reduce((sum, e) => sum + e.amount, 0);

describe("how hard the Adventurer's skills hit", () => {
  it("goes by the wait, by how many they strike and by what else they do", () => {
    expect(blows.length).toBeGreaterThan(3);
    for (const move of blows) {
      expect(move.power / fair(move), move.name).toBeGreaterThan(0.9);
      expect(move.power / fair(move), move.name).toBeLessThan(1.1);
    }
  });

  it("one that strikes a single enemy hits harder than any that can strike several", () => {
    const [one, many] = [true, false].map((x) => blows.filter((m) => strikesOne(m) === x));
    expect(Math.min(...one!.map((m) => m.power))).toBeGreaterThan(
      Math.max(...many!.map((m) => m.power)),
    );
  });

  it("there is more to learn than an adventurer has points for", () => {
    expect(own.reduce((sum, s) => sum + s.maxLevel, 0)).toBeGreaterThan(30);
    expect(own.filter((s) => s.move).length).toBeGreaterThan(content.rules.loadoutLimit);
  });
});

describe("the Adventurer's skills", () => {
  const near: Array<[string, Place]> = [
    ["goblin-chief", [1.3, 0]],
    ["goblin-chief", [-1.3, 0]],
  ];

  it("a thrown stone stops a blow on its way, and only strikes the first in its way", () => {
    const sc = teach({ "stone-throw": 1 }, [
      ["goblin-chief", [3, 0]],
      ["goblin-chief", [5, 0]],
    ]);
    begin(sc, "m1", "goblin-club", "brakk");
    const events = play(sc, 0.5, { skill: "stone-throw", aim: { x: 3, y: 0 } });
    expect(of(events, "moveStopped").map((e) => e.unit)).toContain("m1");
    expect(lost(events, "m1")).toBeGreaterThan(0);
    expect(lost(events, "m2")).toBe(0);
  });

  it("a stone hits somebody with sand in their eyes harder", () => {
    const blow = (sand: boolean) => {
      const sc = teach({ "stone-throw": 1, "sand-in-the-eyes": 1 }, [["goblin-chief", [1.5, 0]]]);
      if (sand) play(sc, 0.5, { skill: "sand-in-the-eyes", aim: { x: 2, y: 0 } });
      return lost(play(sc, 0.5, { skill: "stone-throw", aim: { x: 2, y: 0 } }), "m1");
    };
    expect(blow(true)).toBeGreaterThan(blow(false) * 1.4);
  });

  it("a leg sweep slows everyone around, whom a shoulder barge then hits harder", () => {
    const sc = teach({ "leg-sweep": 1, "shoulder-barge": 1 }, near);
    play(sc, 0.5, { skill: "leg-sweep" });
    for (const id of ["m1", "m2"])
      expect(unit(sc, id).statuses.map((x) => x.status)).toContain("slow");
    const events = play(sc, 0.4, { skill: "shoulder-barge", aim: { x: 2, y: 0 } });
    expect(of(events, "paidOff")).toMatchObject([{ skill: "shoulder-barge", on: "m1" }]);
  });

  it("a fire flask bursts where it is thrown and leaves the ground burning", () => {
    const sc = teach({ "fire-flask": 1 }, [
      ["goblin-chief", [5, 0]],
      ["goblin-chief", [5, 1]],
      ["goblin-chief", [2, 0]],
    ]);
    const events = play(sc, 0.5, { skill: "fire-flask", aim: { x: 5, y: 0.4 } });
    expect(of(events, "groundLaid")).toMatchObject([{ ground: "burning-ground" }]);
    expect(lost(events, "m1")).toBeGreaterThan(0);
    expect(lost(events, "m2")).toBeGreaterThan(0);
    // It flies over whoever stands in between.
    expect(lost(events, "m3")).toBe(0);
  });

  it("a second wind makes blows hit harder, with any weapon", () => {
    for (const leader of ["warrior-sword-and-board", "thief-daggers"]) {
      const blow = (first: boolean) => {
        const sc = teach(
          { "second-wind": 5, "stone-throw": 1 },
          [["goblin-chief", [2, 0]]],
          leader,
        );
        if (first) play(sc, 0.4, { skill: "second-wind" });
        return lost(play(sc, 0.5, { skill: "stone-throw", aim: { x: 2, y: 0 } }), "m1");
      };
      expect(blow(true), leader).toBeGreaterThan(blow(false) * 1.2);
    }
  });

  it("quick feet dodge again sooner", () => {
    const again = (skills: Record<string, number>) => {
      const sc = teach(skills, [["giant-rat", [9, 0]]]);
      play(sc, 0.02, { dodge: true });
      return body(sc, "brakk").dodgeReadyAt;
    };
    expect(again({ "quick-feet": 3 })).toBeLessThan(again({}) - 0.2);
    // However good, a dodge has to be over first.
    const { seconds } = content.combat.player.dodge;
    expect(dodgeWait(content, { passives: [{ type: "dodge", sooner: 9 }] })).toBe(seconds);
  });
});
