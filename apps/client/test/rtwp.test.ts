/**
 * Real time with pause (Baldur's Gate, Pillars of Eternity) in action combat:
 * the pause keys, the action queue, auto-pause, the game speed, and what the
 * screen says about who does what (banners, countdowns, callouts).
 */
import { indexContent } from "@dungeonsurge/content";
import {
  hexKey,
  setupCallout,
  type ActionEvent,
  type ActionInput,
  type ActionState,
  type ActionStep,
  type Cast,
  type Unit,
} from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import {
  autoPauseReason,
  isAreaSkill,
  isHarmfulArea,
  type StepSeen,
} from "../src/action/autopause.ts";
import {
  BUBBLE_LIMIT,
  createChatter,
  noteCallout,
  noteEvents,
  shown,
} from "../src/action/chatter.ts";
import {
  PAYOFF_LINE_SECONDS,
  SETUP_LINE_SECONDS,
  startActionFight,
  type Stepper,
} from "../src/action/fight.ts";
import {
  CLEAR_QUEUE_CODE,
  DODGE_CODE,
  HELP_CODE,
  isPauseKey,
  isWalkKey,
  skillSlotOf,
} from "../src/action/input.ts";
import { countdownText } from "../src/action/meters.ts";
import { addOrder, QUEUE_LIMIT, readiness, steer, type Order } from "../src/action/orders.ts";
import {
  ACTION_SETTINGS_KEY,
  defaultActionSettings,
  loadActionSettings,
  saveActionSettings,
  type AutoPause,
} from "../src/action/settings.ts";
import { calloutLine, turnCallout } from "../src/callouts.ts";
import { createNames } from "../src/names.ts";
import { unitPart } from "../src/rules.ts";
import { content, firstChoice } from "./helpers.ts";

const TICK = content.rules.action.tickSeconds;

function opening(): ActionState {
  return startActionFight(content, firstChoice()).state;
}

function leaderOf(state: ActionState): Unit {
  const unit = Object.values(state.combat.units).find((u) => unitPart(u) === "leader");
  if (!unit) throw new Error("no leader");
  return unit;
}

function enemiesOf(state: ActionState): Unit[] {
  const leader = leaderOf(state);
  return Object.values(state.combat.units).filter((u) => u.team !== leader.team);
}

/** A deep copy we may change. */
function clone(state: ActionState): ActionState {
  return structuredClone(state);
}

function castOf(unit: Unit, extra: Partial<Cast> = {}): Cast {
  return {
    kind: "attack",
    target: unit.position,
    area: [unit.position],
    startedAt: 0,
    resolvesAt: 1,
    ...extra,
  };
}

/**
 * A stand-in for the engine: time moves on, and the player's act starts at
 * once (or is refused by `refuse`), as the engine says with its events.
 */
function engineLike(refuse: (act: NonNullable<ActionInput["act"]>) => string | null = () => null) {
  const sent: Array<NonNullable<ActionInput["act"]>> = [];
  const stepper: Stepper = (_c, state, input) => {
    const next = { ...state, time: state.time + TICK };
    const leader = leaderOf(state).id;
    const events: ActionEvent[] = [];
    if (input.act) {
      sent.push(input.act);
      const error = refuse(input.act);
      if (error) events.push({ type: "refused", unit: leader, error });
      else if (input.act.type === "dodge") {
        const pos = state.bodies[leader]?.pos ?? { x: 0, y: 0 };
        events.push({ type: "dodged", unit: leader, from: pos, to: pos });
      } else {
        const unit = leaderOf(state);
        events.push({ type: "castStarted", unit: leader, cast: castOf(unit) });
      }
    }
    return { state: next, events } as ActionStep;
  };
  return { sent, stepper };
}

