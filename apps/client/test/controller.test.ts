import { describe, expect, it } from "vitest";
import {
  attackCost,
  attackTargets,
  chooseCommand,
  currentUnit,
  hex,
  hexKey,
  reachableHexes,
  skillBlocker,
  skillSummary,
  skillTargets,
  type CombatState,
  type Command,
  type Hex,
} from "@dungeonsurge/core";
import {
  actionBar,
  buttonForKey,
  canStillAct,
  nothingLeftToDo,
  pointPips,
} from "../src/actions.ts";
import { createFight, type Fight, type FightDeps } from "../src/fight/controller.ts";
import { inspectedUnit, type Animator } from "../src/fight/state.ts";
import { computeHighlights, NO_HIGHLIGHTS } from "../src/highlights.ts";
import { hintFor, turnHeading } from "../src/hint.ts";
import {
  attackBlocker,
  isPlayerControlled,
  pathTo,
  playerCharacter,
  playerCommands,
  unitPart,
  type UnitPart,
} from "../src/rules.ts";
import type { FightChoice } from "../src/setup/model.ts";
import { createStore } from "../src/store.ts";
import { AI_DELAY_MS, AI_FOLLOW_MS, AUTO_ROUND_CAP } from "../src/timing.ts";
import {
  afflict,
  companionChoice,
  companionFight,
  content,
  fightOf,
  firstChoice,
  INVENTED,
  payoffData,
  payoffParty,
  plainEnemy,
  playerPreset,
  unitOfPart,
  unitOn,
} from "./helpers.ts";

/** A fight whose pauses take no time, so a test can wait for it to come to rest. */
function fightFor(
  options: {
    seed?: number;
    auto?: boolean;
    animator?: Animator;
    choose?: FightDeps["choose"];
    wait?: FightDeps["wait"];
    autoRoundCap?: number;
    /** The fight to play. Default: the first encounter and the first party of the data. */
    choice?: FightChoice;
    /** The debug switch "Control companions". */
    controlCompanions?: boolean;
  } = {},
): Fight {
  return createFight(
    {
      content,
      wait: options.wait ?? (() => Promise.resolve()),
      ...(options.animator ? { animator: options.animator } : {}),
      ...(options.choose ? { choose: options.choose } : {}),
      ...(options.autoRoundCap !== undefined ? { autoRoundCap: options.autoRoundCap } : {}),
    },
    {
      choice: options.choice ?? firstChoice(options.seed ?? 7),
      auto: options.auto ?? false,
      ...(options.controlCompanions !== undefined
        ? { controlCompanions: options.controlCompanions }
        : {}),
    },
  );
}

/** An AI that never does anything: with it on both sides a fight has no end. */
const idle = (): Command => ({ type: "endTurn" });

/** Starts a fight and lets the AI play until a character of the party is up. */
async function atPlayerTurn(seed = 7): Promise<Fight> {
  const fight = fightFor({ seed });
  fight.start();
  await fight.whenIdle();
  return fight;
}

const acting = (state: CombatState) => {
  const unit = currentUnit(state);
  if (!unit) throw new Error("the fight is over");
  return unit;
};

/**
 * A fight with a companion in it, stepped by script (the AI choosing) until a
 * unit of the wanted part has the turn: the player's character, a companion or
 * an enemy. Tries a few seeds, so it does not depend on one initiative roll.
 */
function atTurnOf(part: UnitPart, options: { controlCompanions?: boolean } = {}): Fight {
  for (let seed = 1; seed <= 20; seed++) {
    const fight = fightFor({ choice: companionChoice(seed), ...options });
    for (let i = 0; i < 400; i++) {
      const unit = currentUnit(fight.store.get().state);
      if (!unit) break;
      // Not before a first command has played: until then the screen shows the opening, not a turn.
      if (i > 0 && unitPart(unit) === part) return fight;
      fight.step();
    }
  }
  throw new Error(`no fight ever gave the turn to the ${part}`);
}

describe("store", () => {
  it("merges patches and tells subscribers the new and the previous value", () => {
    const store = createStore({ a: 1, b: "x" });
    const seen: Array<[number, number]> = [];
    const stop = store.subscribe((value, previous) => seen.push([value.a, previous.a]));
    store.set({ a: 2 });
    expect(store.get()).toEqual({ a: 2, b: "x" });
    stop();
    store.set({ a: 3 });
    expect(seen).toEqual([[2, 1]]);
  });
});

