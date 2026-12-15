import { describe, expect, it } from "vitest";
import { skillBlocker, skillTargets, strikeHitChance } from "../src/index.ts";
import {
  act,
  at,
  content,
  contentWith,
  damageTo,
  eventsOf,
  knows,
  nextTurnOf,
  refusal,
  startFight,
  stats,
  sureContent,
  tough,
  turnOf,
} from "./helpers.ts";

// SPI 6: heals and Smite get +3 from the stat.
const acolyte = (skills: Record<string, number>) => knows(skills, stats({ spi: 6 }));

describe("Heal and Devotion (Acolyte signature)", () => {
  const fight = (skills: Record<string, number>) => {
    const state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: acolyte(skills) },
        { team: "players", at: [2, 0], spec: tough },
        { team: "monsters", at: [5, 0] },
      ]),
      "p1",
    ).state;
    state.units.p2!.hp -= 50;
    return state;
  };

  it("heals an ally up to 3 hexes away for 10 plus half of SPI", () => {
    const { events } = act(fight({ heal: 1 }), { type: "skill", skill: "heal", target: at(2, 0) });
    expect(eventsOf(events, "healed")).toEqual([
      expect.objectContaining({ unit: "p2", amount: 13, source: "p1" }),
    ]);
  });

  it("builds 1 devotion for each heal that restores HP", () => {
    let state = fight({ heal: 1, devotion: 1 });
    const first = act(state, { type: "skill", skill: "heal", target: at(2, 0) });
    expect(eventsOf(first.events, "resourceChanged")).toEqual([
      { type: "resourceChanged", unit: "p1", resource: "devotion", value: 1 },
    ]);
    state = nextTurnOf(first.state, "p1").state;
    state = act(state, { type: "skill", skill: "heal", target: at(2, 0) }).state;
    expect(state.units.p1!.resources.devotion).toBe(2);
  });

  it("builds no devotion when nobody needed the heal", () => {
    const state = fight({ heal: 1, devotion: 1 });
    state.units.p2!.hp = state.units.p2!.maxHp;
    const { events } = act(state, { type: "skill", skill: "heal", target: at(2, 0) });
    expect(eventsOf(events, "healed")[0]?.amount).toBe(0);
    expect(eventsOf(events, "resourceChanged")).toEqual([]);
  });

  it("never holds more devotion than its cap", () => {
    const state = fight({ heal: 1, devotion: 1 });
    state.units.p1!.resources.devotion = 5;
    const { state: after } = act(state, { type: "skill", skill: "heal", target: at(2, 0) });
    expect(after.units.p1!.resources.devotion).toBe(5);
  });
});

describe("First Aid", () => {
  it("patches up an adjacent ally, and builds devotion for an Acolyte too", () => {
    const state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: acolyte({ "first-aid": 1, devotion: 1 }) },
        { team: "players", at: [1, 0], spec: tough },
        { team: "players", at: [2, 0], spec: tough },
        { team: "monsters", at: [5, 0] },
      ]),
      "p1",
    ).state;
    state.units.p2!.hp -= 50;
    // Only itself and the ally next to it are in reach.
    expect(skillTargets(sureContent, state, "first-aid")).toEqual([at(0, 0), at(1, 0)]);

    const { state: after, events } = act(state, {
      type: "skill",
      skill: "first-aid",
      target: at(1, 0),
    });
    expect(eventsOf(events, "healed")[0]).toMatchObject({ unit: "p2", amount: 9 }); // 6 + 3
    expect(after.units.p1!.resources.devotion).toBe(1);
  });
});

