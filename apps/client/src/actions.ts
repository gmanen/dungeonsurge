/**
 * What the action bar shows: Attack, one button per loadout skill, End turn,
 * for the unit the player commands. That is their own character, on its turn
 * and while anybody else acts: a companion's rules are not buttons (D26). Only
 * the debug switch "Control companions" puts a companion's actions here, on
 * its turn. Pure: every "can I?" comes from a core query.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  attackCost,
  attackTargets,
  currentUnit,
  reachableHexes,
  skillBlocker,
  skillSummary,
  skillTargets,
  type CombatState,
  type Unit,
} from "@dungeonsurge/core";
import { describeAttack, describeOnHit, skillName } from "./describe.ts";
import type { UiMode } from "./highlights.ts";
import { SPACE } from "./keys.ts";
import { attackBlocker, payoffPreviews, playerCharacter, playerCommands } from "./rules.ts";
import { skillFacts } from "./skillText.ts";
import { actionPoints, percent } from "./text.ts";

export interface ActionButton {
  /** "attack", "end" or a skill id. */
  id: string;
  kind: "attack" | "skill" | "end";
  /** Keyboard shortcut, as printed on the button (see `shortcutOf`). */
  key: string;
  /** Other shortcuts that press it, not printed. */
  otherKeys: string[];
  name: string;
  /** Short facts printed on the button: "5 mana", "range 2". */
  meta: string[];
  /** Action points one use costs (D29); null for End turn, which costs none. */
  cost: number | null;
  /** The unit has fewer action points left than the cost: the price is what stops it. */
  short: boolean;
  /** A target in reach carries the setup the skill pays off on (D28): now is the time. */
  paysOff: boolean;
  /** The unit's own turns before the skill is ready again; 0 when ready. */
  cooldownLeft: number;
  /** Why it cannot be used right now, from the rules core; null when it can. */
  blocker: string | null;
  /** Usable, but there is nothing in reach to aim it at. */
  noTarget: boolean;
  /** The action currently being aimed. */
  active: boolean;
  /** Nothing else is left to do this turn: the button to reach for. */
  suggested: boolean;
  /** Longer text for the detail line. */
  description: string;
  details: string[];
}

export interface ActionBar {
  /** The unit whose actions these are; null when there is none to show. */
  unit: string | null;
  /** False while events play or the AI acts: the buttons are shown but do nothing. */
  interactive: boolean;
  buttons: ActionButton[];
}

