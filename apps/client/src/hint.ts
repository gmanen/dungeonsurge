/** The one-line prompt under the arena: what the player can do right now. Pure. */
import type { Content } from "@dungeonsurge/content";
import {
  attackCost,
  currentUnit,
  hasStatusFlag,
  hexEquals,
  hexKey,
  skillSummary,
  skillTargets,
  tauntedBy,
  unitAt,
  type CombatState,
  type Command,
  type Hex,
  type Unit,
} from "@dungeonsurge/core";
import { skillName, statusName, terrainName } from "./describe.ts";
import { NO_HIGHLIGHTS, type Highlights, type UiMode } from "./highlights.ts";
import { PART_NAMES, playerCommands, unitPart, type StrikePreview } from "./rules.ts";
import { payoffHint } from "./skillText.ts";
import { actionPoints, count, formatNumber, orList } from "./text.ts";

/** "87% to hit, about 9 damage from behind; then 4 to Giant Rat C". */
export function previewText(
  previews: readonly StrikePreview[],
  name: (id: string) => string,
): string {
  const first = previews[0];
  if (!first) return "";
  const side =
    first.arc === "rear" ? " from behind" : first.arc === "flank" ? " from the flank" : "";
  const chance =
    first.hitChance === null ? "cannot miss" : `${Math.round(first.hitChance * 100)}% to hit`;
  const rest = previews
    .slice(1)
    .map((p) => `${formatNumber(p.damage)} to ${name(p.unit)}`)
    .join(", ");
  return `${chance}, about ${formatNumber(first.damage)} damage${side}${rest ? `; then ${rest}` : ""}`;
}

/**
 * What is left of a turn (D29): "3 action points and 2 hexes left". Action
 * points pay for attacks and skills, hexes are movement; either can run out
 * before the other.
 */
export function turnLeft(points: number, movement: number): string {
  const hexes = count(movement, "hex", "hexes");
  if (points > 0 && movement > 0) return `${actionPoints(points)} and ${hexes} left`;
  if (points > 0) return `${actionPoints(points)} left, no movement`;
  if (movement > 0) return `no action points, ${hexes} left`;
  return "no action points and no movement left";
}

