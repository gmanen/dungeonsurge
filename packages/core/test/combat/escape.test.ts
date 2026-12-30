import { describe, expect, it } from "vitest";
import { leavesWayOut, spoiltAround, type Threat } from "../../src/combat/escape.ts";
import { mayStrike, sweeps } from "../../src/combat/turns.ts";
import { bodyOf, characters, moveOf, standing } from "../../src/combat/context.ts";
import { harms, reaches } from "../../src/combat/reach.ts";
import {
  createCombat,
  encounterSetup,
  partyBuilds,
  stepCombat,
  type CombatState,
} from "../../src/index.ts";
import { content } from "../helpers.ts";
import { scene, type Place } from "./helpers.ts";

const hard = content.difficulties.find((d) => d.id === "hard")!.pressure;
const { react, spoilt, party } = content.combat.attackers;

/** A circle that breaks out on `at`, so many seconds from now. */
const circle = (at: Place, radius: number, left: number): Threat => ({
  move: {
    ...content.combat.moves.find((m) => m.id === "heavy-club")!,
    shape: { type: "spot", range: 9, radius },
  } as Threat["move"],
  from: { pos: { x: at[0], y: at[1] }, angle: 0 },
  at: { x: at[0], y: at[1] },
  left,
});

/** The blows of monsters on their way. */
const coming = (s: CombatState) =>
  standing(s, "monsters").flatMap((by) => {
    const { move: state, pos, angle } = bodyOf(s, by.id);
    if (!state || state.struck) return [];
    const move = moveOf(content, by, state.id);
    return harms(move) ? [{ state, move, from: { pos, angle } }] : [];
  });

describe("there is always a way out", () => {
  const alone = () => scene({ brakk: [0, 0], monsters: [["cave-spider", [6, 0]]] }).state;

  it("two blows may come together when a step aside takes one out of both", () => {
    const ctx = { s: alone(), content };
    expect(leavesWayOut(ctx, circle([0, 0], 1.2, 1.5), [circle([1, 0], 1.2, 1.5)], react)).toBe(
      true,
    );
  });

  it("a blow waits while those on their way already shut every way out of it", () => {
    const ctx = { s: alone(), content };
    const ring = [0, 1, 2, 3, 4, 5].map((i) =>
      circle([2.4 * Math.cos((i * Math.PI) / 3), 2.4 * Math.sin((i * Math.PI) / 3)], 1.8, 1.2),
    );
    expect(leavesWayOut(ctx, circle([0, 0], 1.2, 1.2), ring, react)).toBe(false);
  });

  it("a blow alone always may: whoever stands with their back to a wall can still dodge", () => {
    const ctx = { s: alone(), content };
    expect(leavesWayOut(ctx, circle([0, 0], 8, 0.8), [], react)).toBe(true);
  });

  it("bad ground is no way out", () => {
    const s = alone();
    s.grounds.push({
      ground: "burning-ground",
      at: { x: 0, y: 0 },
      radius: 5,
      until: 99,
      potency: 1,
      team: "monsters",
      source: "m1",
    });
    const both = [circle([1, 0], 1.2, 1.5)];
    expect(leavesWayOut({ s, content }, circle([0, 0], 1.2, 1.5), both, react)).toBe(false);
  });

  it("where much of the floor is spoilt, no monster spoils more of it", () => {
    const { state: s } = scene({ brakk: [0, 0], monsters: [["web-spinner", [5, 0]]] });
    const [spider, brakk] = [s.units.m1!, s.units.p1!];
    const web = moveOf(content, spider, "web-throw");
    expect(mayStrike({ s, content }, spider, web, brakk)).toBe(true);
    s.grounds.push({
      ground: "webbed-ground",
      at: { x: 0, y: 2 },
      radius: 2,
      until: 99,
      potency: 1,
      team: "monsters",
      source: "m1",
    });
    expect(spoiltAround({ s, content }, { x: 0, y: 0 })).toBeGreaterThan(spoilt);
    expect(mayStrike({ s, content }, spider, web, brakk)).toBe(false);
  });

  it("on hard one more may strike at a party at once, at one of them who has nobody on them yet", () => {
    const { state: s } = scene({
      brakk: [0, 0],
      companions: { dorn: [6, 0], finch: [0, 6], quill: [6, 6] },
      monsters: [
        ["giant-rat", [1, 0]],
        ["giant-rat", [7, 0]],
        ["giant-rat", [1, 6]],
        ["giant-rat", [7, 6]],
      ],
    });
    const [on1, on2, on3, on4] = characters(s);
    const strike = (id: string, target: string) => {
      const { windup, recover } = moveOf(content, s.units[id]!, s.units[id]!.strike);
      const [hitsAt, at] = [s.time + windup, bodyOf(s, target).pos];
      bodyOf(s, id).move = {
        ...{ id: s.units[id]!.strike, startedAt: s.time, hitsAt, endsAt: hitsAt + recover },
        ...{ struck: false, target, at },
      };
    };
    strike("m1", on1!.id);
    strike("m2", on2!.id);
    strike("m3", on3!.id);
    const last = s.units.m4!;
    const may = () => mayStrike({ s, content }, last, moveOf(content, last, last.strike), on4!);
    expect(may()).toBe(false);
    s.pressure = hard;
    expect(may()).toBe(true);
  });

  it.each(["ossuary", "goblin-warband", "spider-nest"])(
    "on hard, in %s, one sweeping blow comes at a time and few fall on the same one",
    (encounter) => {
      let s = createCombat(content, {
        ...encounterSetup(content, { encounter, party: partyBuilds(content, "starter"), seed: 5 }),
        pressure: hard,
      });
      for (const u of Object.values(s.units)) if (u.team === "players") u.hp = u.maxHp = 1e6;
      let blows = 0;
      while (s.time < 25) {
        s = stepCombat(content, s).state;
        const now = coming(s);
        blows = Math.max(blows, now.length);
        expect(now.length).toBeLessThanOrEqual(party.total + hard.more);
        expect(now.filter((b) => sweeps(b.move)).length).toBeLessThanOrEqual(party.sweeping);
        for (const c of characters(s)) {
          const on = now.filter((b) =>
            reaches(content, b.move, b.from, bodyOf(s, c.id).pos, b.state.at),
          );
          expect(on.length).toBeLessThanOrEqual(party.onOne + 1);
        }
      }
      // They still press the party.
      expect(blows).toBeGreaterThan(1);
    },
  );
});
