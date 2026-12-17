/**
 * Questions about the rules that the client needs and `core` does not answer
 * yet. Each one is built only on core's public queries. They belong in core:
 * move them there when convenient.
 */
import {
  indexContent,
  payoffStatuses,
  statusesCaused,
  type Content,
  type Skill,
} from "@dungeonsurge/content";
import {
  attackArc,
  currentUnit,
  hexDistance,
  hexEquals,
  hexLine,
  isPlayerControlled,
  livingUnits,
  payoffStatusesHeld,
  resourceMax,
  skillArea,
  skillSummary,
  strikeEstimate,
  strikeHitChance,
  unitAt,
  type Arc,
  type CombatState,
  type EffectSummary,
  type Hex,
  type Unit,
  type UnitId,
} from "@dungeonsurge/core";

// These three started here and now live in core.
export { attackBlocker, isPlayerControlled, pathTo } from "@dungeonsurge/core";

// --- who is who, and who the player commands -----------------------------------

/**
 * What a unit is to the person playing: their own character (the leader), a
 * companion the AI plays for them, or an enemy.
 */
export type UnitPart = "leader" | "companion" | "enemy";

/** A companion on the player's side: its leader is the unit the core lets the player command. */
const isOwnCompanion = (unit: Unit): boolean =>
  unit.role === "companion" && isPlayerControlled({ ...unit, role: "leader" });

export function unitPart(unit: Unit): UnitPart {
  if (isPlayerControlled(unit)) return "leader";
  return isOwnCompanion(unit) ? "companion" : "enemy";
}

/** The part as printed next to a name: "your character", "companion", "enemy". */
export const PART_NAMES: Record<UnitPart, string> = {
  leader: "your character",
  companion: "companion",
  enemy: "enemy",
};

/**
 * True for the units the person at the keyboard gives commands to. The rules
 * core says: their own character only (`isPlayerControlled`, D21). The debug
 * switch "Control companions" adds the companions, as in the first sandbox;
 * the AI then no longer plays them. The core is not told: for it a command is
 * a command, whoever chose it.
 */
export function playerCommands(unit: Unit, controlCompanions: boolean): boolean {
  return isPlayerControlled(unit) || (controlCompanions && isOwnCompanion(unit));
}

/** The player's own character while it stands: the unit whose actions the action bar shows. */
export function playerCharacter(state: CombatState): Unit | null {
  return livingUnits(state).find(isPlayerControlled) ?? null;
}

/** What the player is aiming: the basic attack or a loadout skill. */
export type AimedAction = { kind: "attack" } | { kind: "skill"; skill: string };

/** One weapon strike an aimed action would make, as the rules core estimates it. */
export interface StrikePreview {
  unit: UnitId;
  hex: Hex;
  /** Chance that the strike lands, 0 to 1; null when it cannot miss (a follow-through). */
  hitChance: number | null;
  /** Damage of a normal hit, after the target's armor (`strikeEstimate`). */
  damage: number;
  /** The side of the target the strike comes at. */
  arc: Arc;
  /** Only happens if an earlier strike of the skill hits. */
  followUp: boolean;
  /** The skill's payoff holds on this strike (D28): its extra damage is in `damage`. */
  paysOff: boolean;
}

/**
 * Follows the effects of a skill the current unit aims at `target`, in the
 * order the engine resolves them, and reports each unit an effect applies to
 * (`visit`). A dash first puts the unit next to its target (with the resource
 * the run gives); the strikes after a first one no longer have the resource a
 * hit spends. Effects on the user itself reach nobody else and are left out.
 */
