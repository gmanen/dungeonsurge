/** The action combat screen's pure parts: keys, aiming, meters, the clock, the fight loop. */
import { indexContent } from "@dungeonsurge/content";
import {
  hexToWorld,
  type ActionInput,
  type ActionState,
  type ActionStep,
  type Unit,
} from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { attackAt, skillAt } from "../src/action/aim.ts";
import { blend, tick } from "../src/action/clock.ts";
import { startActionFight, type StepOptions, type Stepper } from "../src/action/fight.ts";
import {
  controlsList,
  isPauseKey,
  skillSlotOf,
  towards,
  walkDirection,
  walkKeysLabel,
} from "../src/action/input.ts";
import { describeActionEvent } from "../src/action/log.ts";
import {
  apSegments,
  castProgress,
  clockText,
  cooldownSeconds,
  cooldownShare,
  durationText,
  secondsText,
} from "../src/action/meters.ts";
import { createNames } from "../src/names.ts";
import { unitPart } from "../src/rules.ts";
import { content, firstChoice } from "./helpers.ts";

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe("action controls", () => {
  it("Z Q S D on AZERTY are the keys KeyW KeyA KeyS KeyD: walking goes by position", () => {
    // On AZERTY the key printed Z is KeyW: up the screen is -y.
    expect(walkDirection(["KeyW"])).toEqual({ x: 0, y: -1 });
    expect(walkDirection(["KeyA"])).toEqual({ x: -1, y: 0 });
    expect(walkDirection(["KeyS"])).toEqual({ x: 0, y: 1 });
    expect(walkDirection(["KeyD"])).toEqual({ x: 1, y: 0 });
  });

  it("two walking keys make a diagonal, as fast as a straight walk", () => {
    const d = walkDirection(["KeyW", "KeyD"]);
    close(d?.x ?? 0, Math.SQRT1_2);
    close(d?.y ?? 0, -Math.SQRT1_2);
  });

  it("opposite keys cancel out, and other keys do not walk", () => {
    expect(walkDirection(["KeyA", "KeyD"])).toBeNull();
    expect(walkDirection(["KeyQ", "KeyZ"])).toBeNull();
    expect(walkDirection([])).toBeNull();
  });

  it("the top-row keys 1 to 5 pick the loadout's skills on any layout, without Shift", () => {
    expect(skillSlotOf("Digit1")).toBe(0);
    expect(skillSlotOf("Digit5")).toBe(4);
    expect(skillSlotOf("Numpad3")).toBe(2);
    expect(skillSlotOf("Digit6")).toBeNull();
    expect(skillSlotOf("KeyQ")).toBeNull();
  });

  it("P and Escape pause", () => {
    expect(isPauseKey("KeyP")).toBe(true);
    expect(isPauseKey("Escape")).toBe(true);
    expect(isPauseKey("Space")).toBe(false);
  });

  it("the walking keys are named as printed on the keyboard, and never WASD alone by default", () => {
    const azerty = new Map([
      ["KeyW", "z"],
      ["KeyA", "q"],
      ["KeyS", "s"],
      ["KeyD", "d"],
    ]);
    expect(walkKeysLabel(azerty)).toBe("ZQSD");
    expect(walkKeysLabel(null)).toBe("ZQSD / WASD");
    expect(walkKeysLabel(new Map())).toBe("ZQSD / WASD");
    expect(controlsList(walkKeysLabel(null))[0]).toEqual(["ZQSD / WASD", "Walk"]);
  });

  it("a dodge with no walking key goes towards the pointer", () => {
    expect(towards({ x: 0, y: 0 }, { x: 0, y: 2 })).toEqual({ x: 0, y: 1 });
    expect(towards({ x: 1, y: 1 }, { x: 1, y: 1 })).toBeNull();
  });
});