describe("fight controller", () => {
  it("plays the opening, lets the monsters act, then waits for the player", async () => {
    const fight = await atPlayerTurn();
    const s = fight.store.get();
    expect(s.busy).toBe(false);
    expect(s.state.winner).toBeNull();
    expect(isPlayerControlled(acting(s.state))).toBe(true);
    // Nothing is playing: the screen shows the real state.
    expect(s.view).toBe(s.state);
    expect(s.log[0]?.text).toBe("Round 1 begins.");
    expect(fight.events()[0]?.type).toBe("roundStarted");
  });

  it("clicking a reachable hex moves the unit whose turn it is", async () => {
    const fight = await atPlayerTurn();
    const before = fight.store.get().state;
    const unit = acting(before);
    const goal = reachableHexes(before)[0];
    if (!goal) throw new Error("nowhere to go");

    fight.click(goal.hex);
    await fight.whenIdle();

    const after = fight.store.get();
    expect(after.state.units[unit.id]?.position).toEqual(goal.hex);
    expect(after.state.turn?.movementLeft).toBe((before.turn?.movementLeft ?? 0) - goal.cost);
    expect(after.notice).toBeNull();
    expect(fight.commands().at(-1)).toEqual({ type: "move", to: goal.hex });
  });

  it("shows the engine's sentence when a command is refused, and changes nothing", async () => {
    const fight = await atPlayerTurn();
    const before = fight.store.get().state;
    const reach = new Set(reachableHexes(before).map((r) => hexKey(r.hex)));
    // A hex of the arena that cannot be walked to and has nobody on it.
    const far: Hex = { q: before.arena.radius, r: -before.arena.radius };
    expect(reach.has(hexKey(far))).toBe(false);

    fight.click(far);

    const after = fight.store.get();
    expect(after.state).toBe(before);
    expect(after.notice?.kind).toBe("error");
    expect(after.notice?.text).toMatch(/cannot reach/);
  });

  it("in the default mode, clicking an enemy the basic attack reaches attacks it", async () => {
    // Play on until a character of the party has an enemy in reach at the start of its turn.
    const fight = await atPlayerTurn();
    let target: string | undefined;
    for (let i = 0; i < 400 && target === undefined; i++) {
      const state = fight.store.get().state;
      if (state.winner !== null) break;
      target = isPlayerControlled(acting(state)) ? attackTargets(state)[0] : undefined;
      if (target === undefined) fight.step();
    }
    if (target === undefined) throw new Error("no enemy ever came in reach");
    await fight.whenIdle();
    const before = fight.store.get();
    expect(before.mode).toEqual({ kind: "move" });
    const victim = before.state.units[target];
    if (!victim) throw new Error("the target is gone");

    fight.click(victim.position);
    await fight.whenIdle();

    expect(fight.commands().at(-1)).toEqual({ type: "attack", target });
    expect(fight.store.get().selected).toBeNull();
    expect(fight.events().some((e) => e.type === "attacked" && e.target === target)).toBe(true);
  });

  it("clicking a unit pins it for inspection instead of moving", async () => {
    const fight = await atPlayerTurn();
    const before = fight.store.get().state;
    const other = Object.values(before.units).find((u) => u.id !== before.turn?.unit);
    if (!other) throw new Error("nobody else");

    fight.click(other.position);
    expect(fight.store.get().selected).toBe(other.id);
    expect(fight.store.get().state).toBe(before);
    expect(inspectedUnit(fight.store.get())).toBe(other.id);

    // Hovering someone else wins over the pin; Esc drops the pin.
    fight.hover(acting(before).position);
    expect(inspectedUnit(fight.store.get())).toBe(before.turn?.unit);
    fight.hover(null);
    fight.cancel();
    expect(fight.store.get().selected).toBeNull();
  });

  it("refuses to aim a skill the rules core blocks, with the core's reason", async () => {
    const fight = await atPlayerTurn();
    const unit = acting(fight.store.get().state);
    fight.chooseSkill("not-a-skill");
    const notice = fight.store.get().notice;
    expect(notice?.kind).toBe("error");
    expect(notice?.text).toBe(skillBlocker(content, fight.store.get().state, "not-a-skill"));
    expect(fight.store.get().mode).toEqual({ kind: "move" });
    expect(unit.loadout).not.toContain("not-a-skill");
  });

  it("aims a skill that has targets, previews it, and Esc cancels", async () => {
    // Play on until some character has a skill with something to aim at.
    const fight = await atPlayerTurn();
    let found: string | undefined;
    for (let i = 0; i < 400 && !found; i++) {
      const state = fight.store.get().state;
      if (state.winner !== null) break;
      const unit = acting(state);
      found = isPlayerControlled(unit)
        ? unit.loadout.find((id) => skillTargets(content, state, id).length > 0)
        : undefined;
      if (!found) fight.step();
    }
    if (!found) throw new Error("no skill ever had a target");
    await fight.whenIdle();

    fight.chooseSkill(found);
    const aiming = fight.store.get();
    expect(aiming.mode).toEqual({ kind: "skill", skill: found });

    const targets = skillTargets(content, aiming.state, found);
    const hl = computeHighlights(content, aiming.state, aiming.mode, targets[0] as Hex);
    expect(hl.kind).toBe("skill");
    expect(hl.targets).toEqual(targets);
    expect(hl.focus).toEqual(targets[0]);
    expect(hl.area.length).toBeGreaterThan(0);

    fight.cancel();
    expect(fight.store.get().mode).toEqual({ kind: "move" });
  });

  it("End turn passes the turn on: companions and monsters act on their own, then the player is up again", async () => {
    const fight = await atPlayerTurn();
    const before = fight.store.get().state;
    const first = acting(before).id;
    fight.endTurn();
    await fight.whenIdle();
    const s = fight.store.get();
    // Another character of the player's, or the same one a round later (D21: usually there is only one).
    expect(s.state.turn?.unit !== first || s.state.round > before.round).toBe(true);
    expect(isPlayerControlled(acting(s.state))).toBe(true);
    const others = fight.commands().length;
    expect(others).toBeGreaterThan(1);
    expect(s.log.some((line) => line.text.endsWith("ends the turn."))).toBe(true);
  });

  it("with Auto on, the AI plays both sides to the end", async () => {
    const fight = fightFor({ auto: true, seed: 11 });
    fight.start();
    await fight.whenIdle();
    const s = fight.store.get();
    expect(s.state.winner).not.toBeNull();
    expect(s.view).toBe(s.state);
    expect(s.busy).toBe(false);
    expect(fight.events().at(-1)).toEqual({ type: "combatEnded", winner: s.state.winner });
    expect(s.log.at(-1)?.tone).toBe("system");
  });

  it("Auto stops at the round cap, so a fight nobody can win never runs for ever", async () => {
    const fight = fightFor({ auto: true, choose: idle, autoRoundCap: 2 });
    fight.start();
    await fight.whenIdle();

    const s = fight.store.get();
    expect(s.state.winner).toBeNull();
    expect(s.state.round).toBe(3);
    expect(s.auto).toBe(false);
    expect(s.busy).toBe(false);
    const stopped = "Auto stopped after 2 rounds without a winner. Play on by hand, or restart.";
    expect(s.notice).toMatchObject({ kind: "info", text: stopped });
    expect(s.log.filter((line) => line.text === stopped)).toHaveLength(1);

    // The fight is the player's again: it waits on a character of the party, and takes orders.
    expect(isPlayerControlled(acting(s.state))).toBe(true);
    const sent = fight.commands().length;
    fight.endTurn();
    await fight.whenIdle();
    expect(fight.commands().length).toBeGreaterThan(sent);
    // Turning Auto back on past the cap does not start it again.
    fight.setAuto(true);
    await fight.whenIdle();
    expect(fight.store.get().auto).toBe(false);
  });

  it("a scripted run to the end stops at the same cap", () => {
    const fight = fightFor({ choose: idle });
    const end = fight.runToEnd();
    expect(end.winner).toBeNull();
    expect(end.round).toBe(AUTO_ROUND_CAP + 1);
    expect(fight.commands().every((command) => command.type === "endTurn")).toBe(true);
  });

  it("an AI command the engine refuses ends that unit's turn and writes a log line", async () => {
    const nowhere: Command = { type: "move", to: { q: 99, r: 99 } };
    const fight = fightFor({ auto: true, choose: () => nowhere, autoRoundCap: 1 });
    fight.start();
    await fight.whenIdle();

    const s = fight.store.get();
    expect(s.busy).toBe(false);
    expect(s.state.round).toBe(2);
    // Nothing illegal reached the fight: every unit's turn was ended instead.
    expect(fight.commands().length).toBeGreaterThan(0);
    expect(fight.commands().every((command) => command.type === "endTurn")).toBe(true);
    const refused = s.log.filter((line) =>
      /^The AI chose something illegal \(.+\); the turn was ended for it\.$/.test(line.text),
    );
    expect(refused).toHaveLength(fight.commands().length);
  });

  it("an AI that fails ends its turn the same way", () => {
    const fight = fightFor({
      choose: () => {
        throw new Error("no plan");
      },
    });
    expect(fight.step()).toEqual({ type: "endTurn" });
    expect(fight.store.get().log.map((line) => line.text)).toContain(
      "The AI failed (no plan); the turn was ended for it.",
    );
  });

  it("an AI that will not stop acting has its turn ended for it", () => {
    // Walking back and forth is legal every time: only the count per turn stops it.
    const pacing = (_: unknown, state: CombatState): Command => {
      const goal = reachableHexes(state)[0];
      return goal ? { type: "move", to: goal.hex } : { type: "endTurn" };
    };
    const fight = fightFor({ choose: pacing, autoRoundCap: 1 });
    fight.runToEnd();
    expect(fight.store.get().state.round).toBe(2);
  });

  it("ignores the player's orders while Auto is on", async () => {
    const fight = await atPlayerTurn();
    const before = fight.store.get().state;
    fight.store.set({ auto: true });
    fight.endTurn();
    const goal = reachableHexes(before)[0];
    if (goal) fight.click(goal.hex);
    expect(fight.store.get().state).toBe(before);
  });

  it("the same seed and the same commands give the same fight", () => {
    const a = fightFor({ seed: 5 });
    const b = fightFor({ seed: 5 });
    const other = fightFor({ seed: 6 });
    expect(a.runToEnd()).toEqual(b.runToEnd());
    expect(a.commands()).toEqual(b.commands());
    expect(a.events()).not.toEqual(other.runToEnd() && other.events());
  });

  it("step applies one AI command at a time until the fight is over, then returns null", () => {
    const fight = fightFor({ seed: 2 });
    const first = fight.step();
    expect(first).not.toBeNull();
    expect(fight.commands()).toEqual([first]);
    const end = fight.runToEnd();
    expect(end.winner).not.toBeNull();
    expect(fight.step()).toBeNull();
    expect(fight.command({ type: "endTurn" })).toEqual({ ok: false, error: "The fight is over." });
  });

  it("hands every event to the animator, in order, with the view before and after", async () => {
    const seen: string[] = [];
    let resets = 0;
    const animator: Animator = {
      animate(event, before, after) {
        seen.push(event.type);
        if (event.type === "turnStarted") expect(after.turn).not.toBe(before.turn);
      },
      reset: () => resets++,
    };
    const fight = fightFor({ animator });
    fight.start();
    await fight.whenIdle();
    expect(seen).toEqual(fight.events().map((e) => e.type));

    // A scripted command skips the animation: nothing more reaches the animator.
    const count = seen.length;
    fight.step();
    expect(seen).toHaveLength(count);
    fight.dispose();
    expect(resets).toBeGreaterThan(0);
  });

  it("a scripted command during playback finishes that playback first, losing no log line", () => {
    const fight = fightFor({ seed: 4 });
    fight.start(); // the opening starts playing...
    fight.step(); // ...and a script steps in before it is done.
    const s = fight.store.get();
    expect(s.busy).toBe(false);
    expect(s.view).toBe(s.state);
    // One line per event, but for the action points an action costs: those show on the display.
    const spoken = fight.events().filter((event) => event.type !== "actionPointsChanged");
    expect(s.log).toHaveLength(spoken.length);
  });
});