describe("real time with pause: the keys, by their place on the keyboard", () => {
  it("Space pauses and resumes; the dodge is F, the same key on AZERTY and QWERTY", () => {
    expect(isPauseKey("Space")).toBe(true);
    expect(DODGE_CODE).toBe("KeyF");
    expect(isPauseKey(DODGE_CODE)).toBe(false);
    expect(isWalkKey(DODGE_CODE)).toBe(false);
    expect(skillSlotOf(DODGE_CODE)).toBeNull();
  });

  it("Backspace clears the queue and H shows the controls; neither walks nor casts", () => {
    for (const code of [CLEAR_QUEUE_CODE, HELP_CODE]) {
      expect(isWalkKey(code)).toBe(false);
      expect(isPauseKey(code)).toBe(false);
      expect(skillSlotOf(code)).toBeNull();
    }
  });
});

describe("the action queue", () => {
  const order = (id: number): Order => ({ id, act: { type: "dodge" } });

  it("Shift (or a pause) adds an order at the end, up to three", () => {
    let orders: Order[] = [];
    for (let i = 1; i <= QUEUE_LIMIT; i++) orders = addOrder(orders, order(i), "append").orders;
    expect(orders.map((o) => o.id)).toEqual([1, 2, 3]);
    const full = addOrder(orders, order(4), "append");
    expect(full.orders.map((o) => o.id)).toEqual([1, 2, 3]);
    expect(full.error).toBe("The queue already holds 3 orders: clear it with Backspace, or wait.");
  });

  it("a plain order while the fight runs replaces the queue", () => {
    const orders = [order(1), order(2)];
    expect(addOrder(orders, order(3), "replace").orders.map((o) => o.id)).toEqual([3]);
  });

  it("orders given while paused run in order once the fight resumes, one after the other", () => {
    const { sent, stepper } = engineLike();
    const f = startActionFight(content, firstChoice(), { stepper });
    f.setPaused(true);
    expect(f.order({ type: "dodge", direction: { x: 1, y: 0 } }, "append")).toBeNull();
    expect(f.order({ type: "dodge", direction: { x: -1, y: 0 } }, "append")).toBeNull();
    f.step({});
    expect(sent).toHaveLength(0);
    f.setPaused(false);
    f.step({});
    expect(sent).toHaveLength(1);
    expect(f.orders).toHaveLength(1);
    f.step({});
    expect(sent.map((a) => (a.type === "dodge" ? a.direction?.x : null))).toEqual([1, -1]);
    expect(f.orders).toHaveLength(0);
  });

  it("an order the engine refuses is dropped from the queue, in a sentence", () => {
    const { sent, stepper } = engineLike((act) =>
      act.type === "dodge" && act.direction?.x === 1 ? "Brakk is rooted and cannot dodge." : null,
    );
    const f = startActionFight(content, firstChoice(), { stepper });
    f.setPaused(true);
    f.order({ type: "dodge", direction: { x: 1, y: 0 } }, "append");
    f.order({ type: "dodge", direction: { x: -1, y: 0 } }, "append");
    f.setPaused(false);
    f.step({});
    expect(f.refusal?.text).toBe(
      "Dodge was dropped from the queue: Brakk is rooted and cannot dodge.",
    );
    expect(f.orders).toHaveLength(1);
    f.step({});
    expect(sent).toHaveLength(2);
    expect(f.orders).toHaveLength(0);
  });

  it("an order refused at once just says the engine's sentence", () => {
    const { stepper } = engineLike(() => "Firebolt is ready in 2.4 s.");
    const f = startActionFight(content, firstChoice(), { stepper });
    f.order({ type: "dodge" }, "replace");
    f.step({});
    expect(f.refusal?.text).toBe("Firebolt is ready in 2.4 s.");
    expect(f.orders).toHaveLength(0);
  });

  it("the next order waits while the character winds up a blow or is short of action points", () => {
    const state = clone(opening());
    const leader = leaderOf(state);
    const body = state.bodies[leader.id];
    if (!body) throw new Error("no body");
    const enemy = enemiesOf(state)[0] as Unit;
    // Put the enemy next to the leader, in reach.
    const near = { ...enemy, position: leader.position };
    state.combat.units[enemy.id] = near;
    const attack: Order = { id: 1, act: { type: "attack", target: enemy.id } };

    body.cast = castOf(leader);
    expect(readiness(content, state, leader.id, attack).kind).toBe("wait");
    body.cast = null;
    body.ap = 0;
    expect(readiness(content, state, leader.id, attack).kind).toBe("wait");
    body.ap = 99;
    expect(readiness(content, state, leader.id, attack)).toEqual({
      kind: "send",
      act: attack.act,
    });
  });

  it("an attack on an enemy out of reach walks towards it first", () => {
    const state = opening();
    const leader = leaderOf(state);
    const far = enemiesOf(state).find(
      (u) =>
        Math.abs(u.position.q - leader.position.q) + Math.abs(u.position.r - leader.position.r) >
        leader.attack.range + 1,
    );
    expect(far).toBeDefined();
    if (!far) return;
    const ready = readiness(content, state, leader.id, {
      id: 1,
      act: { type: "attack", target: far.id },
    });
    expect(ready.kind).toBe("approach");
  });

  it("an attack on an enemy in reach but behind a wall walks on until the shot is clear", () => {
    const state = clone(opening());
    const leader = state.combat.units[leaderOf(state).id] as Unit;
    const enemy = state.combat.units[(enemiesOf(state)[0] as Unit).id] as Unit;
    leader.attack = { ...leader.attack, range: 3 };
    const { q, r } = leader.position;
    enemy.position = { q: q + 2, r };
    state.combat.arena = {
      ...state.combat.arena,
      blocked: [...state.combat.arena.blocked, hexKey({ q: q + 1, r })],
    };
    const ready = readiness(content, state, leader.id, {
      id: 1,
      act: { type: "attack", target: enemy.id },
    });
    expect(ready).toMatchObject({ kind: "approach", hex: enemy.position });
  });

  it("an order on an enemy already down is dropped, saying so", () => {
    const state = clone(opening());
    const leader = leaderOf(state);
    const enemy = enemiesOf(state)[0] as Unit;
    (state.combat.units[enemy.id] as Unit).downed = true;
    expect(
      readiness(content, state, leader.id, { id: 1, act: { type: "attack", target: enemy.id } }),
    ).toEqual({ kind: "drop", error: `${enemy.name} is already down.` });
  });

  it("a walk order steers straight at the point and stops close to it", () => {
    expect(steer({ x: 0, y: 0 }, { x: 3, y: 4 })).toEqual({ x: 0.6, y: 0.8 });
    expect(steer({ x: 0, y: 0 }, { x: 0.05, y: 0 })).toBeNull();
  });

  it("a plain order or a walk order replaces the walk; Backspace clears both", () => {
    const f = startActionFight(content, firstChoice(), { stepper: engineLike().stepper });
    f.setWalkTo({ x: 2, y: 2 });
    expect(f.walkTo).toEqual({ x: 2, y: 2 });
    f.order({ type: "dodge" }, "replace");
    expect(f.walkTo).toBeNull();
    f.setPaused(true);
    f.order({ type: "dodge" }, "append");
    f.setWalkTo({ x: 1, y: 1 }, "append");
    expect(f.orders).toHaveLength(2);
    f.clearOrders();
    expect(f.orders).toHaveLength(0);
    expect(f.walkTo).toBeNull();
  });
});

