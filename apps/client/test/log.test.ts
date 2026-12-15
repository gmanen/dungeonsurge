import { describe, expect, it } from "vitest";
import { applyCommand, hex, type CombatEvent, type CombatState } from "@dungeonsurge/core";
import { describeEvent, isHex, type Names } from "../src/log.ts";
import { createNames } from "../src/names.ts";
import { applyEvent } from "../src/view.ts";
import { content, firstFight, plainNames, skirmish, unitOn } from "./helpers.ts";

const line = (event: CombatEvent, names: Names = plainNames): string =>
  describeEvent(event, names).text;

describe("combat log sentences", () => {
  it("has a sentence for every event in the contract", () => {
    const events: CombatEvent[] = [
      { type: "roundStarted", round: 2, order: ["p1", "m1"] },
      { type: "turnStarted", unit: "p1" },
      { type: "turnEnded", unit: "p1" },
      {
        type: "moved",
        unit: "p1",
        path: [
          { q: 0, r: 0 },
          { q: 1, r: 0 },
        ],
      },
      { type: "attacked", unit: "p1", target: "m1", hit: true, crit: false },
      { type: "skillUsed", unit: "p1", skill: "swipe", target: { q: 1, r: 0 }, area: [] },
      { type: "damaged", unit: "m1", amount: 5, hpAfter: 3, kind: "physical", source: "p1" },
      { type: "healed", unit: "p1", amount: 4, hpAfter: 20, source: "p2" },
      { type: "manaChanged", unit: "p1", mana: 7 },
      { type: "statusApplied", unit: "m1", status: "bleed", turns: 2, potency: 2 },
      { type: "statusChargeUsed", unit: "m1", status: "poisoned-blade", charges: 1 },
      { type: "statusExpired", unit: "m1", status: "bleed" },
      { type: "resourceChanged", unit: "p1", resource: "momentum", value: 3 },
      { type: "terrainChanged", hex: { q: 1, r: 0 }, terrain: "burning-ground" },
      { type: "pushed", unit: "m1", from: { q: 1, r: 0 }, to: { q: 2, r: 0 } },
      { type: "reacted", unit: "p1", skill: "shield-block" },
      { type: "downed", unit: "m1" },
      { type: "combatEnded", winner: "players" },
    ];
    for (const event of events) {
      const text = line(event);
      expect(text, event.type).toMatch(/\S/);
      expect(text, event.type).not.toContain("undefined");
    }
  });

  it("says who moved how far", () => {
    const path = [
      { q: 0, r: 0 },
      { q: 1, r: 0 },
      { q: 2, r: 0 },
      { q: 3, r: 0 },
    ];
    expect(line({ type: "moved", unit: "p1", path })).toBe("[p1] moves 3 hexes.");
    expect(line({ type: "moved", unit: "p1", path: path.slice(0, 2) })).toBe("[p1] moves 1 hex.");
  });

  it("tells a miss from a hit from a crit", () => {
    const attack = { type: "attacked", unit: "p1", target: "m1" } as const;
    expect(line({ ...attack, hit: false, crit: false })).toBe("[p1] attacks [m1]: miss");
    expect(line({ ...attack, hit: true, crit: false })).toBe("[p1] attacks [m1]: hit");
    expect(line({ ...attack, hit: true, crit: true })).toBe("[p1] attacks [m1]: critical hit!");
  });

  it("gives the damage, its kind, who dealt it and the HP left", () => {
    expect(
      line({ type: "damaged", unit: "m1", amount: 5, hpAfter: 3, kind: "magic", source: "p3" }),
    ).toBe("[m1] takes 5 magic damage from [p3] (3 HP left).");
    expect(line({ type: "damaged", unit: "m1", amount: 2, hpAfter: 1, kind: "pure" })).toBe(
      "[m1] takes 2 pure damage (1 HP left).",
    );
  });

  it("tells healing someone from recovering on your own", () => {
    expect(line({ type: "healed", unit: "p1", amount: 4, hpAfter: 20, source: "p2" })).toBe(
      "[p2] heals [p1] for 4 (20 HP).",
    );
    expect(line({ type: "healed", unit: "p1", amount: 4, hpAfter: 20, source: "p1" })).toBe(
      "[p1] recovers 4 HP (20 HP).",
    );
  });

  it("names the unit a skill is used on, or the hex when nobody stands there", () => {
    const used: CombatEvent = {
      type: "skillUsed",
      unit: "p1",
      skill: "firebolt",
      target: { q: 2, r: -1 },
      area: [],
    };
    expect(line(used)).toBe("[p1] uses <firebolt> at (2, -1).");
    expect(line(used, { ...plainNames, unitAt: () => "[m2]" })).toBe(
      "[p1] uses <firebolt> on [m2].",
    );
    // A skill used on oneself needs no target.
    expect(line(used, { ...plainNames, unitAt: () => "[p1]" })).toBe("[p1] uses <firebolt>.");
  });

  it("says how much mana was spent or regained when it knows the amount before", () => {
    const event: CombatEvent = { type: "manaChanged", unit: "p3", mana: 10 };
    expect(line(event)).toBe("[p3] has 10 mana.");
    expect(line(event, { ...plainNames, mana: () => 15 })).toBe("[p3] spends 5 mana (10 left).");
    expect(line(event, { ...plainNames, mana: () => 8 })).toBe("[p3] regains 2 mana (10).");
  });

  it("says when terrain appears and when the ground returns to normal", () => {
    const hex = { q: 1, r: 0 };
    expect(line({ type: "terrainChanged", hex, terrain: "burning-ground" })).toBe(
      "<burning-ground> at (1, 0).",
    );
    expect(line({ type: "terrainChanged", hex, terrain: null })).toBe(
      "The ground at (1, 0) returns to normal.",
    );
  });

  it("counts the charges of a status: when it is applied, as they go, and when none is left", () => {
    const status = "poisoned-blade";
    expect(
      line({ type: "statusApplied", unit: "p4", status, turns: 3, potency: 2, charges: 3 }),
    ).toBe("[p4] is <poisoned-blade> for 3 turns (3 charges).");
    expect(line({ type: "statusApplied", unit: "p4", status, turns: 1, potency: 2 })).toBe(
      "[p4] is <poisoned-blade> for 1 turn.",
    );
    expect(line({ type: "statusChargeUsed", unit: "p4", status, charges: 2 })).toBe(
      "[p4]'s <poisoned-blade> has 2 charges left.",
    );
    expect(line({ type: "statusChargeUsed", unit: "p4", status, charges: 1 })).toBe(
      "[p4]'s <poisoned-blade> has 1 charge left.",
    );
    expect(line({ type: "statusChargeUsed", unit: "p4", status, charges: 0 })).toBe(
      "[p4]'s <poisoned-blade> is used up.",
    );
  });

  it("says why a stunned unit's turn is over before it did anything", () => {
    const stunned: Names = { ...plainNames, hasFlag: (id, flag) => id === "p1" && flag === "stun" };
    expect(describeEvent({ type: "turnStarted", unit: "p1" }, stunned)).toEqual({
      tone: "status",
      text: "[p1] is stunned and loses the turn.",
    });
    // Stunned in the middle of its own turn: the turn ends by itself.
    expect(line({ type: "turnEnded", unit: "p1" }, stunned)).toBe(
      "[p1] is stunned: the turn ends.",
    );
    expect(line({ type: "turnStarted", unit: "p2" }, stunned)).toBe("[p2]'s turn.");
    expect(line({ type: "turnEnded", unit: "p2" }, stunned)).toBe("[p2] ends the turn.");
  });

  it("announces each way a fight can end", () => {
    expect(line({ type: "combatEnded", winner: "players" })).toBe("The party wins.");
    expect(line({ type: "combatEnded", winner: "monsters" })).toBe("The monsters win.");
    expect(line({ type: "combatEnded", winner: "draw" })).toBe("Nobody is left standing.");
  });

  it("still writes a readable line for an event type added later", () => {
    const future = { type: "shieldRaised", unit: "p1", amount: 3, against: "m2" };
    expect(describeEvent(future, plainNames)).toEqual({
      tone: "status",
      text: "[p1]: shield raised (amount 3, against [m2]).",
    });
    const noUnit = { type: "doorOpened", hex: { q: 1, r: 2 } };
    expect(describeEvent(noUnit, plainNames).text).toBe("Door opened (hex (1, 2)).");
    expect(describeEvent({ type: "somethingOdd" }, plainNames).text).toBe("Something odd.");
  });

  it("recognises a hex among other values", () => {
    expect(isHex({ q: 1, r: 2 })).toBe(true);
    expect(isHex({ q: 1, r: 2, s: 3 })).toBe(false);
    expect(isHex("1,2")).toBe(false);
    expect(isHex(null)).toBe(false);
  });
});