describe("a turn of several actions (D29)", () => {
  /**
   * A fight played by script until the player's character has an enemy in
   * reach of its basic attack, the points for two attacks, and is still
   * facing an enemy after the first.
   */
  async function atDoubleAttack(): Promise<{ fight: Fight; target: string }> {
    for (let seed = 1; seed <= 30; seed++) {
      const fight = fightFor({ seed });
      for (let i = 0; i < 400; i++) {
        const state = fight.store.get().state;
        const unit = currentUnit(state);
        if (!unit || state.winner !== null) break;
        const target = isPlayerControlled(unit) ? attackTargets(state)[0] : undefined;
        const victim = target === undefined ? undefined : state.units[target];
        const rich = (state.turn?.actionPoints ?? 0) >= 2 * attackCost(unit);
        // Enough HP left that one blow cannot end it.
        if (target !== undefined && victim && rich && victim.hp > victim.maxHp * 0.8) {
          await fight.whenIdle();
          return { fight, target };
        }
        fight.step();
      }
      fight.dispose();
    }
    throw new Error("no turn with two attacks to make in 30 fights");
  }

  it("after an attack the player keeps the turn, and can attack again while the points last", async () => {
    const { fight, target } = await atDoubleAttack();
    const before = fight.store.get().state;
    const unit = acting(before);
    const cost = attackCost(unit);
    const points = before.turn?.actionPoints ?? 0;
    const position = before.units[target]?.position as Hex;

    fight.click(position);
    await fight.whenIdle();
    const once = fight.store.get();
    expect(fight.commands().at(-1)).toEqual({ type: "attack", target });
    // Still the same unit's turn, the price paid, and the fight waits for the player again.
    expect(once.state.turn?.unit).toBe(unit.id);
    expect(once.state.turn?.actionPoints).toBe(points - cost);
    expect(once.busy).toBe(false);
    expect(once.mode).toEqual({ kind: "move" });
    expect(attackBlocker(once.state)).toBeNull();

    fight.click(position);
    await fight.whenIdle();
    const twice = fight.store.get();
    expect(fight.commands().slice(-2)).toEqual([
      { type: "attack", target },
      { type: "attack", target },
    ]);
    expect(twice.state.turn?.unit).toBe(unit.id);
    expect(twice.state.turn?.actionPoints).toBe(points - 2 * cost);
    // The turn is never ended for the player, even with nothing left to pay with: Space does that.
    expect(twice.busy).toBe(false);
    const sent = fight.commands().length;
    fight.endTurn();
    expect(fight.commands()[sent]).toEqual({ type: "endTurn" });
    await fight.whenIdle();
  });

  it("an action the points no longer pay for is refused in the core's sentence, and the turn goes on", async () => {
    const { fight } = await atDoubleAttack();
    const s = fight.store.get();
    const unit = acting(s.state);
    // Attack by script until the points no longer pay for one.
    const cost = attackCost(unit);
    while ((fight.store.get().state.turn?.actionPoints ?? 0) >= cost) {
      const target = attackTargets(fight.store.get().state)[0];
      if (target === undefined) throw new Error("nobody left to attack");
      fight.command({ type: "attack", target });
    }
    const poor = fight.store.get().state;
    expect(poor.turn?.unit).toBe(unit.id);

    fight.chooseAttack();
    const after = fight.store.get();
    expect(after.notice).toMatchObject({ kind: "error", text: attackBlocker(poor) });
    expect(after.notice?.text).toMatch(/action point/);
    expect(after.mode).toEqual({ kind: "move" });
    expect(after.state.turn?.unit).toBe(unit.id);
  });

  it("the points on screen go down when the attack's own event plays, on a scale that stays the turn's", async () => {
    const { fight, target } = await atDoubleAttack();
    const start = fight.store.get();
    const points = start.state.turn?.actionPoints ?? 0;
    const cost = attackCost(acting(start.state));
    // At rest the scale is what the turn began with.
    expect(start.turnPoints).toBe(points);

    const shown: Array<{ points: number | undefined; scale: number; busy: boolean }> = [];
    const stop = fight.store.subscribe((s) =>
      shown.push({ points: s.view.turn?.actionPoints, scale: s.turnPoints, busy: s.busy }),
    );
    fight.click(start.state.units[target]?.position as Hex);
    await fight.whenIdle();
    stop();

    // While the command plays, the view first still shows the points before, then the points after.
    const playing = shown.filter((step) => step.busy).map((step) => step.points);
    expect(playing[0]).toBe(points);
    expect(playing).toContain(points - cost);
    expect(playing.every((value) => value === points || value === points - cost)).toBe(true);
    // The spent points stay on the display, hollow: the scale does not shrink.
    expect(shown.every((step) => step.scale === points)).toBe(true);
    expect(fight.store.get().turnPoints).toBe(points);
  });

  it("an AI that goes on with its turn waits less than before its first command", async () => {
    // The pause right before each AI command, with whose turn and round it was.
    let last = 0;
    const pauses: Array<{ turn: string; ms: number }> = [];
    const fight = fightFor({
      seed: 5,
      auto: true,
      autoRoundCap: 3,
      wait: (ms) => {
        last = ms;
        return Promise.resolve();
      },
      choose: (data, state) => {
        pauses.push({ turn: `${state.round}:${state.turn?.unit}`, ms: last });
        return chooseCommand(data, state);
      },
    });
    fight.start();
    await fight.whenIdle();

    const speed = fight.store.get().speed;
    const first = pauses.filter((pause, i) => pauses[i - 1]?.turn !== pause.turn);
    const later = pauses.filter((pause, i) => pauses[i - 1]?.turn === pause.turn);
    expect(first.length).toBeGreaterThan(0);
    expect(later.length).toBeGreaterThan(0);
    expect(new Set(first.map((pause) => pause.ms))).toEqual(new Set([AI_DELAY_MS / speed]));
    expect(new Set(later.map((pause) => pause.ms))).toEqual(new Set([AI_FOLLOW_MS / speed]));
  });
});

