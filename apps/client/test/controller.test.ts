import { describe, expect, it } from "vitest";
import {
  attackTargets,
  currentUnit,
  hexKey,
  reachableHexes,
  skillBlocker,
  skillTargets,
  type CombatState,
  type Command,
  type Hex,
} from "@dungeonsurge/core";
import { actionBar, buttonForKey, nothingLeftToDo } from "../src/actions.ts";
import { createFight, type Fight, type FightDeps } from "../src/fight/controller.ts";
import { inspectedUnit, type Animator } from "../src/fight/state.ts";
import { computeHighlights, NO_HIGHLIGHTS } from "../src/highlights.ts";
import { hintFor } from "../src/hint.ts";
import { attackBlocker, isPlayerControlled, pathTo } from "../src/rules.ts";
import { createStore } from "../src/store.ts";
import { AUTO_ROUND_CAP } from "../src/timing.ts";
import { content, firstChoice } from "./helpers.ts";

/** A fight whose pauses take no time, so a test can wait for it to come to rest. */
function fightFor(
  options: {
    seed?: number;
    auto?: boolean;
    animator?: Animator;
    choose?: FightDeps["choose"];
    autoRoundCap?: number;
  } = {},
): Fight {
  return createFight(
    {
      content,
      wait: () => Promise.resolve(),
      ...(options.animator ? { animator: options.animator } : {}),
      ...(options.choose ? { choose: options.choose } : {}),
      ...(options.autoRoundCap !== undefined ? { autoRoundCap: options.autoRoundCap } : {}),
    },
    { choice: firstChoice(options.seed ?? 7), auto: options.auto ?? false },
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
    expect(s.log).toHaveLength(fight.events().length);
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

  it("shows the buttons but leaves them dead while the AI or an animation has the floor", async () => {
    const fight = await atPlayerTurn();
    const s = fight.store.get();
    const bar = actionBar(content, { ...s, interactive: false });
    expect(bar.interactive).toBe(false);
    expect(bar.buttons.length).toBeGreaterThan(1);
    expect(bar.buttons.every((b) => b.blocker === null && !b.active && !b.suggested)).toBe(true);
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
    const spent = { ...s.state, turn: { ...turn, movementLeft: 0, actionsLeft: 0 } };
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
    expect(hintFor(content, { ...s, name })).toContain(`[${unit.id}]: click a blue hex to move`);
    expect(hintFor(content, { ...s, mode: { kind: "attack" }, name })).toMatch(/^Attack: click/);
    expect(hintFor(content, { ...s, auto: true, name })).toMatch(/^Auto is on/);
  });

  it("says who is acting during a turn that is not the player's, and nothing once the fight is over", () => {
    const fight = fightFor({ seed: 3 });
    const playersTurn = () => {
      const unit = currentUnit(fight.store.get().state);
      return unit !== null && isPlayerControlled(unit);
    };
    // Up to the player's turn, then on to whoever acts after it: a companion or a monster.
    for (let i = 0; i < 200 && !playersTurn(); i++) fight.step();
    for (let i = 0; i < 200 && playersTurn(); i++) fight.step();
    const s = fight.store.get();
    const other = acting(s.state);
    expect(isPlayerControlled(other)).toBe(false);
    expect(hintFor(content, { ...s, name })).toBe(`[${other.id}] is acting...`);

    fight.runToEnd();
    expect(hintFor(content, { ...fight.store.get(), name })).toBe("");
  });
});
