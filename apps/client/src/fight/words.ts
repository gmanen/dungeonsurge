/** What a fight says about itself in words. Pure. */
import type { Content } from "@dungeonsurge/content";
import { moveOf, type CombatState, type UnitId } from "@dungeonsurge/core";
import { skillName } from "../describe.ts";

/** What a companion is doing, in a few words, for its card. */
/** Who opened an enemy for the player, and what pays off on it. `key`: the number of the skill; without one it is the weapon's heavy attack. */
export const openingText = (by: string, on: string, move: string, key?: number): string =>
  key === undefined
    ? `${by} opened ${on} for you: hold the attack (${move})`
    : `${by} opened ${on} for you: ${move} (${key})`;

export function doing(
  content: Content,
  s: CombatState,
  id: UnitId,
  name: (id: UnitId) => string,
): string {
  const body = s.bodies[id];
  const unit = s.units[id];
  if (!body || !unit) return "";
  if (unit.downed) return "Down";
  if (body.move) {
    const move = moveOf(content, unit, body.move.id);
    if (move.brace) return "Holding the shield";
    if (move.long && !body.move.struck) return `Casting ${move.name}`;
  }
  const { plan } = body;
  if (!plan) return "Looking around";
  switch (plan.kind) {
    case "fight":
      return `Fighting ${name(plan.on)}`;
    case "support":
      return `Helping ${name(plan.on)}`;
    case "cover":
      return `Guarding ${name(plan.on)}`;
    case "help":
      return `${skillName(content, plan.skill ?? "")} for ${name(plan.on)}`;
    case "shelter":
      return "Raising the shield";
    case "regroup":
      return `Getting behind ${name(plan.on)}`;
    case "evade":
      return "Getting clear";
    case "cast":
      return "Preparing a spell";
    case "follow":
      return "Catching up with you";
    case "withdraw":
      return "Falling back to you";
  }
}

/** The controls: the key, and what it does. */
export const controls = (walkKeys: string): Array<[string, string]> => [
  [walkKeys, "Move"],
  ["Mouse", "Aim"],
  ["Left click", "Attack. Three in a row make a combo"],
  ["Hold left click", "Heavy attack"],
  ["Right click or F", "Your weapon's special attack"],
  ["1 to 5", "Skills, towards the pointer"],
  ["Space", "Dodge the way you move. Blows pass through you"],
  ["Hold Space", "Sprint, outside a fight. In a hurry nobody notices what is hidden"],
  ["Esc or P", "Pause"],
];

/** The same with fingers on a screen. */
export const TOUCH_CONTROLS: ReadonlyArray<readonly [string, string]> = [
  ["The stick", "Walk"],
  ["Tap the ground", "Walk there, outside a fight"],
  ["Strike", "Tap it to attack the nearest enemy, hold it for a heavy attack"],
  ["The button above Strike", "Your weapon's special attack"],
  ["Tap a place", "Attack towards it in a fight. Hold it for a heavy attack"],
  ["Tap a skill", "Use it on the nearest enemy, or where you just touched"],
  ["Dodge", "The way you walk. Blows pass through you"],
  ["Sprint", "Hold it outside a fight. In a hurry nobody notices what is hidden"],
];

/** "0:42" for the fight's clock. */
export const clockText = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** "42 s", "1 min 5 s": how long a fight lasted. */
export function durationText(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  if (minutes === 0) return `${rest} s`;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}