describe("the action point display (D29)", () => {
  it("one pip per point: what is left, what is spent, and what an action would cost", () => {
    expect(pointPips(6, 6)).toEqual(["left", "left", "left", "left", "left", "left"]);
    expect(pointPips(4, 6)).toEqual(["left", "left", "left", "left", "spent", "spent"]);
    // Looking at an action of 3: the last three points left are the ones it would take.
    expect(pointPips(4, 6, 3)).toEqual(["left", "cost", "cost", "cost", "spent", "spent"]);
    expect(pointPips(0, 3)).toEqual(["spent", "spent", "spent"]);
  });

  it("grows when a refund or a status takes the unit above what the turn began with", () => {
    expect(pointPips(7, 6)).toHaveLength(7);
    expect(pointPips(7, 6).every((pip) => pip === "left")).toBe(true);
  });

  it("an action too dear shows what is missing instead of what it would spend", () => {
    expect(pointPips(2, 6, 4)).toEqual(["left", "left", "lacking", "lacking", "spent", "spent"]);
    // Dearer than the whole scale: the display stretches to the price.
    expect(pointPips(1, 3, 5)).toEqual(["left", "lacking", "lacking", "lacking", "lacking"]);
  });
});

describe("a payoff on the action bar (D28)", () => {
  // The data has no payoff yet: Telling Blow and Mark are written for the tests (`payoffData`).
  const data = payoffData();
  const [leader, companion] = payoffParty(data);
  if (!leader || !companion) throw new Error("the party needs a leader and a companion");

  it("flags the skill whose payoff a target in reach would give right now", () => {
    const state = fightOf(data, [
      { spec: leader.spec, team: "players", at: hex(0, 0) },
      { spec: companion.spec, team: "players", at: hex(-1, 0) },
      { spec: plainEnemy(data), team: "monsters", at: hex(1, 0) },
    ]);
    const ui = { state, view: state, mode: { kind: "move" } as const };
    const flagged = (interactive = true): string[] =>
      actionBar(data, { ...ui, interactive })
        .buttons.filter((button) => button.paysOff)
        .map((button) => button.id);
    expect(flagged()).toEqual([]);

    afflict(state, unitOn(state, hex(1, 0)).id, INVENTED.marked);
    expect(flagged()).toEqual([INVENTED.blow]);
    // Not while the AI or an animation has the floor: nothing can be aimed then.
    expect(flagged(false)).toEqual([]);
  });
});

