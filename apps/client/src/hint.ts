/** The one-line prompt under the arena: what the player can do right now. Pure. */
import type { Content } from "@dungeonsurge/content";
import { currentUnit, skillTargets, type CombatState } from "@dungeonsurge/core";
import { skillName } from "./describe.ts";
import type { UiMode } from "./highlights.ts";
import { isPlayerControlled } from "./rules.ts";
import { count } from "./text.ts";

export function hintFor(
  content: Content,
  input: {
    state: CombatState;
    view: CombatState;
    mode: UiMode;
    busy: boolean;
    auto: boolean;
    /** Display name of a unit id. */
    name(id: string): string;
  },
): string {
  const { state, view, mode } = input;
  if (view.winner !== null) return "";

  const shown = view.turn ? view.units[view.turn.unit] : undefined;
  if (input.auto) return "Auto is on: the AI plays your party. Turn it off to take over.";
  if (shown && !isPlayerControlled(shown)) return `${input.name(shown.id)} is acting...`;
  if (input.busy) return "";

  const unit = currentUnit(state);
  if (!unit || !state.turn) return "";
  const who = input.name(unit.id);
  switch (mode.kind) {
    case "move": {
      const left = state.turn.movementLeft;
      const options = [
        left > 0
          ? `click a blue hex to move (${count(left, "hex", "hexes")} left)`
          : "no movement left",
        ...(state.turn.actionsLeft > 0 ? ["pick an action"] : []),
        "or press E to end the turn",
      ];
      return `${who}: ${options.join(", ")}.`;
    }
    case "attack":
      return "Attack: click a highlighted enemy. Esc cancels.";
    case "skill": {
      const single = skillTargets(content, state, mode.skill).length === 1;
      const how = single ? "click the highlighted hex or press Enter" : "click a highlighted hex";
      return `${skillName(content, mode.skill)}: ${how}. Esc cancels.`;
    }
  }
}
