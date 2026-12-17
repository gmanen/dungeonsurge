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
 * (fighter, skirmisher or healer, see `profiles.ts`). That is how the
 * player's own character plays on autoplay (the leader, D21).
 *
 * Companions play by their rules (`companion.ts`, D23, D30): the skills of
 * their loadout in order, for as long as they have the action points, then
 * basic attacks on the enemy their leader attacked last, then a walk back to
 * the leader, and never in its way. The profile of their build still says
 * how careful they are.
 *
 * Every unit uses the skills in its loadout. The AI knows no skill, status or
 * terrain by name: it reads what the data says each one does (`skills.ts`)
 * and weighs it with the engine's own estimates (`value.ts`): damage and
 * healing, statuses by their polarity, rules and flags, the ground a skill
 * leaves, job resources gained and spent, setups and what pays off on them
 * (D28), and what walking somewhere costs.
 *
 * A turn is movement plus action points (D29). The AI is asked for one
 * command at a time and remembers nothing in between: each time it looks for
 * the best way to spend what is left of the turn (`turn.ts`: which actions,
 * in which order, from where) and takes the first step of it.
 *
 * Fights end: as the rounds go by units care less for their own safety, and
 * late in a fight they stop healing (`atRound` in `profiles.ts`), so a fight
 * cannot turn into an endless chase or into endless mending.
 *
 * Contract: `chooseCommand` is deterministic for a given state (it uses no
 * randomness at all), never changes the state, always returns a command
 * `applyCommand` accepts, and always ends its turn eventually: every command
 * it returns spends movement, spends action points or ends the turn, so a
 * loop of chooseCommand + applyCommand cannot hang. (A skill whose payoff
 * gives its action points back has a cooldown: the data is checked for it.)
 */
import type { Content } from "@dungeonsurge/content";
import { applyCommand } from "../combat/engine.ts";
import type { CombatState, Command } from "../combat/types.ts";
import { companionCommands } from "./companion.ts";
import { planCommands } from "./plan.ts";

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
 * The commands the AI would take for the unit whose turn it is, best first:
 * at most `limit` of them, then `endTurn`. A companion with a standing leader
 * plays by its rules; everybody else is played by the general planner.
 */
export function rankCommands(content: Content, state: CombatState, limit = 6): Command[] {
  return companionCommands(content, state, limit) ?? planCommands(content, state, limit);
}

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