describe("who the player commands", () => {
  it("a fight has the player's character, companions and enemies, told apart from the core's roles", () => {
    const state = companionFight();
    const leader = unitOfPart(state, "leader");
    const companion = unitOfPart(state, "companion");
    const enemy = unitOfPart(state, "enemy");

    expect(leader.role).toBe("leader");
    expect(companion.role).toBe("companion");
    expect(companion.team).toBe(leader.team);
    expect(enemy.team).not.toBe(leader.team);
    expect(playerCharacter(state)?.id).toBe(leader.id);
  });

  it("only their own character; with the debug switch, the companions too; never an enemy", () => {
    const state = companionFight();
    const leader = unitOfPart(state, "leader");
    const companion = unitOfPart(state, "companion");
    const enemy = unitOfPart(state, "enemy");

    expect(playerCommands(leader, false)).toBe(true);
    expect(playerCommands(companion, false)).toBe(false);
    expect(playerCommands(enemy, false)).toBe(false);

    expect(playerCommands(leader, true)).toBe(true);
    expect(playerCommands(companion, true)).toBe(true);
    expect(playerCommands(enemy, true)).toBe(false);
  });

  it("once the player's character is down, there is no character to show actions for", () => {
    const state = companionFight();
    const leader = unitOfPart(state, "leader");
    const fallen: CombatState = {
      ...state,
      units: { ...state.units, [leader.id]: { ...leader, downed: true } },
    };
    expect(playerCharacter(fallen)).toBeNull();
  });

  it("the fight only ever waits for the player on their own character's turn: companions play themselves", async () => {
    const fight = fightFor({ choice: companionChoice(5) });
    fight.start();
    await fight.whenIdle();
    const waitedOn = new Set<UnitPart>();
    for (let turn = 0; turn < 12; turn++) {
      const s = fight.store.get();
      if (s.state.winner !== null) break;
      waitedOn.add(unitPart(acting(s.state)));
      fight.endTurn();
      await fight.whenIdle();
    }
    expect([...waitedOn]).toEqual(["leader"]);
    // The companion did act in the meantime: turns of its own are in the log.
    const companion = unitOfPart(fight.store.get().state, "companion");
    expect(fight.events().some((e) => e.type === "turnStarted" && e.unit === companion.id)).toBe(
      true,
    );
  });

  it("with the debug switch, the fight waits on a companion's turn and takes the player's orders for it", async () => {
    const fight = fightFor({ choice: companionChoice(5), controlCompanions: true });
    fight.start();
    await fight.whenIdle();
    const waitedOn = new Set<UnitPart>();
    for (let turn = 0; turn < 12 && !waitedOn.has("companion"); turn++) {
      const s = fight.store.get();
      if (s.state.winner !== null) break;
      waitedOn.add(unitPart(acting(s.state)));
      if (!waitedOn.has("companion")) {
        fight.endTurn();
        await fight.whenIdle();
      }
    }
    expect(waitedOn.has("companion")).toBe(true);
    expect(waitedOn.has("enemy")).toBe(false);

    // The companion moves where the player clicks.
    const before = fight.store.get().state;
    const companion = acting(before);
    const goal = reachableHexes(before)[0];
    if (!goal) throw new Error("nowhere to go");
    fight.click(goal.hex);
    await fight.whenIdle();
    expect(fight.store.get().state.units[companion.id]?.position).toEqual(goal.hex);
    expect(fight.commands().at(-1)).toEqual({ type: "move", to: goal.hex });
  });

  it("turning the switch off on a companion's turn hands the companion back to the AI", async () => {
    const fight = fightFor({ choice: companionChoice(5), controlCompanions: true });
    fight.start();
    await fight.whenIdle();
    for (let turn = 0; turn < 12; turn++) {
      const s = fight.store.get();
      if (s.state.winner !== null || unitPart(acting(s.state)) === "companion") break;
      fight.endTurn();
      await fight.whenIdle();
    }
    const waiting = fight.store.get();
    expect(unitPart(acting(waiting.state))).toBe("companion");
    const sent = fight.commands().length;

    fight.setControl(false);
    await fight.whenIdle();

    const s = fight.store.get();
    expect(s.controlCompanions).toBe(false);
    expect(fight.commands().length).toBeGreaterThan(sent);
    // The AI finished the companion's turn: the fight is over or waits for the player's character.
    if (s.state.winner === null) expect(unitPart(acting(s.state))).toBe("leader");
  });

  it("a character who came alone plays every turn of its side, and the switch changes nothing", async () => {
    const alone: FightChoice = { ...companionChoice(5), party: [playerPreset()] };
    for (const controlCompanions of [false, true]) {
      const fight = fightFor({ choice: alone, controlCompanions });
      fight.start();
      await fight.whenIdle();
      const s = fight.store.get();
      const mine = Object.values(s.state.units).filter((u) => unitPart(u) !== "enemy");
      expect(mine.map(unitPart)).toEqual(["leader"]);
      if (s.state.winner === null) expect(unitPart(acting(s.state))).toBe("leader");
      expect(actionBar(content, { ...s, interactive: true, controlCompanions }).unit).toBe(
        mine[0]?.id,
      );
    }
  });

  it("turning the switch on mid-fight leaves the turn that is waiting alone", async () => {
    const fight = fightFor({ choice: companionChoice(5) });
    fight.start();
    await fight.whenIdle();
    const before = fight.store.get().state;
    fight.setControl(true);
    await fight.whenIdle();
    expect(fight.store.get().controlCompanions).toBe(true);
    expect(fight.store.get().state).toBe(before);
  });
});