describe("auto-pause", () => {
  const all: AutoPause = { enemyArea: true, allyLow: true, leaderLow: true, queueEmpty: true };
  const none: AutoPause = { enemyArea: false, allyLow: false, leaderLow: false, queueEmpty: false };
  const state = opening();
  const leader = leaderOf(state);
  const names = createNames(content, state.combat);
  const enemy = enemiesOf(state)[0] as Unit;
  const companion = Object.values(state.combat.units).find(
    (u) => unitPart(u) === "companion",
  ) as Unit;
  const areaSkill = content.skills.find((s) => isHarmfulArea(content, s.id));
  const rallying = content.skills.find(
    (s) => isAreaSkill(content, s.id) && !isHarmfulArea(content, s.id),
  );
  const seen = (over: Partial<StepSeen>): StepSeen => ({
    events: [],
    before: state,
    after: state,
    queueDone: false,
    ...over,
  });
  const reason = (s: StepSeen, on = all) =>
    autoPauseReason(content, s, on, leader.id, (id) => names.unit(id));
  const hurt = (id: string, hp: number, downed = false): ActionState => {
    const after = clone(state);
    const unit = after.combat.units[id] as Unit;
    unit.hp = hp;
    unit.downed = downed;
    return after;
  };

  it("pauses when an enemy starts an area skill, and says who casts what", () => {
    if (!areaSkill) throw new Error("the data has no area skill");
    const cast = castOf(enemy, { kind: "skill", skill: areaSkill.id });
    const step = seen({ events: [{ type: "castStarted", unit: enemy.id, cast }] });
    expect(reason(step)).toBe(`Paused: ${names.unit(enemy.id)} is casting ${areaSkill.name}.`);
    expect(reason(step, none)).toBeNull();
  });

  it("does not pause for an enemy's plain attack, nor for the party's own area skill", () => {
    const attack = seen({ events: [{ type: "castStarted", unit: enemy.id, cast: castOf(enemy) }] });
    expect(reason(attack)).toBeNull();
    if (!areaSkill) return;
    const ours = castOf(leader, { kind: "skill", skill: areaSkill.id });
    expect(reason(seen({ events: [{ type: "castStarted", unit: leader.id, cast: ours }] }))).toBe(
      null,
    );
  });

  it("does not pause for an enemy area skill that only helps its own side (a war cry)", () => {
    if (!rallying) return;
    const cast = castOf(enemy, { kind: "skill", skill: rallying.id });
    expect(reason(seen({ events: [{ type: "castStarted", unit: enemy.id, cast }] }))).toBeNull();
  });

  it("pauses when a companion drops below 30% health or goes down, once", () => {
    const low = hurt(companion.id, Math.floor(companion.maxHp * 0.2));
    expect(reason(seen({ after: low }))).toBe(
      `Paused: ${names.unit(companion.id)} is below 30% health.`,
    );
    // Already low before the step: no second pause.
    expect(reason(seen({ before: low, after: low }))).toBeNull();
    const down = hurt(companion.id, 0, true);
    expect(reason(seen({ after: down }))).toBe(`Paused: ${names.unit(companion.id)} is down.`);
  });

  it("pauses when the player's character drops below 30% health", () => {
    const low = hurt(leader.id, Math.floor(leader.maxHp * 0.2));
    expect(reason(seen({ after: low }))).toBe(
      `Paused: ${names.unit(leader.id)} (you) is below 30% health.`,
    );
    expect(reason(seen({ after: low }), { ...all, leaderLow: false })).toBeNull();
  });

  it("pauses when the action queue runs out, only if asked to (off by default)", () => {
    expect(reason(seen({ queueDone: true }))).toBe("Paused: the action queue has run out.");
    expect(defaultActionSettings().autoPause.queueEmpty).toBe(false);
    expect(reason(seen({ queueDone: true }), defaultActionSettings().autoPause)).toBeNull();
  });

  it("the fight stops stepping at once when it pauses by itself, and says why", () => {
    if (!areaSkill) return;
    const stepper: Stepper = (_c, s) => ({
      state: { ...s, time: s.time + TICK },
      events: [
        {
          type: "castStarted",
          unit: enemy.id,
          cast: castOf(enemy, { kind: "skill", skill: areaSkill.id }),
        },
      ],
    });
    const f = startActionFight(content, firstChoice(), { stepper });
    f.setAutoPause((s) => reason(s));
    f.advance(0.2, () => ({}));
    expect(f.paused).toBe(true);
    expect(f.state.time).toBeCloseTo(TICK, 9);
    expect(f.pauseReason).toMatch(/^Paused: .+ is casting .+\.$/);
    f.setPaused(false);
    expect(f.pauseReason).toBeNull();
  });
});