/** "A, B, or C." as one sentence, capitalised: the things a player can do next. */
function choices(options: readonly string[]): string {
  const text =
    options.length <= 1
      ? (options[0] ?? "")
      : `${options.slice(0, -1).join(", ")}, or ${options[options.length - 1]}`;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

/**
 * The heading over the acting unit. The player tells three turns apart: their
 * own character's, a companion's (the AI plays it) and an enemy's.
 */
export function turnHeading(unit: Unit | undefined, controlCompanions = false): string {
  if (!unit) return "Turn";
  switch (unitPart(unit)) {
    case "leader":
      return "Your turn";
    case "companion":
      return controlCompanions ? "Companion's turn: yours to play" : "Companion's turn";
    case "enemy":
      return "Enemy turn";
  }
}

export function hintFor(
  content: Content,
  input: {
    state: CombatState;
    view: CombatState;
    mode: UiMode;
    busy: boolean;
    auto: boolean;
    /** The debug switch: the player commands the companions too. */
    controlCompanions?: boolean;
    /** Display name of a unit id. */
    name(id: string): string;
    /** What is lit on the arena, with the strike preview for the hovered target. */
    highlights?: Highlights;
    hoverHex?: Hex | null;
    /** The unit can neither move nor use anything (see `nothingLeftToDo`). */
    nothingLeft?: boolean;
    /**
     * An attack or a skill can still be paid for and is ready (`canStillAct`).
     * False: the points left buy nothing more this turn. Default true.
     */
    canAct?: boolean;
  },
): string {
  const { state, view, mode } = input;
  if (view.winner !== null) return "";

  const shown = view.turn ? view.units[view.turn.unit] : undefined;
  const control = input.controlCompanions ?? false;
  if (input.auto) return "Auto is on: the AI plays your character too. Turn it off to take over.";
  // Somebody the player does not command: a companion on its rules, or an enemy.
  const someoneElse = (other: Unit): string =>
    `${input.name(other.id)} (${PART_NAMES[unitPart(other)]}) is acting...`;
  if (shown && !playerCommands(shown, control)) return someoneElse(shown);
  if (input.busy) return "";

  const unit = currentUnit(state);
  if (!unit || !state.turn) return "";
  // Never prompt for a unit that is not the player's to play.
  if (!playerCommands(unit, control)) return someoneElse(unit);
  // A companion under the debug switch: say whose orders these are.
  const who =
    unitPart(unit) === "companion"
      ? `${input.name(unit.id)} (${PART_NAMES.companion})`
      : input.name(unit.id);
  const highlights = input.highlights ?? NO_HIGHLIGHTS;
  const hover = input.hoverHex ?? null;
  const focused = highlights.focus ? unitAt(state, highlights.focus) : undefined;
  const preview = previewText(highlights.previews, input.name);

  const attackPrice = `(${actionPoints(attackCost(unit))})`;

  // Aimed at someone in range behind a wall: say so, instead of a plain "no".
  if (highlights.blocked) {
    const behind = unitAt(state, highlights.blocked.to);
    const what = behind ? input.name(behind.id) : "that hex";
    return `${who} has no line of sight to ${what}: a wall is in the way. Move to get a clear shot.${mode.kind === "move" ? "" : " Esc cancels."}`;
  }

  switch (mode.kind) {
    case "move": {
      if (focused && preview) {
        return `Attack ${input.name(focused.id)} ${attackPrice}: ${preview}. Click to attack.`;
      }
      const left = state.turn.movementLeft;
      const cost = hover ? highlights.reach.get(hexKey(hover)) : undefined;
      if (hover && cost !== undefined) {
        const ground = state.arena.terrain[hexKey(hover)];
        const slow = highlights.slow.get(hexKey(hover));
        const why =
          ground && slow !== undefined
            ? ` (${terrainName(content, ground.terrain).toLowerCase()} costs ${slow} to enter)`
            : "";
        return `${who}: click to move here for ${cost} of ${left} movement${why}.`;
      }
      if (input.nothingLeft) return `${who} has nothing left to do: press Space to end the turn.`;

      // What is left of the turn, then what to do with it (D29).
      const points = state.turn.actionPoints;
      const canAct = points > 0 && (input.canAct ?? true);
      const stuck =
        points > 0 && !canAct
          ? `, but nothing to spend the ${points === 1 ? "point" : "points"} on`
          : "";
      const taunter = tauntedBy(state, unit);
      const options = [
        ...(left > 0 ? ["click a blue hex to move"] : []),
        ...(canAct
          ? [
              highlights.attackable.length > 0
                ? "click an enemy in reach to attack"
                : "pick an action",
            ]
          : []),
        "press Space to end the turn",
      ];
      const provoked = taunter ? ` Provoked: can only attack ${input.name(taunter.id)}.` : "";
      return `${who}: ${turnLeft(points, left)}${stuck}. ${choices(options)}${provoked}`;
    }
    case "attack":
      return focused && preview
        ? `Attack ${input.name(focused.id)} ${attackPrice}: ${preview}. Click it${highlights.targets.length === 1 ? " or press Enter" : ""}. Esc cancels.`
        : `Attack ${attackPrice}: click a highlighted enemy. Esc cancels.`;
    case "skill": {
      const single = skillTargets(content, state, mode.skill).length === 1;
      const how = single ? "click the highlighted hex or press Enter" : "click a highlighted hex";
      const name = skillName(content, mode.skill);
      const payoff = payoffNote(content, unit, mode.skill, highlights, focused, input.name);
      return focused && preview
        ? `${name} on ${input.name(focused.id)}: ${preview}.${payoff} ${single ? "Click or press Enter" : "Click to confirm"}. Esc cancels.`
        : `${name}: ${how}.${payoff} Esc cancels.`;
    }
  }
}

/**
 * What the payoff of the skill being aimed (D28) would give, for the prompt:
 * on the target under the pointer when there is one, otherwise on the units
 * ringed in the arena. Says so too when there is none to be had. Empty for a
 * skill without a payoff; otherwise starts with a space.
 */
function payoffNote(
  content: Content,
  unit: Unit,
  skillId: string,
  highlights: Highlights,
  focused: Unit | undefined,
  name: (id: string) => string,
): string {
  const payoff = skillSummary(content, unit, skillId)?.payoff;
  if (!payoff) return "";
  const aimed = highlights.focus !== null;
  const found = aimed ? highlights.payoffs : highlights.payoffUnits;
  const held = [...new Set(found.flatMap((p) => p.statuses))];
  if (held.length > 0) return ` ${payoffHint(content, payoff, held, aimed ? "" : " (ringed)")}`;

  const wanted = orList(payoff.statuses.map((id) => statusName(content, id)));
  if (payoff.on === "self") return ` No payoff: ${name(unit.id)} is not ${wanted}.`;
  if (!aimed) return ` No payoff in reach: nobody is ${wanted}.`;
  // One unit aimed at is named; an area is "nobody in the area".
  return focused && highlights.area.length <= 1
    ? ` No payoff here: ${name(focused.id)} is not ${wanted}.`
    : ` No payoff here: nobody in the area is ${wanted}.`;
}

/**
 * A command can do less than was asked, or end the turn by itself: a walk cut
 * short by what the ground does, a unit stunned or downed on its own turn.
 * The sentence that tells the player so; null when the command did what a
 * player expects. `mover` is the unit that had the turn, `after` the fight
 * once the command has been applied.
 */
export function surpriseNotice(command: Command, mover: Unit, after: CombatState): string | null {
  const now = after.units[mover.id];
  if (!now || command.type === "endTurn") return null;
  const turnLost = after.winner === null && after.turn?.unit !== mover.id;
  const short = command.type === "move" && !hexEquals(now.position, command.to);
  if (!turnLost && !short) return null;
  if (now.downed) return `${mover.name} went down.`;
  if (hasStatusFlag(now, "stun")) return `${mover.name} is stunned: the turn is over.`;
  if (short) return `${mover.name} was stopped before reaching that hex.`;
  return `${mover.name}'s turn is over.`;
}