describe("what the arena lights up", () => {
  it("in move mode: every reachable hex, and the path to the hovered one", async () => {
    const fight = await atPlayerTurn();
    const state = fight.store.get().state;
    const reach = reachableHexes(state);
    const far = reach.reduce((a, b) => (b.cost > a.cost ? b : a));

    const hl = computeHighlights(content, state, { kind: "move" }, far.hex);
    expect([...hl.reach.keys()].sort()).toEqual(reach.map((r) => hexKey(r.hex)).sort());
    expect(hl.reach.get(hexKey(far.hex))).toBe(far.cost);
    expect(hl.path).toHaveLength(far.cost + 1);
    expect(hl.path[0]).toEqual(acting(state).position);
    expect(hl.path.at(-1)).toEqual(far.hex);
    expect(hl.path).toEqual(pathTo(state, far.hex));

    // Hovering somewhere out of reach previews no path.
    const none = computeHighlights(content, state, { kind: "move" }, acting(state).position);
    expect(none.path).toEqual([]);
    expect(pathTo(state, acting(state).position)).toEqual([]);
  });

  it("in attack mode: exactly the enemies the core says can be hit", async () => {
    const fight = await atPlayerTurn();
    const state = fight.store.get().state;
    const hl = computeHighlights(content, state, { kind: "attack" }, null);
    expect(hl.kind).toBe("attack");
    expect(hl.targets.map(hexKey).sort()).toEqual(
      attackTargets(state)
        .map((id) => hexKey(state.units[id]?.position as Hex))
        .sort(),
    );
    expect(hl.reach.size).toBe(0);
  });

  it("nothing once the fight is over", () => {
    const end = fightFor({ seed: 3 }).runToEnd();
    expect(computeHighlights(content, end, { kind: "move" }, null)).toBe(NO_HIGHLIGHTS);
  });
});

