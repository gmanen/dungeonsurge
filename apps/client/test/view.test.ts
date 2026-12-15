import { describe, expect, it } from "vitest";
import {
  applyCommand,
  chooseCommand,
  type CombatEvent,
  type CombatState,
} from "@dungeonsurge/core";
import { eventTiming, clampSpeed, STEP_MS } from "../src/timing.ts";
import { applyEvent, openingView } from "../src/view.ts";
import { companionFight, content, firstFight, unitOfPart } from "./helpers.ts";

/** The event types this client animates. A rules core that adds one is allowed to: see the test below. */
const KNOWN = new Set([
  "roundStarted",
  "turnStarted",
  "turnEnded",
  "moved",
  "attacked",
  "skillUsed",
  "damaged",
  "healed",
  "manaChanged",
  "statusApplied",
  "statusChargeUsed",
  "statusExpired",
  "resourceChanged",
  "terrainChanged",
  "pushed",
  "reacted",
  "downed",
  "combatEnded",
]);

/** What the screen shows of a state, for comparing the played-back view with the real thing. */
function visible(state: CombatState) {
  return {
    round: state.round,
    order: state.order,
    turn: state.turn?.unit ?? null,
    winner: state.winner,
    // The enemy the leader attacked last: what its companions follow (D21).
    focus: state.focus ?? null,
    terrain: Object.fromEntries(
      Object.entries(state.arena.terrain).map(([key, t]) => [key, t.terrain]),
    ),
    units: Object.fromEntries(
      Object.values(state.units).map((u) => [
        u.id,
        u.downed
          ? { downed: true }
          : {
              position: u.position,
              hp: u.hp,
              mana: u.mana,
              statuses: u.statuses.map((s) => `${s.status}:${s.charges ?? "-"}`).sort(),
              resources: u.resources,
            },
      ]),
    ),
  };
}

