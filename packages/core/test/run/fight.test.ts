import { describe, expect, it } from "vitest";
import {
  createCombat,
  ELITE_TAG,
  roomFightSetup,
  runFightReport,
  type CombatState,
} from "../../src/index.ts";
import { apply, content, inFight } from "./helpers.ts";

describe("a room's fight", () => {
  it("is the room's encounter, with the fight's seed", () => {
    const { state, room } = inFight("goblin-den");
    const setup = roomFightSetup(content, state);
    expect(setup.seed).toBe(state.fight!.seed);
    const encounter = content.encounters.find((e) => e.id === state.rooms[room]!.encounter)!;
    expect(setup.units.filter((u) => u.team === "monsters")).toHaveLength(
      encounter.monsters.length,
    );
  });

  it("reads back in party order, with the monsters defeated and which were elites", () => {
    const { state } = inFight("crypt-gate");
    const s = JSON.parse(JSON.stringify(state)) as typeof state;
    s.party[1]!.downed = true;
    s.party[1]!.hp = 0;
    const combat: CombatState = JSON.parse(
      JSON.stringify(createCombat(content, roomFightSetup(content, s)).state),
    );
    // p2 is the third member (the second stays out); down it and every monster.
    combat.units.p2!.hp = 0;
    combat.units.p2!.downed = true;
    combat.units.p1!.hp = 17;
    const monsters = Object.values(combat.units).filter((u) => u.team === "monsters");
    for (const m of monsters) m.downed = true;
    combat.winner = "players";
    const r = runFightReport(content, s, combat, 42);
    expect(r.winner).toBe("players");
    expect(r.seconds).toBe(42);
    expect(r.party).toEqual([
      { hp: 17, downed: false },
      { hp: 0, downed: true },
      { hp: 0, downed: true },
      { hp: s.party[3]!.hp, downed: false },
    ]);
    expect(r.defeated).toHaveLength(monsters.length);
    expect(r.defeated.some((d) => d.elite)).toBe(true);
    expect(r.defeated.filter((d) => d.elite)).toHaveLength(
      monsters.filter((m) => m.tags.includes(ELITE_TAG)).length,
    );
    expect(r.defeated[0]).toEqual({
      monster: monsters[0]!.sourceId,
      level: monsters[0]!.level,
      elite: monsters[0]!.tags.includes(ELITE_TAG),
    });
  });

  it("a fight still going reads as not won, which fleeing ignores", () => {
    const { state } = inFight();
    const combat = createCombat(content, roomFightSetup(content, state)).state;
    const r = runFightReport(content, state, combat, 5);
    expect(r.winner).toBe("monsters");
    const fled = apply(state, { type: "flee", report: r }).state;
    expect(fled.at).toBe(state.entrance);
  });
});