describe("action bar", () => {
  it("offers Attack, each loadout skill with its key, and End turn", async () => {
    const fight = await atPlayerTurn();
    const s = fight.store.get();
    const unit = acting(s.state);
    const bar = actionBar(content, { ...s, interactive: true });

    expect(bar.unit).toBe(unit.id);
    expect(bar.buttons.map((b) => b.id)).toEqual(["attack", ...unit.loadout, "end"]);
    expect(bar.buttons.map((b) => b.key)).toEqual([
      "A",
      ...unit.loadout.map((_, i) => String(i + 1)),
      "Space",
    ]);
    expect(buttonForKey(bar, "A")?.id).toBe("attack");
    expect(buttonForKey(bar, "1")?.id).toBe(unit.loadout[0]);
    expect(buttonForKey(bar, "Z")).toBeUndefined();
    expect(buttonForKey(bar, "")).toBeUndefined();
  });

  it("Space ends the turn, and E still does", async () => {
    const fight = await atPlayerTurn();
    const bar = actionBar(content, { ...fight.store.get(), interactive: true });

    expect(buttonForKey(bar, "Space")?.id).toBe("end");
    expect(buttonForKey(bar, "E")?.id).toBe("end");
  });

  it("a blocked skill carries the rules core's reason; a usable one says if nothing is in reach", async () => {
    const fight = await atPlayerTurn();
    const s = fight.store.get();
    const unit = acting(s.state);
    const bar = actionBar(content, { ...s, interactive: true });
    for (const id of unit.loadout) {
      const button = bar.buttons.find((b) => b.id === id);
      expect(button?.blocker).toBe(skillBlocker(content, s.state, id));
      expect(button?.noTarget).toBe(
        button?.blocker === null && skillTargets(content, s.state, id).length === 0,
      );
      expect(button?.cooldownLeft).toBe(unit.cooldowns[id] ?? 0);
    }
    expect(bar.buttons[0]?.blocker).toBe(attackBlocker(s.state));
  });

  it("every action shows what it costs in action points; End turn costs none (D29)", async () => {
    const fight = await atPlayerTurn();
    const s = fight.store.get();
    const unit = acting(s.state);
    const bar = actionBar(content, { ...s, interactive: true });
    expect(bar.buttons.map((b) => b.cost)).toEqual([
      attackCost(unit),
      ...unit.loadout.map((id) => skillSummary(content, unit, id)?.apCost),
      null,
    ]);
    // The basic attack says its price in its details too.
    expect(bar.buttons[0]?.details[0]).toMatch(/^\d+ action points?\.$/);
    // While somebody else acts the prices are still printed: they are the character's, not the turn's.
    const waiting = actionBar(content, { ...s, interactive: false });
    expect(waiting.buttons.map((b) => b.cost)).toEqual(bar.buttons.map((b) => b.cost));
    expect(waiting.buttons.some((b) => b.short)).toBe(false);
  });

  it("what the points left cannot pay for is blocked, with the core's sentence", async () => {
    const fight = await atPlayerTurn();
    const s = fight.store.get();
    const turn = s.state.turn;
    if (!turn) throw new Error("the fight is over");
    const fresh = actionBar(content, { ...s, interactive: true });
    expect(fresh.buttons.some((b) => b.short)).toBe(false);
    expect(canStillAct(fresh)).toBe(true);

    const poor = { ...s.state, turn: { ...turn, actionPoints: 1 } };
    const bar = actionBar(content, { ...s, state: poor, interactive: true });
    for (const button of bar.buttons) {
      if (button.cost === null) continue;
      expect(button.short, button.id).toBe(button.cost > 1);
      if (!button.short) continue;
      expect(button.blocker, button.id).toBe(
        button.kind === "attack" ? attackBlocker(poor) : skillBlocker(content, poor, button.id),
      );
      expect(button.blocker, button.id).toMatch(/action point/);
    }
    expect(bar.buttons.some((b) => b.short)).toBe(true);
    // With nothing left at all, no action is: only End turn stays.
    const broke = { ...s.state, turn: { ...turn, actionPoints: 0 } };
    const none = actionBar(content, { ...s, state: broke, interactive: true });
    expect(canStillAct(none)).toBe(false);
    expect(none.buttons.filter((b) => b.kind !== "end").every((b) => b.short)).toBe(true);
    expect(none.buttons.find((b) => b.kind === "end")?.blocker).toBeNull();
  });

  it("shows the buttons but leaves them dead while the AI or an animation has the floor", async () => {
    const fight = await atPlayerTurn();
    const s = fight.store.get();
    const bar = actionBar(content, { ...s, interactive: false });
    expect(bar.interactive).toBe(false);
    expect(bar.buttons.length).toBeGreaterThan(1);
    expect(bar.buttons.every((b) => b.blocker === null && !b.active && !b.suggested)).toBe(true);
  });

  it("on a companion's turn it still shows the player's own character, with dead buttons", () => {
    const fight = atTurnOf("companion");
    const s = fight.store.get();
    const leader = playerCharacter(s.state);
    if (!leader) throw new Error("the player's character is down");
    // The screen is interactive only for a unit the player commands.
    const bar = actionBar(content, { ...s, interactive: false });

    expect(bar.unit).toBe(leader.id);
    expect(bar.unit).not.toBe(acting(s.state).id);
    expect(bar.interactive).toBe(false);
    expect(bar.buttons.map((b) => b.id)).toEqual(["attack", ...leader.loadout, "end"]);
  });

  it("on an enemy's turn too: a companion's or a monster's skills are never buttons", () => {
    const fight = atTurnOf("enemy");
    const s = fight.store.get();
    const bar = actionBar(content, { ...s, interactive: false });
    expect(bar.unit).toBe(playerCharacter(s.state)?.id);
  });

  it("with the debug switch, a companion's turn shows the companion's actions", () => {
    const fight = atTurnOf("companion", { controlCompanions: true });
    const s = fight.store.get();
    const companion = acting(s.state);
    const bar = actionBar(content, { ...s, interactive: true, controlCompanions: true });
    expect(bar.unit).toBe(companion.id);
    expect(bar.buttons.map((b) => b.id)).toEqual(["attack", ...companion.loadout, "end"]);
    // While its events play, the bar already names it.
    const playing = actionBar(content, { ...s, interactive: false, controlCompanions: true });
    expect(playing.unit).toBe(companion.id);
  });

  it("is empty once the fight is over", () => {
    const fight = fightFor({ seed: 3 });
    fight.runToEnd();
    const s = fight.store.get();
    expect(actionBar(content, { ...s, interactive: false }).buttons).toEqual([]);
  });

  it("suggests End turn only when the unit can neither move nor use anything", async () => {
    const fight = await atPlayerTurn();
    const s = fight.store.get();
    const fresh = actionBar(content, { ...s, interactive: true });
    expect(nothingLeftToDo(fresh)).toBe(false);

    // The same unit with its movement and its action spent.
    const turn = s.state.turn;
    if (!turn) throw new Error("the fight is over");
    const spent = { ...s.state, turn: { ...turn, movementLeft: 0, actionPoints: 0 } };
    const bar = actionBar(content, { ...s, state: spent, interactive: true });
    expect(nothingLeftToDo(bar)).toBe(true);
    expect(bar.buttons.find((b) => b.kind === "end")?.suggested).toBe(true);
    // While the AI or an animation has the floor, nothing is suggested.
    expect(nothingLeftToDo(actionBar(content, { ...s, state: spent, interactive: false }))).toBe(
      false,
    );
  });
});