describe("action meters", () => {
  it("cooldowns are kept in turns and shown in seconds: a turn is rules.action.secondsPerTurn", () => {
    const perTurn = content.rules.action.secondsPerTurn;
    expect(cooldownSeconds(content, 2)).toBe(2 * perTurn);
    expect(cooldownSeconds(content, 0)).toBe(0);
    expect(cooldownSeconds(content, undefined)).toBe(0);
  });

  it("seconds left read with one decimal under ten seconds", () => {
    expect(secondsText(2.41)).toBe("2.5 s");
    expect(secondsText(2.4)).toBe("2.4 s");
    expect(secondsText(12.2)).toBe("13 s");
    expect(secondsText(0)).toBe("");
    expect(cooldownShare(3, 6)).toBe(0.5);
    expect(cooldownShare(0, 6)).toBe(0);
  });

  it("the action point bar has one segment per point, the one refilling partly filled", () => {
    expect(apSegments(3.4, 6).map((s) => Math.round(s * 10) / 10)).toEqual([1, 1, 1, 0.4, 0, 0]);
    expect(apSegments(6, 6)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(apSegments(0, 3)).toEqual([0, 0, 0]);
  });

  it("a cast bar fills from its start to the moment it lands", () => {
    const cast = { startedAt: 1, resolvesAt: 2 };
    expect(castProgress(cast, 0.5)).toBe(0);
    expect(castProgress(cast, 1.5)).toBe(0.5);
    expect(castProgress(cast, 3)).toBe(1);
  });

  it("the clock and the end screen say how long the fight lasted", () => {
    expect(clockText(65.4)).toBe("1:05");
    expect(durationText(42.2)).toBe("42 s");
    expect(durationText(65)).toBe("1 min 5 s");
    expect(durationText(120)).toBe("2 min");
  });
});

describe("the fixed-step clock", () => {
  it("turns uneven frames into steps of tickSeconds, keeping the remainder", () => {
    const clock = { carry: 0 };
    expect(tick(clock, 0.016, 0.05)).toBe(0);
    expect(tick(clock, 0.016, 0.05)).toBe(0);
    expect(tick(clock, 0.02, 0.05)).toBe(1);
    close(clock.carry, 0.002);
    close(blend(clock, 0.05), 0.04);
  });

  it("does not lose a step to rounding", () => {
    const clock = { carry: 0 };
    let steps = 0;
    for (let i = 0; i < 20; i++) steps += tick(clock, 0.05, 0.05);
    expect(steps).toBe(20);
  });

  it("after a stall it catches up a few steps, not all of them", () => {
    const clock = { carry: 0 };
    expect(tick(clock, 2, 0.05, 5)).toBe(5);
    expect(clock.carry).toBe(0);
  });
});

/** A fight from the data, with every body standing on its hex. */
function fight(stepper?: Stepper) {
  return startActionFight(content, firstChoice(), stepper ? { stepper } : {});
}

function leaderOf(state: ActionState): Unit {
  const unit = Object.values(state.combat.units).find((u) => unitPart(u) === "leader");
  if (!unit) throw new Error("no leader");
  return unit;
}

describe("aiming in real time", () => {
  it("a click attacks the enemy nearest the pointer", () => {
    const { state } = fight();
    const leader = leaderOf(state);
    const enemies = Object.values(state.combat.units).filter((u) => u.team !== leader.team);
    for (const enemy of enemies) {
      const aim = hexToWorld(enemy.position);
      expect(attackAt(state, leader.id, { x: aim.x + 0.1, y: aim.y })).toEqual({
        act: { type: "attack", target: enemy.id },
      });
    }
  });

  it("a skill on oneself lands on the player's own hex, a ground skill under the pointer", () => {
    const { state } = fight();
    const leader = leaderOf(state);
    const skills = indexContent(content).skills;
    for (const id of leader.loadout) {
      const target = skills.get(id)?.targeting?.target;
      const aimed = skillAt(content, state, leader.id, id, { x: 0, y: 0 });
      if (target === "self")
        expect(aimed).toEqual({ act: { type: "skill", skill: id, target: leader.position } });
      if (target === "ground")
        expect(aimed).toEqual({ act: { type: "skill", skill: id, target: { q: 0, r: 0 } } });
      if (target === "enemy") {
        // Out of reach or not, it goes to an enemy: the engine says why not.
        const act = "act" in aimed ? aimed.act : null;
        const hex = act?.type === "skill" ? act.target : null;
        const on = Object.values(state.combat.units).find(
          (u) => hex && u.position.q === hex.q && u.position.r === hex.r,
        );
        expect(on?.team).not.toBe(leader.team);
      }
    }
  });

  it("with nobody left to aim at, it says so in a sentence", () => {
    const { state } = fight();
    const leader = leaderOf(state);
    const empty: ActionState = {
      ...state,
      combat: {
        ...state.combat,
        units: Object.fromEntries(
          Object.entries(state.combat.units).filter(([, u]) => u.team === leader.team),
        ),
      },
    };
    expect(attackAt(empty, leader.id, { x: 0, y: 0 })).toEqual({
      error: "There is no enemy left to attack.",
    });
  });
});

describe("the action fight loop", () => {
  /** A stepper that records what it was given and moves time on. */
  function recording() {
    const calls: Array<{ input: ActionInput; options: StepOptions | undefined }> = [];
    const stepper: Stepper = (c, state, input, options) => {
      calls.push({ input, options });
      const next = { ...state, time: state.time + c.rules.action.tickSeconds };
      return { state: next, events: [] } as ActionStep;
    };
    return { calls, stepper };
  }

  it("Autoplay asks the engine to play the player's character: { autoLeader: true }", () => {
    const { calls, stepper } = recording();
    const f = fight(stepper);
    f.step({});
    f.setAuto(true);
    f.step({});
    expect(calls[0]?.options).toBeUndefined();
    expect(calls[1]?.options).toEqual({ autoLeader: true });
  });

  it("sends one act a step, with the input of that step", () => {
    const { calls, stepper } = recording();
    const f = fight(stepper);
    f.queue({ type: "dodge" });
    f.queue({ type: "attack", target: "m1" });
    f.step({ move: { x: 1, y: 0 } });
    f.step({});
    f.step({});
    expect(calls.map((c) => c.input.act?.type ?? null)).toEqual(["dodge", "attack", null]);
    expect(calls[0]?.input.move).toEqual({ x: 1, y: 0 });
    expect(f.acts.map((a) => a.type)).toEqual(["dodge", "attack"]);
  });

  it("paused, the fight does not step, and acts are not kept for later", () => {
    const { calls, stepper } = recording();
    const f = fight(stepper);
    f.setPaused(true);
    f.queue({ type: "dodge" });
    expect(f.advance(1, () => ({}))).toEqual([]);
    f.step({});
    expect(calls).toHaveLength(0);
    f.setPaused(false);
    f.advance(0.1, () => ({}));
    expect(calls.length).toBe(2);
    expect(calls.every((c) => c.input.act === undefined)).toBe(true);
  });

  it("a refused act comes back as the sentence to show near the skill bar", () => {
    const f0 = fight();
    const leader = f0.leaderId as string;
    const stepper: Stepper = (_c, state) => ({
      state,
      events: [{ type: "refused", unit: leader, error: "Firebolt is ready in 2.4 s." }],
    });
    const f = fight(stepper);
    f.step({});
    expect(f.refusal?.text).toBe("Firebolt is ready in 2.4 s.");
  });
});

describe("the action log", () => {
  const { state } = startActionFight(content, firstChoice());
  const names = createNames(content, state.combat);
  const leader = leaderOf(state);
  const enemy = Object.values(state.combat.units).find((u) => u.team !== leader.team) as Unit;
  const cast = {
    kind: "attack" as const,
    targetUnit: enemy.id,
    target: enemy.position,
    area: [enemy.position],
    startedAt: 0,
    resolvesAt: 0.25,
  };

  it("says who winds up what at whom", () => {
    expect(describeActionEvent({ type: "castStarted", unit: leader.id, cast }, names)?.text).toBe(
      `${names.unit(leader.id)} winds up attack at ${names.unit(enemy.id)}.`,
    );
  });

  it("says a blow missed, and why, in the engine's own sentence", () => {
    const reason = "Brakk's swing misses: Giant Rat dodged.";
    const line = describeActionEvent({ type: "whiffed", unit: leader.id, cast, reason }, names);
    expect(line?.text).toBe(reason);
  });

  it("leaves steps out of the log: bodies show the walking", () => {
    const moved = { type: "moved", unit: leader.id, path: [leader.position] } as const;
    expect(describeActionEvent(moved, names)).toBeNull();
  });

  it("leaves turn bookkeeping and refusals out of the log", () => {
    expect(
      describeActionEvent({ type: "turnStarted", unit: leader.id, actionPoints: 6 }, names),
    ).toBeNull();
    expect(
      describeActionEvent({ type: "refused", unit: leader.id, error: "No." }, names),
    ).toBeNull();
  });

  it("reads the turn engine's events as in turn-based combat", () => {
    expect(describeActionEvent({ type: "downed", unit: enemy.id }, names)?.text).toBe(
      `${names.unit(enemy.id)} is down.`,
    );
  });
});
