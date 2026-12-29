import { describe, expect, it } from "vitest";
import { countHabits, playRun, type CombatEvent } from "../../src/index.ts";
import { content } from "../helpers.ts";
import { starterParty } from "../run/helpers.ts";

describe("how the player fights", () => {
  it("is counted over a run, for the player's character alone", () => {
    const { state } = playRun(content, {
      territory: "market-cellars",
      party: starterParty(),
      seed: 3,
      until: (s) => (s.habits.close ?? 0) >= 5,
    });
    expect(state.habits.close).toBeGreaterThanOrEqual(5);
    const fight = state.fight!.combat;
    // What a companion does is no habit of the player's.
    const companion = Object.values(fight.units).find((u) => u.role === "companion")!;
    const theirs = { type: "evaded", unit: companion.id, source: "m1" } as const;
    expect(countHabits(content, {}, fight, [theirs])).toEqual({});
    const me = Object.values(fight.units).find((u) => u.role === "leader")!;
    expect(countHabits(content, { dodge: 1 }, fight, [{ ...theirs, unit: me.id }])).toEqual({
      dodge: 2,
    });
    // A blow at nothing is none.
    const miss: CombatEvent = { type: "moveStruck", unit: me.id, move: me.chain[0]!, hit: [] };
    expect(countHabits(content, {}, fight, [miss])).toEqual({});
    const aid = { ...miss, move: "first-aid", hit: [me.id] };
    expect(countHabits(content, {}, fight, [aid])).toEqual({ help: 1 });
  });
});