function walkEffects(
  content: Content,
  state: CombatState,
  unit: Unit,
  skillId: string,
  target: Hex,
  visit: (effect: EffectSummary, victim: Unit, attacker: Unit, followUp: boolean) => void,
): void {
  const summary = skillSummary(content, unit, skillId);
  if (!summary) return;
  const primary = unitAt(state, target);
  const area = skillArea(content, state, skillId, target);
  const inArea = (keep: (u: Unit) => boolean): Unit[] =>
    area.flatMap((h) => {
      const found = unitAt(state, h);
      return found && keep(found) ? [found] : [];
    });

  const struckOnce = new Set<UnitId>();
  let attacker = unit;

  const follow = (effect: EffectSummary, struck: Unit | undefined): void => {
    if (effect.type === "dash") {
      attacker = afterDash(content, attacker, target, effect.gain);
      return;
    }
    if (!("to" in effect) || effect.to === "self") return;
    let victims: Unit[];
    switch (effect.to) {
      case "target":
        victims = (struck ?? primary) ? [(struck ?? primary) as Unit] : [];
        break;
      case "enemies":
        victims = inArea((u) => u.team !== unit.team);
        break;
      case "allies":
        victims = inArea((u) => u.team === unit.team && u.id !== unit.id);
        break;
      case "otherEnemies":
        victims = inArea(
          (u) => u.team !== unit.team && u.id !== primary?.id && u.id !== struck?.id,
        );
        break;
    }
    if (effect.type !== "strike") {
      for (const victim of victims) visit(effect, victim, attacker, struck !== undefined);
      return;
    }
    if (effect.limit !== undefined) {
      const distance = (u: Unit): number => hexDistance(attacker.position, u.position);
      victims = victims
        .sort((a, b) => distance(a) - distance(b) || (a.id < b.id ? -1 : 1))
        .slice(0, effect.limit);
    }
    for (const victim of victims) {
      if (struckOnce.has(victim.id)) continue;
      struckOnce.add(victim.id);
      visit(effect, victim, attacker, struck !== undefined);
      // A hit spends what strikes spend (momentum): the strikes after it have none left.
      attacker = { ...attacker, resources: {} };
      for (const next of effect.onHit) follow(next, victim);
    }
  };
  for (const effect of summary.effects) follow(effect, undefined);
}

/**
 * The weapon strikes the current unit would make by aiming `action` at
 * `target`: who is struck, the chance to hit (`strikeHitChance`) and the
 * expected damage (`strikeEstimate`). Empty when the action strikes nobody.
 *
 * A skill's effects are followed in the order the engine resolves them (see
 * `walkEffects`). Where the skill's payoff holds (D28), its extra damage is
 * counted. Effects that are not weapon strikes (spell damage, statuses) are
 * not estimated here.
 */
export function strikePreviews(
  content: Content,
  state: CombatState,
  action: AimedAction,
  target: Hex,
): StrikePreview[] {
  const unit = currentUnit(state);
  if (!unit) return [];

  const strike = (
    attacker: Unit,
    victim: Unit,
    effect: { multiplier?: number; flankMultiplier?: number; splash?: boolean },
    followUp: boolean,
    paysOff: boolean,
  ): StrikePreview => ({
    unit: victim.id,
    hex: victim.position,
    hitChance: effect.splash ? null : strikeHitChance(content, attacker, victim),
    damage: strikeEstimate(content, state, attacker, victim, {
      ...(effect.multiplier !== undefined ? { multiplier: effect.multiplier } : {}),
      ...(effect.flankMultiplier !== undefined ? { flankMultiplier: effect.flankMultiplier } : {}),
    }),
    arc: attackArc(content, attacker.position, victim),
    followUp,
    paysOff,
  });

  if (action.kind === "attack") {
    const primary = unitAt(state, target);
    return primary && primary.team !== unit.team ? [strike(unit, primary, {}, false, false)] : [];
  }

  const skill = indexContent(content).skills.get(action.skill);
  const payoff = skillSummary(content, unit, action.skill)?.payoff;
  const out: StrikePreview[] = [];
  walkEffects(content, state, unit, action.skill, target, (effect, victim, attacker, followUp) => {
    if (effect.type !== "strike") return;
    // Judged on the setups in place when the skill is used, as the engine does.
    const holds =
      skill !== undefined && payoff !== undefined
        ? payoffStatusesHeld(skill, unit, victim).length > 0
        : false;
    const boosted =
      holds && payoff ? { ...effect, multiplier: effect.multiplier * payoff.damage } : effect;
    out.push(strike(attacker, victim, boosted, followUp, holds));
  });
  return out;
}

// --- payoffs (D28) ----------------------------------------------------------------

/** A unit on which an aimed skill's payoff would hold right now. */
export interface PayoffPreview {
  /** The unit that carries the setup: one the skill reaches, or its user. */
  unit: UnitId;
  hex: Hex;
  /** The statuses it holds on (`payoffStatusesHeld`). */
  statuses: string[];
}

/**
 * Where the payoff of `skillId` would hold if the current unit aimed it at
 * `target`: every unit its effects reach that carries one of the payoff's
 * statuses, or the user alone for a payoff on itself. Empty when the skill
 * has no payoff or it holds nowhere. A weapon strike still has to hit for
 * the payoff to count; the preview shows where the setup is.
 */