describe("game speed", () => {
  function counted(speed: number): number {
    let steps = 0;
    const stepper: Stepper = (_c, s) => {
      steps++;
      return { state: { ...s, time: s.time + TICK }, events: [] };
    };
    const f = startActionFight(content, firstChoice(), { stepper, speed });
    for (let frame = 0; frame < 20; frame++) f.advance(0.1, () => ({}));
    return steps;
  }

  it("at 1x two real seconds are two fight seconds; at 0.5x one, at 0.75x one and a half", () => {
    expect(counted(1)).toBe(2 / TICK);
    expect(counted(0.5)).toBe(1 / TICK);
    expect(counted(0.75)).toBe(1.5 / TICK);
  });

  it("the speed and the auto-pause choices are kept between visits; damaged data gives the defaults", () => {
    const kept = new Map<string, string>();
    const storage = {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
    };
    expect(loadActionSettings(storage)).toEqual(defaultActionSettings());
    const settings = defaultActionSettings();
    settings.speed = 0.5;
    settings.autoPause.enemyArea = false;
    saveActionSettings(storage, settings);
    expect(loadActionSettings(storage)).toEqual(settings);
    kept.set(ACTION_SETTINGS_KEY, "{not json");
    expect(loadActionSettings(storage)).toEqual(defaultActionSettings());
    kept.set(ACTION_SETTINGS_KEY, JSON.stringify({ speed: 7 }));
    expect(loadActionSettings(storage).speed).toBe(1);
  });
});