describe("the view that plays events back", () => {
  it("starts before round 1, with nobody's turn", () => {
    const { state } = firstFight();
    const view = openingView(state);
    expect(view.round).toBe(0);
    expect(view.turn).toBeNull();
    expect(view.order).toEqual([]);
    expect(view.units).toBe(state.units);
  });

  it("replaying the events of a whole fight shows exactly what the rules core ended up with", () => {
    const opening = firstFight(3);
    let state = opening.state;
    let view = openingView(state);
    for (const event of opening.events) view = applyEvent(view, event, state);
    expect(visible(view)).toEqual(visible(state));

    for (let i = 0; i < 3000 && state.winner === null; i++) {
      const result = applyCommand(content, state, chooseCommand(content, state));
      if (!result.ok) throw new Error(result.error);
      for (const event of result.events) view = applyEvent(view, event, result.state);
      state = result.state;
      if (result.events.every((event) => KNOWN.has(event.type))) {
        // No snapping to the real state here: the events alone must be enough.
        expect(visible(view)).toEqual(visible(state));
      } else {
        // An event from a newer rules core: playback ends by showing the real state.
        view = state;
      }
    }
    expect(state.round).toBeGreaterThan(0);
  });

  it("does not modify the view it is given", () => {
    const { state } = firstFight();
    const frozen = JSON.stringify(state);
    const unit = Object.keys(state.units)[0] as string;
    applyEvent(state, { type: "damaged", unit, amount: 1, hpAfter: 1, kind: "pure" }, state);
    applyEvent(state, { type: "terrainChanged", hex: { q: 0, r: 1 }, terrain: "x" }, state);
    expect(JSON.stringify(state)).toBe(frozen);
  });

  it("a move puts the unit at the end of its path, facing the way it walked", () => {
    const { state } = firstFight();
    const unit = Object.values(state.units)[0];
    if (!unit) throw new Error("no unit");
    const path = [unit.position, { q: unit.position.q + 1, r: unit.position.r }];
    const view = applyEvent(state, { type: "moved", unit: unit.id, path }, state);
    expect(view.units[unit.id]?.position).toEqual(path[1]);
    expect(view.units[unit.id]?.facing).toBe(0); // east
  });

  it("terrain appears with its id and disappears on null", () => {
    const { state } = firstFight();
    const hex = { q: 0, r: 1 };
    const burning = applyEvent(state, { type: "terrainChanged", hex, terrain: "lava" }, state);
    expect(burning.arena.terrain["0,1"]?.terrain).toBe("lava");
    const cleared = applyEvent(burning, { type: "terrainChanged", hex, terrain: null }, state);
    expect(cleared.arena.terrain["0,1"]).toBeUndefined();
  });

  it("a status shows with the turns the event gives, and a re-application replaces it", () => {
    const { state } = firstFight();
    const unit = Object.keys(state.units)[0] as string;
    const applied = { type: "statusApplied", unit, status: "bleed", potency: 2 } as const;
    let view = applyEvent(state, { ...applied, turns: 2 }, state);
    view = applyEvent(view, { ...applied, turns: 3 }, state);
    expect(view.units[unit]?.statuses).toEqual([{ status: "bleed", turnsLeft: 3, potency: 2 }]);
    view = applyEvent(view, { type: "statusExpired", unit, status: "bleed" }, state);
    expect(view.units[unit]?.statuses).toEqual([]);
  });

  it("a status with charges shows them, and counts down as they are used", () => {
    const { state } = firstFight();
    const unit = Object.keys(state.units)[0] as string;
    const status = "poisoned-blade";
    let view = applyEvent(
      state,
      { type: "statusApplied", unit, status, turns: 3, potency: 2, charges: 3 },
      state,
    );
    expect(view.units[unit]?.statuses).toEqual([{ status, turnsLeft: 3, potency: 2, charges: 3 }]);
    view = applyEvent(view, { type: "statusChargeUsed", unit, status, charges: 2 }, state);
    expect(view.units[unit]?.statuses[0]?.charges).toBe(2);
    // The charges of a status the unit does not bear change nothing.
    const other = applyEvent(
      view,
      { type: "statusChargeUsed", unit, status: "x", charges: 0 },
      state,
    );
    expect(other.units[unit]?.statuses).toEqual(view.units[unit]?.statuses);
  });

  it("a status that is over by the end of the command still shows what the data says it does", () => {
    const { state } = firstFight();
    const unit = Object.keys(state.units)[0] as string;
    const stun = content.statuses.find((s) => s.flags?.includes("stun"));
    if (!stun) throw new Error("the data has no status that stuns");
    const applied = { type: "statusApplied", unit, status: stun.id, turns: 1, potency: 0 } as const;
    // `state` is the fight after the command: the unit no longer bears the status there.
    expect(applyEvent(state, applied, state, content).units[unit]?.statuses[0]?.flags).toEqual(
      stun.flags,
    );
    expect(applyEvent(state, applied, state).units[unit]?.statuses[0]?.flags).toBeUndefined();
  });

  it("terrain that is slow to cross appears with its move cost", () => {
    const { state } = firstFight();
    const slow = content.terrains.find((t) => (t.moveCost ?? 1) > 1);
    if (!slow) throw new Error("the data has no terrain with a move cost");
    const event = { type: "terrainChanged", hex: { q: 0, r: 1 }, terrain: slow.id } as const;
    expect(applyEvent(state, event, state, content).arena.terrain["0,1"]?.moveCost).toBe(
      slow.moveCost,
    );
  });

  it("the leader's target shows when its attack plays: not before, and not for ever", () => {
    const open = companionFight();
    const leader = unitOfPart(open, "leader");
    const enemy = unitOfPart(open, "enemy");
    expect(open.focus).toBeUndefined();
    // The fight after the leader's command: the engine has noted whom it attacked.
    const final: CombatState = { ...open, focus: enemy.id };
    const attack: CombatEvent = {
      type: "attacked",
      unit: leader.id,
      target: enemy.id,
      hit: true,
      crit: false,
    };

    // Events before the attack leave the marker where it was.
    const walked = applyEvent(
      open,
      { type: "moved", unit: leader.id, path: [leader.position] },
      final,
    );
    expect(walked.focus).toBeUndefined();
    expect(applyEvent(walked, attack, final).focus).toBe(enemy.id);
    // A skill aimed at an enemy sets it the same way.
    const used: CombatEvent = {
      type: "skillUsed",
      unit: leader.id,
      skill: "any",
      target: enemy.position,
      area: [enemy.position],
    };
    expect(applyEvent(open, used, final).focus).toBe(enemy.id);
    // And a fight that no longer has one shows none.
    expect("focus" in applyEvent(final, attack, open)).toBe(false);
  });

  it("ignores an event type it does not know, and events about units it has never seen", () => {
    const { state } = firstFight();
    expect(applyEvent(state, { type: "somethingNew", unit: "p1" }, state)).toBe(state);
    const ghost: CombatEvent = { type: "downed", unit: "nobody" };
    expect(applyEvent(state, ghost, state)).toBe(state);
  });
});

describe("event timing", () => {
  it("a walk takes time for each hex", () => {
    const path = [
      { q: 0, r: 0 },
      { q: 1, r: 0 },
      { q: 2, r: 0 },
    ];
    expect(eventTiming({ type: "moved", unit: "p1", path }).anim).toBe(2 * STEP_MS);
    expect(eventTiming({ type: "moved", unit: "p1", path }).advance).toBeGreaterThanOrEqual(
      2 * STEP_MS,
    );
  });

  it("gives an unknown event a beat, so its text can be read", () => {
    const timing = eventTiming({ type: "somethingNew" });
    expect(timing.anim).toBeGreaterThan(0);
    expect(timing.advance).toBeGreaterThan(0);
  });

  it("does not pause on mana ticks", () => {
    expect(eventTiming({ type: "manaChanged", unit: "p1", mana: 3 }).advance).toBe(0);
  });

  it("keeps the speed within sane bounds", () => {
    expect(clampSpeed(4)).toBe(4);
    expect(clampSpeed(1000)).toBe(16);
    expect(clampSpeed(0.01)).toBe(0.25);
    expect(clampSpeed(Number.NaN)).toBe(1);
    expect(clampSpeed(-2)).toBe(1);
  });
});
