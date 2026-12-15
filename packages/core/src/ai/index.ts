/**
 * Picks commands for units nobody is controlling: monsters, and characters
 * on autoplay.
 *
 * Monsters play the profile named in `monsters.json`:
 *
 * - rusher: closes in and hits.
 * - kiter: fights at the edge of its reach and steps away from anything that
 *   gets next to it.
 * - ambusher: waits until a target comes within its reach or wanders off
 *   alone, then prefers the wounded, the flanked and a strike from behind.
 * - support: keeps its front line between itself and the enemy, heals and
 *   buffs first, fights when nobody needs anything.
 *
 * Characters have no profile; autoplay gives them one from their build
 * (fighter, skirmisher or healer, see `profiles.ts`).
 *
 * Every unit uses the skills in its loadout. The AI knows no skill, status or
 * terrain by name: it reads what the data says each one does (`skills.ts`)
 * and weighs it with the engine's own estimates (`value.ts`): damage and
 * healing, statuses by their polarity, rules and flags, the ground a skill
 * leaves, job resources gained and spent, and what walking somewhere costs.
 *
 * Fights end: as the rounds go by units care less for their own safety, and
 * late in a fight they stop healing (`atRound` in `profiles.ts`), so a fight
 * cannot turn into an endless chase or into endless mending.
 *
 * Contract: `chooseCommand` is deterministic for a given state (it uses no
 * randomness at all), always returns a command `applyCommand` accepts, and
 * always ends its turn eventually: every command it returns spends movement,
 * spends the action or ends the turn, so a loop of chooseCommand +
 * applyCommand cannot hang.
 */
import type { Content } from "@dungeonsurge/content";
import { applyCommand } from "../combat/engine.ts";
import type { CombatState, Command } from "../combat/types.ts";
import { rankCommands } from "./plan.ts";

export { rankCommands } from "./plan.ts";
export { profileOf, MONSTER_PROFILES, AUTOPLAY_PROFILES, type Profile } from "./profiles.ts";
export {
  readSkill,
  readLoadout,
  skillShape,
  type SkillRead,
  type SkillShape,
  type SkillUse,
} from "./skills.ts";

/**
 * The command the AI takes for the unit whose turn it is.
 *
 * The planner ranks what it would like to do; the first choice the engine
 * accepts is returned. In practice that is the first one: the check is a
 * safety net for rules the planner does not know about yet.
 */
export function chooseCommand(content: Content, state: CombatState): Command {
  for (const command of rankCommands(content, state)) {
    if (command.type === "endTurn" || applyCommand(content, state, command).ok) return command;
  }
  return { type: "endTurn" };
}