describe("names from the data and the fight", () => {
  it("uses the data's display names, and letters for units that share one", () => {
    const { state } = firstFight();
    const names = createNames(content, state);
    const status = content.statuses[0];
    if (status) expect(names.status(status.id)).toBe(status.name);
    const terrain = content.terrains[0];
    if (terrain) expect(names.terrain(terrain.id)).toBe(terrain.name);
    expect(names.skill("not-a-skill-yet")).toBe("Not a skill yet");

    const units = Object.values(state.units);
    const displayed = units.map((u) => names.unit(u.id));
    expect(new Set(displayed).size).toBe(units.length);
    const first = units[0];
    if (first) expect(names.unitAt(first.position)).toBe(names.unit(first.id));
    expect(names.isUnit("p1")).toBe(true);
    expect(names.isUnit("nobody")).toBe(false);
  });

  it("a stunned unit's turn is skipped by the engine, and the log says so", () => {
    const open = skirmish([
      { preset: "warrior-greatsword", team: "players", at: hex(0, 0) },
      { preset: "mage-fire", team: "monsters", at: hex(3, 0) },
    ]);
    const foe = unitOn(open, hex(3, 0));
    const stun = { status: "stunned", turnsLeft: 1, potency: 0, flags: ["stun" as const] };
    const state: CombatState = {
      ...open,
      units: { ...open.units, [foe.id]: { ...foe, statuses: [stun] } },
    };
    const result = applyCommand(content, state, { type: "endTurn" });
    if (!result.ok) throw new Error(result.error);
    // One command: the turn passes to the stunned unit, which loses it at once.
    expect(result.events.filter((e) => e.type === "turnEnded")).toHaveLength(2);

    // Played back the way the screen does: each line is written from the fight as shown so far.
    let view = state;
    const lines = result.events.map((event) => {
      const text = describeEvent(event, createNames(content, view)).text;
      view = applyEvent(view, event, result.state, content);
      return text;
    });
    expect(lines.slice(0, 2)).toEqual([
      `${unitOn(open, hex(0, 0)).name} ends the turn.`,
      `${foe.name} is stunned and loses the turn.`,
    ]);
    // The fight has moved on past the stunned unit by itself.
    expect(result.state.turn).not.toBeNull();
    expect(result.state.units[foe.id]?.statuses).toEqual([]);
  });

  it("knows who is stunned from the statuses the fight shows", () => {
    const { state } = firstFight();
    const [first, second] = Object.values(state.units);
    if (!first || !second) throw new Error("the fight needs two units");
    const stun = { status: "stunned", turnsLeft: 1, potency: 0, flags: ["stun" as const] };
    const names = createNames(content, {
      ...state,
      units: { ...state.units, [first.id]: { ...first, statuses: [stun] } },
    });
    expect(names.hasFlag?.(first.id, "stun")).toBe(true);
    expect(names.hasFlag?.(first.id, "hidden")).toBe(false);
    expect(names.hasFlag?.(second.id, "stun")).toBe(false);
    expect(names.hasFlag?.("nobody", "stun")).toBe(false);
  });
});
