/** What to light up on the arena for the current input mode. Pure: only asks core's queries. */
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  attackTargets,
  blockedShot,
  currentUnit,
  getUnit,
  hexEquals,
  hexKey,
  reachableHexes,
  skillArea,
  skillTargets,
  stepCost,
  type CombatState,
  type Hex,
} from "@dungeonsurge/core";
import {
  pathTo,
  payoffPreviews,
  strikePreviews,
  type AimedAction,
  type PayoffPreview,
  type StrikePreview,
} from "./rules.ts";

/** What a click on the arena means right now. */
export type UiMode = { kind: "move" } | { kind: "attack" } | { kind: "skill"; skill: string };

export interface Highlights {
  kind: "none" | UiMode["kind"];
  /** Who the action is aimed at ("enemy", "ally", "self", "ground"...): picks the colour. */
  aim: string;
  /** Hexes the unit can walk to, by hex key, with the movement it takes to get there. */
  reach: Map<string, number>;
  /** Reachable hexes that cost more than 1 movement to step onto (frozen ground), with that cost. */
  slow: Map<string, number>;
  /** Hexes that can be clicked to attack or to aim the skill. */
  targets: Hex[];
  /** In the default mode: enemies in reach of the basic attack. A click on one attacks it. */
  attackable: Hex[];
  /** The target the preview is shown for: the hovered one, or the only one there is. */
  focus: Hex | null;
  /** Hexes the action would affect if aimed at `focus`. */
  area: Hex[];
  /** Hexes the unit would walk through to the hovered hex. */
  path: Hex[];
  /** The action the previews are for; null when nothing is aimed at `focus`. */
  aimed: AimedAction | null;
  /** The weapon strikes `aimed` would make on `focus`: hit chance and expected damage. */
  previews: StrikePreview[];
  /**
   * A skill with a payoff is aimed (D28): the units in its reach that carry
   * the setup it pays off on, whichever target would catch them.
   */
  payoffUnits: PayoffPreview[];
  /** Where that payoff would hold if the skill were used on `focus`. */
  payoffs: PayoffPreview[];
  /**
   * The hovered target is in range but a wall stands in the way: the shot's
   * line from the unit, and the first wall on it. Null when nothing is blocked.
   */
  blocked: BlockedShot | null;
}

/** A shot a wall stops: from the shooter's hex to the target's, and the wall in between. */
export interface BlockedShot {
  from: Hex;
  to: Hex;
  wall: Hex;
}

/** The blocked shot at `to`, if the current unit could reach it with `range` but a wall is in the way. */
export function blockedAt(
  state: CombatState,
  from: Hex,
  to: Hex | null,
  range: number,
): BlockedShot | null {
  if (!to) return null;
  const wall = blockedShot(state, from, to, range);
  return wall ? { from, to, wall } : null;
}

export const NO_HIGHLIGHTS: Highlights = {
  kind: "none",
  aim: "",
  reach: new Map(),
  slow: new Map(),
  targets: [],
  attackable: [],
  focus: null,
  area: [],
  path: [],
  aimed: null,
  previews: [],
  payoffUnits: [],
  payoffs: [],
  blocked: null,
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
  const only = (hexes: readonly Hex[]): Hex | null =>
    hexes.length === 1 ? (hexes[0] as Hex) : null;

  switch (mode.kind) {
    case "move": {
      const reachable = reachableHexes(state);
      const reach = new Map(reachable.map((r) => [hexKey(r.hex), r.cost]));
      const slow = new Map(
        reachable.flatMap((r): Array<[string, number]> => {
          const cost = stepCost(state, r.hex);
          return cost > 1 ? [[hexKey(r.hex), cost]] : [];
        }),
      );
      const path = hover && reach.has(hexKey(hover)) ? pathTo(state, hover) : [];
      const attackable = attackTargets(state).map((id) => getUnit(state, id).position);
      // Hovering an enemy the basic attack reaches previews the attack a click would make.
      const focus = hovered(attackable);
      const aimed: AimedAction | null = focus ? { kind: "attack" } : null;
      return {
        ...NO_HIGHLIGHTS,
        blocked: focus ? null : blockedEnemy(state, hover),
        kind: "move",
        aim: focus ? "enemy" : "",
        reach,
        slow,
        path,
        attackable,
        focus,
        area: focus ? [focus] : [],
        aimed,
        previews: focus && aimed ? strikePreviews(content, state, aimed, focus) : [],
      };
    }
    case "attack": {
      const targets = attackTargets(state).map((id) => getUnit(state, id).position);
      const focus = hovered(targets) ?? only(targets);
      const aimed: AimedAction = { kind: "attack" };
      return {
        ...NO_HIGHLIGHTS,
        blocked: hovered(targets) ? null : blockedEnemy(state, hover),
        kind: "attack",
        aim: "enemy",
        targets,
        focus,
        area: focus ? [focus] : [],
        aimed,
        previews: focus ? strikePreviews(content, state, aimed, focus) : [],
      };
    }
    case "skill": {
      const skill = indexContent(content).skills.get(mode.skill);
      const targets = skillTargets(content, state, mode.skill);
      const focus = hovered(targets) ?? only(targets);
      const aimed: AimedAction = { kind: "skill", skill: mode.skill };
      // Only a skill with a payoff has setups to look for.
      const payoffUnits: PayoffPreview[] = [];
      if (skill?.payoff) {
        for (const target of targets) {
          for (const found of payoffPreviews(content, state, mode.skill, target)) {
            if (!payoffUnits.some((known) => known.unit === found.unit)) payoffUnits.push(found);
          }
        }
      }
      const unit = currentUnit(state);
      const range = skill?.targeting?.target === "self" ? undefined : skill?.targeting?.range;
      return {
        ...NO_HIGHLIGHTS,
        blocked:
          unit && range !== undefined && hover && !hovered(targets)
            ? blockedAt(state, unit.position, hover, range)
            : null,
        kind: "skill",
        aim: skill?.targeting?.target ?? "",
        targets,
        focus,
        area: focus ? skillArea(content, state, mode.skill, focus) : [],
        aimed,
        previews: focus ? strikePreviews(content, state, aimed, focus) : [],
        payoffUnits,
        payoffs: focus && skill?.payoff ? payoffPreviews(content, state, mode.skill, focus) : [],
      };
    }
  }
}

/** An enemy under the pointer that the basic attack would reach but for a wall. */
function blockedEnemy(state: CombatState, hover: Hex | null): BlockedShot | null {
  const unit = currentUnit(state);
  if (!unit || !hover) return null;
  const enemy = Object.values(state.units).find(
    (u) => !u.downed && u.team !== unit.team && hexEquals(u.position, hover),
  );
  return enemy ? blockedAt(state, unit.position, enemy.position, unit.attack.range) : null;
}
