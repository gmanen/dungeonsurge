/** What to light up on the arena for the current input mode. Pure: only asks core's queries. */
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  attackTargets,
  getUnit,
  hexEquals,
  hexKey,
  reachableHexes,
  skillArea,
  skillTargets,
  type CombatState,
  type Hex,
} from "@dungeonsurge/core";
import { pathTo } from "./rules.ts";

/** What a click on the arena means right now. */
export type UiMode = { kind: "move" } | { kind: "attack" } | { kind: "skill"; skill: string };

export interface Highlights {
  kind: "none" | UiMode["kind"];
  /** Who the action is aimed at ("enemy", "ally", "self", "ground"...): picks the colour. */
  aim: string;
  /** Hexes the unit can walk to, by hex key, with their movement cost. */
  reach: Map<string, number>;
  /** Hexes that can be clicked to attack or to aim the skill. */
  targets: Hex[];
  /** The target the preview is shown for: the hovered one, or the only one there is. */
  focus: Hex | null;
  /** Hexes the action would affect if aimed at `focus`. */
  area: Hex[];
  /** Hexes the unit would walk through to the hovered hex. */
  path: Hex[];
}

export const NO_HIGHLIGHTS: Highlights = {
  kind: "none",
  aim: "",
  reach: new Map(),
  targets: [],
  focus: null,
  area: [],
  path: [],
};

export function computeHighlights(
  content: Content,
  state: CombatState,
  mode: UiMode,
  hover: Hex | null,
): Highlights {
  if (!state.turn) return NO_HIGHLIGHTS;
  const hovered = (hexes: readonly Hex[]): Hex | null =>
    hover && hexes.some((h) => hexEquals(h, hover)) ? hover : null;

  switch (mode.kind) {
    case "move": {
      const reach = new Map(reachableHexes(state).map((r) => [hexKey(r.hex), r.cost]));
      const path = hover && reach.has(hexKey(hover)) ? pathTo(state, hover) : [];
      return { ...NO_HIGHLIGHTS, kind: "move", reach, path };
    }
    case "attack": {
      const targets = attackTargets(state).map((id) => getUnit(state, id).position);
      const focus = hovered(targets);
      return {
        ...NO_HIGHLIGHTS,
        kind: "attack",
        aim: "enemy",
        targets,
        focus,
        area: focus ? [focus] : [],
      };
    }
    case "skill": {
      const targets = skillTargets(content, state, mode.skill);
      const focus = hovered(targets) ?? (targets.length === 1 ? (targets[0] as Hex) : null);
      return {
        ...NO_HIGHLIGHTS,
        kind: "skill",
        aim: indexContent(content).skills.get(mode.skill)?.targeting?.target ?? "",
        targets,
        focus,
        area: focus ? skillArea(content, state, mode.skill, focus) : [],
      };
    }
  }
}
