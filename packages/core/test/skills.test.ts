import { describe, expect, it } from "vitest";
import { skillArea, skillBlocker, skillTargets } from "../src/index.ts";
import {
  act,
  at,
  eventsOf,
  nextTurnOf,
  refusal,
  spec,
  startFight,
  sureContent,
  turnOf,
} from "./helpers.ts";

const tough = { stats: { ...spec().stats, con: 50 } };

describe("using skills", () => {
  const mage = (extra = {}) => ({
    skills: { firebolt: 1 },
    loadout: ["firebolt"],
    ...extra,
  });

  it("Firebolt cannot go through a wall, and the refusal says so", () => {
    const state = turnOf(
      startFight(
        [
          { team: "players", at: [0, 0], spec: mage() },
          { team: "monsters", at: [3, 0], spec: tough },
        ],
        { blocked: [[1, 0]] },
      ),
      "p1",
    ).state;
    expect(skillTargets(sureContent, state, "firebolt")).toEqual([]);
    expect(refusal(state, { type: "skill", skill: "firebolt", target: at(3, 0) })).toBe(
      "Firebolt needs a clear line: a wall blocks the way to that hex.",
    );
  });

  it("Firebolt hits an enemy at range, costs mana and goes on cooldown", () => {
    let state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: mage() },
        { team: "monsters", at: [3, 0], spec: tough },
      ]),
      "p1",
    ).state;
    const manaBefore = state.units.p1!.mana;
    expect(skillTargets(sureContent, state, "firebolt")).toEqual([at(3, 0)]);

    const used = act(state, { type: "skill", skill: "firebolt", target: at(3, 0) });
    state = used.state;
    expect(eventsOf(used.events, "skillUsed")[0]).toMatchObject({ unit: "p1", skill: "firebolt" });
    expect(eventsOf(used.events, "damaged")[0]).toMatchObject({ unit: "m1", kind: "magic" });
    expect(state.units.p1!.mana).toBe(manaBefore - 5);
    expect(state.turn?.actionPoints).toBe(6 - 3); // Firebolt costs 3 of the 6 action points
  });

  it("cannot be used out of range, without mana, or when not equipped", () => {
    const state = turnOf(
      startFight([
        { team: "players", at: [-5, 0], spec: mage() },
        { team: "monsters", at: [5, 0] },
      ]),
      "p1",
    ).state;
    expect(skillTargets(sureContent, state, "firebolt")).toEqual([]);
    expect(refusal(state, { type: "skill", skill: "firebolt", target: at(5, 0) })).toMatch(
      /cannot target/,
    );
    expect(refusal(state, { type: "skill", skill: "heal", target: at(-5, 0) })).toMatch(
      /not equipped/,
    );

    const dry = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: mage({ stats: { ...spec().stats, int: 0, spi: 0 } }) },
        { team: "monsters", at: [2, 0] },
      ]),
      "p1",
    ).state;
    dry.units.p1!.mana = 0;
    expect(skillBlocker(sureContent, dry, "firebolt")).toMatch(/mana/);
  });

  it("a cooldown of 2 means every other turn", () => {
    // Swipe has cooldown 2.
    let state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: { skills: { swipe: 1 }, loadout: ["swipe"] } },
        { team: "monsters", at: [1, 0], spec: tough },
      ]),
      "p1",
    ).state;
    state = act(state, { type: "skill", skill: "swipe", target: at(1, 0) }).state;
    state = nextTurnOf(state, "p1").state;
    expect(skillBlocker(sureContent, state, "swipe")).toMatch(/ready in 1/);
    state = nextTurnOf(state, "p1").state;
    expect(skillBlocker(sureContent, state, "swipe")).toBeNull();
  });

  it("Heal restores an ally's HP, never above the maximum", () => {
    let state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: { skills: { heal: 1 }, loadout: ["heal"] } },
        { team: "players", at: [1, 0] },
        { team: "monsters", at: [4, 0] },
      ]),
      "p1",
    ).state;
    state.units.p2!.hp = state.units.p2!.maxHp - 3;
    const { state: after, events } = act(state, { type: "skill", skill: "heal", target: at(1, 0) });
    expect(eventsOf(events, "healed")[0]).toMatchObject({ unit: "p2", amount: 3 });
    expect(after.units.p2!.hp).toBe(after.units.p2!.maxHp);
  });

  it("previews the hexes an area skill covers", () => {
    const state = turnOf(
      startFight([
        {
          team: "players",
          at: [0, 0],
          spec: { skills: { "frost-nova": 1 }, loadout: ["frost-nova"] },
        },
        { team: "monsters", at: [4, 0] },
      ]),
      "p1",
    ).state;
    // Frost Nova: radius 1 around the caster = 7 hexes.
    expect(skillArea(sureContent, state, "frost-nova", at(0, 0))).toHaveLength(7);
  });
});