describe("who is doing what", () => {
  it("an area's countdown reads the seconds left before it goes off", () => {
    expect(countdownText({ resolvesAt: 2 }, 0.4)).toBe("1.6 s");
    expect(countdownText({ resolvesAt: 2 }, 2)).toBe("0.0 s");
  });

  const state = opening();
  const leader = leaderOf(state);
  const enemy = enemiesOf(state)[0] as Unit;
  const names = createNames(content, state.combat);
  const ctx = (time: number) => ({
    content,
    team: leader.team,
    teamOf: (id: string) => state.combat.units[id]?.team,
    name: (id: string) => names.unit(id),
    time,
  });
  const skill = content.skills[0];

  it("a skill gets a banner over its caster for its windup and a second after; an attack none", () => {
    if (!skill) return;
    const c = createChatter();
    noteEvents(
      c,
      [
        {
          type: "castStarted",
          unit: enemy.id,
          cast: castOf(enemy, { kind: "skill", skill: skill.id, resolvesAt: 2 }),
        },
        { type: "castStarted", unit: leader.id, cast: castOf(leader) },
      ],
      ctx(0),
    );
    const now = shown(c, 2.5);
    expect(now.banners).toEqual([{ unit: enemy.id, text: skill.name, hostile: true }]);
    expect(now.ticker.map((l) => [l.text, l.side])).toEqual([
      [`${names.unit(enemy.id)} winds up ${skill.name}`, "enemy"],
    ]);
    expect(shown(c, 3.1).banners).toEqual([]);
  });

  it("a newer line replaces the speaker's bubble, and at most two bubbles show", () => {
    const c = createChatter();
    const party = Object.values(state.combat.units).filter((u) => u.team === leader.team);
    const say = (unit: string, text: string, time: number) =>
      noteCallout(c, { unit, kind: "setup", status: "x", text }, ctx(time));
    say(leader.id, "First", 0);
    say(leader.id, "Second", 0.5);
    expect(shown(c, 0.5).bubbles).toEqual([{ unit: leader.id, text: "Second" }]);
    for (const [i, unit] of party.entries()) say(unit.id, `Line ${i}`, 1);
    expect(shown(c, 1).bubbles.length).toBe(Math.min(BUBBLE_LIMIT, party.length));
    expect(shown(c, 10).bubbles).toEqual([]);
  });
});