export function payoffPreviews(
  content: Content,
  state: CombatState,
  skillId: string,
  target: Hex,
): PayoffPreview[] {
  const unit = currentUnit(state);
  const skill = indexContent(content).skills.get(skillId);
  if (!unit || !skill?.payoff) return [];
  if (skill.payoff.on === "self") {
    const statuses = payoffStatusesHeld(skill, unit, undefined);
    return statuses.length > 0 ? [{ unit: unit.id, hex: unit.position, statuses }] : [];
  }
  const out: PayoffPreview[] = [];
  walkEffects(content, state, unit, skillId, target, (_effect, victim) => {
    if (out.some((found) => found.unit === victim.id)) return;
    const statuses = payoffStatusesHeld(skill, unit, victim);
    if (statuses.length > 0) out.push({ unit: victim.id, hex: victim.position, statuses });
  });
  return out;
}

/**
 * The skills of `leader`'s loadout with a payoff on a status `skill` leads to
 * (`statusesCaused`): what the trigger condition `leaderExploits` is about,
 * by name. Skill ids, in loadout order.
 */
export function exploitingSkills(
  content: Content,
  leader: Pick<Unit, "loadout">,
  skill: Skill,
): string[] {
  const skills = indexContent(content).skills;
  const caused = statusesCaused(content, skill);
  return leader.loadout.filter((id) => {
    const other = skills.get(id);
    return other !== undefined && payoffStatuses(other).some((s) => caused.includes(s));
  });
}

/** Whom the effects of a skill can reach, as seen from its user. */
function payoffSides(skill: Skill): Set<"self" | "ally" | "enemy"> {
  const sides = new Set<"self" | "ally" | "enemy">();
  if (skill.payoff?.on === "self") return sides.add("self");
  const aim = skill.targeting?.target;
  type Reaching = { type: string; to?: string | undefined; onHit?: unknown };
  const add = (effects: readonly Reaching[]): void => {
    for (const effect of effects) {
      if (effect.type === "terrain" || effect.type === "dash") continue;
      if (effect.type === "gainResource" || effect.type === "spendResource") continue;
      const to = effect.to ?? "target";
      if (to === "enemies" || to === "otherEnemies") sides.add("enemy");
      else if (to === "allies") sides.add("ally");
      else if (to === "target") {
        if (aim === "enemy") sides.add("enemy");
        else if (aim === "ally") sides.add("ally");
        else if (aim === "self") sides.add("self");
        else sides.add("enemy").add("ally");
      }
      if (Array.isArray(effect.onHit)) add(effect.onHit as Reaching[]);
    }
  };
  add(skill.effects ?? []);
  return sides;
}

/**
 * The statuses on `unit` that a skill in `leader`'s loadout pays off on
 * (D28), each with those skills: what the unit cards flag as a setup the
 * player can exploit. Only skills that can reach the unit count: one aimed
 * at enemies does not flag an ally's status.
 */
export function exploitableStatuses(
  content: Content,
  leader: Unit,
  unit: Unit,
): Map<string, string[]> {
  const skills = indexContent(content).skills;
  const side = unit.id === leader.id ? "self" : unit.team === leader.team ? "ally" : "enemy";
  const out = new Map<string, string[]>();
  for (const id of leader.loadout) {
    const skill = skills.get(id);
    if (!skill?.payoff || !payoffSides(skill).has(side)) continue;
    for (const status of payoffStatusesHeld(skill, unit, unit)) {
      out.set(status, [...(out.get(status) ?? []), id]);
    }
  }
  return out;
}

/** The unit as it will stand after a dash at `target`: next to it, with the resource the run gives. */
function afterDash(
  content: Content,
  unit: Unit,
  target: Hex,
  gain: { resource: string; perHex: number } | undefined,
): Unit {
  const path = hexLine(unit.position, target).slice(0, -1);
  const landing = path[path.length - 1];
  if (!landing || hexEquals(landing, unit.position)) return unit;
  const resources = { ...unit.resources };
  if (gain) {
    const held = resources[gain.resource] ?? 0;
    const max = resourceMax(content, unit, gain.resource);
    resources[gain.resource] = Math.max(
      held,
      Math.min(max, held + (path.length - 1) * gain.perHex),
    );
  }
  return { ...unit, position: landing, resources };
}