describe("the prompt under the arena", () => {
  const name = (id: string) => `[${id}]`;

  it("tells the player whose turn it is and what a click does", async () => {
    const fight = await atPlayerTurn();
    const s = fight.store.get();
    const unit = acting(s.state);
    // What is left of the turn first, then what to do with it.
    const left = `${s.state.turn?.actionPoints} action points and ${s.state.turn?.movementLeft} hexes left`;
    expect(hintFor(content, { ...s, name })).toBe(
      `[${unit.id}]: ${left}. Click a blue hex to move, pick an action, or press Space to end the turn.`,
    );
    expect(hintFor(content, { ...s, mode: { kind: "attack" }, name })).toBe(
      `Attack (${attackCost(unit)} action points): click a highlighted enemy. Esc cancels.`,
    );
    expect(hintFor(content, { ...s, auto: true, name })).toMatch(/^Auto is on/);
  });

  it("on a companion's turn, says the companion is acting: the player is not asked for anything", () => {
    const fight = atTurnOf("companion");
    const s = fight.store.get();
    const companion = acting(s.state);
    expect(hintFor(content, { ...s, name })).toBe(`[${companion.id}] (companion) is acting...`);
    expect(turnHeading(companion)).toBe("Companion's turn");
  });

  it("on an enemy's turn, says the enemy is acting", () => {
    const fight = atTurnOf("enemy");
    const s = fight.store.get();
    const enemy = acting(s.state);
    expect(hintFor(content, { ...s, name })).toBe(`[${enemy.id}] (enemy) is acting...`);
    expect(turnHeading(enemy)).toBe("Enemy turn");
  });

  it("on the player's own turn, the heading says so and the prompt offers what to do", () => {
    const fight = atTurnOf("leader");
    const s = fight.store.get();
    const leader = acting(s.state);
    expect(turnHeading(leader)).toBe("Your turn");
    expect(hintFor(content, { ...s, name })).toMatch(
      new RegExp(`^\\[${leader.id}\\]: .*or press Space to end the turn\\.`),
    );
  });

  it("with the debug switch, a companion's turn is the player's to play and the prompt names the companion", () => {
    const fight = atTurnOf("companion", { controlCompanions: true });
    const s = fight.store.get();
    const companion = acting(s.state);
    expect(turnHeading(companion, true)).toBe("Companion's turn: yours to play");
    expect(hintFor(content, { ...s, name })).toMatch(
      new RegExp(`^\\[${companion.id}\\] \\(companion\\): .*or press Space to end the turn\\.`),
    );
    // An enemy's turn reads the same with the switch on.
    const enemy = unitOfPart(s.state, "enemy");
    expect(turnHeading(enemy, true)).toBe("Enemy turn");
  });

  it("with Auto on, says the AI plays the player's character too", () => {
    const fight = atTurnOf("leader");
    expect(hintFor(content, { ...fight.store.get(), auto: true, name })).toBe(
      "Auto is on: the AI plays your character too. Turn it off to take over.",
    );
  });

  it("says nothing once the fight is over, and the heading has no turn to name", () => {
    const fight = fightFor({ seed: 3 });
    fight.runToEnd();
    expect(hintFor(content, { ...fight.store.get(), name })).toBe("");
    expect(turnHeading(undefined)).toBe("Turn");
  });
});