describe("callouts", () => {
  /** A character, a skill of theirs and a target such that the skill sets up an ally. */
  function setupCase(state: ActionState) {
    for (const unit of Object.values(state.combat.units)) {
      if (unit.kind !== "character") continue;
      for (const skill of unit.loadout) {
        for (const enemy of enemiesOf(state)) {
          const said = setupCallout(content, state.combat, unit.id, skill, enemy.position, 0);
          if (said) return { unit, skill, enemy, said };
        }
      }
    }
    return null;
  }

  it("a character says a setup line as its skill starts, at most one every few seconds", () => {
    const state = opening();
    const found = setupCase(state);
    // The first party of the data is built around setups (D28).
    expect(found).not.toBeNull();
    if (!found) return;
    // The stand-in engine starts that skill every step; a second of fight passes per step.
    const stepper: Stepper = (_c, s) => ({
      state: { ...s, time: s.time + 1 },
      events: [
        {
          type: "castStarted",
          unit: found.unit.id,
          cast: castOf(found.enemy, { kind: "skill", skill: found.skill }),
        },
      ],
    });
    const f = startActionFight(content, firstChoice(), { stepper });
    for (let i = 0; i < 9; i++) f.step({});
    const times = f.callouts.map((c) => c.time);
    expect(times).toEqual([1, 1 + SETUP_LINE_SECONDS, 1 + 2 * SETUP_LINE_SECONDS]);
    expect(f.log.filter((l) => l.tone === "speech")).toHaveLength(3);
    expect(f.log.find((l) => l.tone === "speech")?.text).toMatch(/^.+: “.+”$/);
  });

  it("the one who cashes in answers, but not more than once every couple of seconds", () => {
    const state = opening();
    const found = setupCase(state);
    // The first party of the data is built around setups (D28).
    expect(found).not.toBeNull();
    if (!found) return;
    const status = found.said.status;
    const stepper: Stepper = (_c, s) => ({
      state: { ...s, time: s.time + 0.5 },
      events: [
        {
          type: "paidOff",
          unit: leaderOf(s).id,
          skill: "x",
          on: found.enemy.id,
          statuses: [status],
        },
      ],
    });
    const f = startActionFight(content, firstChoice(), { stepper });
    for (let i = 0; i < 4; i++) f.step({});
    expect(f.callouts.map((c) => c.kind)).toEqual(["payoff"]);
    for (let i = 0; i < PAYOFF_LINE_SECONDS / 0.5; i++) f.step({});
    expect(f.callouts.map((c) => c.kind)).toEqual(["payoff", "payoff"]);
  });

  it("turn-based combat logs them too: a setup as the skill is used, with the speaker's name", () => {
    const state = opening();
    const found = setupCase(state);
    // The first party of the data is built around setups (D28).
    expect(found).not.toBeNull();
    if (!found) return;
    const event = {
      type: "skillUsed" as const,
      unit: found.unit.id,
      skill: found.skill,
      target: found.enemy.position,
      area: [found.enemy.position],
    };
    const said = turnCallout(content, state.combat, event, 0);
    expect(said?.kind).toBe("setup");
    const names = createNames(content, state.combat);
    expect(said && calloutLine(said, names)).toEqual({
      tone: "speech",
      text: `${names.unit(found.unit.id)}: “${said?.text}”`,
    });
    const statuses = indexContent(content).statuses;
    expect(statuses.get(found.said.status)?.callouts?.setup?.length).toBeGreaterThan(0);
  });

  it("monsters say nothing", () => {
    const state = opening();
    const enemy = enemiesOf(state)[0] as Unit;
    for (const skill of enemy.loadout) {
      expect(setupCallout(content, state.combat, enemy.id, skill, leaderOf(state).position)).toBe(
        null,
      );
    }
  });
});