export function actionBar(
  content: Content,
  input: {
    state: CombatState;
    view: CombatState;
    mode: UiMode;
    interactive: boolean;
    /** The debug switch: a companion's turn shows the companion's actions. */
    controlCompanions?: boolean;
  },
): ActionBar {
  const { state, view, mode, interactive } = input;
  if (view.winner !== null) return { unit: null, interactive: false, buttons: [] };
  // While events play, describe the unit on screen; its real options come once they are done.
  const acting = (view.turn ? view.units[view.turn.unit] : undefined) ?? null;
  const unit: Unit | null = interactive
    ? currentUnit(state)
    : acting && playerCommands(acting, input.controlCompanions ?? false)
      ? acting
      : // Somebody else's turn: the bar stays the player's own character's.
        playerCharacter(view);
  if (!unit) return { unit: null, interactive: false, buttons: [] };

  const index = indexContent(content);
  const buttons: ActionButton[] = [];

  // What is left to pay with: only known, and only matters, on the unit's own turn.
  const left = interactive ? (state.turn?.actionPoints ?? 0) : Infinity;
  const attackBlock = interactive ? attackBlocker(state) : null;
  const attackPrice = attackCost(unit);
  buttons.push({
    id: "attack",
    kind: "attack",
    key: "A",
    otherKeys: [],
    name: "Attack",
    meta: [`${unit.attack.damage} dmg`, `range ${unit.attack.range}`],
    cost: attackPrice,
    short: attackPrice > left,
    paysOff: false,
    cooldownLeft: 0,
    blocker: attackBlock,
    noTarget: interactive && attackBlock === null && attackTargets(state).length === 0,
    active: interactive && mode.kind === "attack",
    suggested: false,
    description: "Basic attack with the equipped weapon.",
    details: [
      `${actionPoints(attackPrice)}.`,
      describeAttack(content, unit.attack),
      ...unit.onHit.map(
        (effect) => `${percent(effect.chance)} on hit: ${describeOnHit(content, effect.apply)}`,
      ),
    ],
  });

  unit.loadout.forEach((id, i) => {
    const skill = index.skills.get(id);
    const blocker = interactive ? skillBlocker(content, state, id) : null;
    const price = skillSummary(content, unit, id)?.apCost ?? 0;
    const targets = interactive && blocker === null ? skillTargets(content, state, id) : [];
    buttons.push({
      id,
      kind: "skill",
      key: i < 9 ? String(i + 1) : "",
      otherKeys: [],
      name: skillName(content, id),
      meta: skill
        ? [
            ...(skill.cost?.mana ? [`${skill.cost.mana} mana`] : []),
            ...(skill.cooldown ? [`cd ${skill.cooldown}`] : []),
          ]
        : [],
      cost: price,
      short: price > left,
      paysOff:
        skill?.payoff !== undefined &&
        targets.some((target) => payoffPreviews(content, state, id, target).length > 0),
      cooldownLeft: unit.cooldowns[id] ?? 0,
      blocker,
      noTarget: interactive && blocker === null && targets.length === 0,
      active: interactive && mode.kind === "skill" && mode.skill === id,
      suggested: false,
      description: skill?.description ?? "",
      // The numbers the rules core works out for this unit (`skillSummary`).
      details: skill ? [`Level ${unit.skills[id] ?? 0}.`, ...skillFacts(content, unit, id)] : [],
    });
  });

  buttons.push({
    id: "end",
    kind: "end",
    key: SPACE,
    otherKeys: ["E"],
    name: "End turn",
    meta: [],
    cost: null,
    short: false,
    paysOff: false,
    cooldownLeft: 0,
    blocker: null,
    noTarget: false,
    active: false,
    suggested:
      interactive &&
      reachableHexes(state).length === 0 &&
      buttons.every((button) => button.blocker !== null || button.noTarget),
    description: "Pass to the next unit in the turn order.",
    details: [],
  });

  return { unit: unit.id, interactive, buttons };
}

/** True when the unit can neither move nor use anything: all that is left is to end the turn. */
export const nothingLeftToDo = (bar: ActionBar): boolean =>
  bar.buttons.some((button) => button.kind === "end" && button.suggested);

/**
 * True while an attack or a skill could still be paid for and is ready: with
 * nothing in reach, a move may yet bring a target. False when the points left
 * buy nothing more this turn.
 */
export const canStillAct = (bar: ActionBar): boolean =>
  bar.buttons.some((button) => button.kind !== "end" && button.blocker === null);

/** One pip of the action point display. */
export type PointPip =
  /** A point the unit still has. */
  | "left"
  /** A point it still has, and that the action looked at would spend. */
  | "cost"
  /** A point already spent this turn. */
  | "spent"
  /** A point the action looked at needs and the unit does not have. */
  | "lacking";

/**
 * The pips of the action point display (D29), first to last: `left` points
 * out of a `scale` (the most the unit has had this turn), with the ones an
 * action of price `cost` would spend marked, taken from the end of what is
 * left. An action too dear shows what is missing instead.
 */
export function pointPips(left: number, scale: number, cost = 0): PointPip[] {
  const have = Math.max(0, Math.round(left));
  const price = Math.max(0, Math.round(cost));
  const affordable = price <= have;
  const total = Math.max(have, Math.round(scale), affordable ? 0 : price);
  return Array.from({ length: total }, (_, i): PointPip => {
    if (i < have) return affordable && i >= have - price ? "cost" : "left";
    return !affordable && i < price ? "lacking" : "spent";
  });
}

/** The button a shortcut presses, if any: "A", "Space", or a digit for the nth skill. */
export function buttonForKey(bar: ActionBar, shortcut: string): ActionButton | undefined {
  if (shortcut === "") return undefined;
  return bar.buttons.find(
    (button) => button.key === shortcut || button.otherKeys.includes(shortcut),
  );
}