describe("Smite", () => {
  const fight = (devotion: number) => {
    const state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: acolyte({ smite: 1, devotion: 1 }) },
        { team: "monsters", at: [2, 0], spec: { ...tough, armor: 10 } },
      ]),
      "p1",
    ).state;
    state.units.p1!.resources.devotion = devotion;
    return state;
  };

  it("spends all devotion: 4 holy damage per point, plus half of SPI, through armor", () => {
    const { state, events } = act(fight(3), { type: "skill", skill: "smite", target: at(2, 0) });
    expect(eventsOf(events, "damaged")).toEqual([
      expect.objectContaining({ unit: "m1", amount: 15, kind: "magic" }),
    ]);
    expect(eventsOf(events, "resourceChanged")).toEqual([
      { type: "resourceChanged", unit: "p1", resource: "devotion", value: 0 },
    ]);
    expect(state.units.p1!.resources.devotion).toBe(0);
  });

  it("hits harder the more devotion was saved up", () => {
    const { events } = act(fight(5), { type: "skill", skill: "smite", target: at(2, 0) });
    expect(damageTo(events, "m1")).toEqual([23]);
  });

  it("makes the target reel: Weak and Slowed by a hex for 2 turns, however little devotion was spent", () => {
    const { state, events } = act(fight(1), { type: "skill", skill: "smite", target: at(2, 0) });
    expect(eventsOf(events, "statusApplied")).toEqual([
      { type: "statusApplied", unit: "m1", status: "weak", turns: 2, potency: 1 },
      { type: "statusApplied", unit: "m1", status: "slow", turns: 2, potency: 1 },
    ]);
    expect(state.units.m1!.statuses.map((s) => s.status)).toEqual(["weak", "slow"]);
  });

  it("cannot be used without devotion", () => {
    const state = fight(0);
    expect(skillBlocker(sureContent, state, "smite")).toBe("Smite needs devotion.");
    expect(skillTargets(sureContent, state, "smite")).toEqual([]);
    expect(refusal(state, { type: "skill", skill: "smite", target: at(2, 0) })).toMatch(/devotion/);
  });

  it("is refused in the words resources.json has for the resource", () => {
    const renamed = contentWith((c) => {
      c.resources.find((r) => r.id === "devotion")!.name = "Faith";
    });
    expect(skillBlocker(renamed, fight(0), "smite")).toBe("Smite needs faith.");
  });
});

describe("Blessing", () => {
  const fight = (c = sureContent) =>
    act(
      turnOf(
        startFight(
          [
            { team: "players", at: [0, 0], spec: knows({ blessing: 1 }, stats({ agi: 40 })) },
            { team: "players", at: [1, 0], spec: stats({ str: 8, agi: 20 }) },
            { team: "monsters", at: [2, 0], spec: stats({ con: 50, agi: 1 }) },
          ],
          { content: c },
        ),
        "p1",
        c,
      ).state,
      { type: "skill", skill: "blessing", target: at(1, 0) },
      c,
    );

  it("makes an ally deal 10% more damage for 2 of its turns", () => {
    const blessed = fight();
    expect(eventsOf(blessed.events, "statusApplied")).toEqual([
      { type: "statusApplied", unit: "p2", status: "blessed", turns: 2, potency: 0.1 },
    ]);

    let state = turnOf(blessed.state, "p2").state;
    expect(damageTo(act(state, { type: "attack", target: "m1" }).events, "m1")).toEqual([11]);
    state = nextTurnOf(state, "p2").state;
    expect(damageTo(act(state, { type: "attack", target: "m1" }).events, "m1")).toEqual([11]);
    // Third turn: the blessing has worn off.
    state = nextTurnOf(state, "p2").state;
    expect(state.units.p2!.statuses).toEqual([]);
    expect(damageTo(act(state, { type: "attack", target: "m1" }).events, "m1")).toEqual([10]);
  });

  it("also makes the ally hit more often", () => {
    // With the real rules: 85% to hit an equally quick target, 95% once blessed.
    const { state } = fight(content);
    const ally = state.units.p2!;
    const target = {
      ...state.units.m1!,
      stats: { ...state.units.m1!.stats, agi: ally.stats.dex! },
    };
    expect(strikeHitChance(content, { ...ally, statuses: [] }, target)).toBeCloseTo(0.85);
    expect(strikeHitChance(content, ally, target)).toBeCloseTo(0.95);
  });
});
