/**
 * Questions about the rules that the client needs and `core` does not answer
 * yet. Each one is built only on core's public queries. They belong in core:
 * move them there when convenient.
 */
import type { Content } from "@dungeonsurge/content";
import {
  attackArc,
  currentUnit,
  hexDistance,
  hexEquals,
  hexLine,
  isPlayerControlled,
  livingUnits,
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
}

/**
 * The weapon strikes the current unit would make by aiming `action` at
 * `target`: who is struck, the chance to hit (`strikeHitChance`) and the
 * expected damage (`strikeEstimate`). Empty when the action strikes nobody.
 *
 * A skill's effects are followed in the order the engine resolves them: a dash
 * first puts the unit next to its target (with the resource the run gives),
 * and the strikes after a first one no longer have the resource a hit spends.
 * Effects that are not weapon strikes (spell damage, statuses) are not
 * estimated here.
 */
export function strikePreviews(
  content: Content,
  state: CombatState,
  action: AimedAction,
  target: Hex,
): StrikePreview[] {
  const unit = currentUnit(state);
  if (!unit) return [];
  const primary = unitAt(state, target);

  const strike = (
    attacker: Unit,
    victim: Unit,
    effect: { multiplier?: number; flankMultiplier?: number; splash?: boolean },
    followUp: boolean,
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
  });

  if (action.kind === "attack") {
    return primary && primary.team !== unit.team ? [strike(unit, primary, {}, false)] : [];
  }

  const summary = skillSummary(content, unit, action.skill);
  if (!summary) return [];
  const area = skillArea(content, state, action.skill, target);
  const inArea = (keep: (u: Unit) => boolean): Unit[] =>
    area.flatMap((h) => {
      const found = unitAt(state, h);
      return found && keep(found) ? [found] : [];
    });

  const out: StrikePreview[] = [];
  const seen = new Set<UnitId>();
  let attacker = unit;

  const visit = (effect: EffectSummary, struck: Unit | undefined): void => {
    if (effect.type === "dash") {
      attacker = afterDash(content, attacker, target, effect.gain);
      return;
    }
    if (effect.type !== "strike") return;
    let victims: Unit[];
    switch (effect.to) {
      case "self":
        victims = [];
        break;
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
    if (effect.limit !== undefined) {
      const distance = (u: Unit): number => hexDistance(attacker.position, u.position);
      victims = victims
        .sort((a, b) => distance(a) - distance(b) || (a.id < b.id ? -1 : 1))
        .slice(0, effect.limit);
    }
    for (const victim of victims) {
      if (seen.has(victim.id)) continue;
      seen.add(victim.id);
      out.push(strike(attacker, victim, effect, struck !== undefined));
      // A hit spends what strikes spend (momentum): the strikes after it have none left.
      attacker = { ...attacker, resources: {} };
      for (const follow of effect.onHit) visit(follow, victim);
    }
  };
  for (const effect of summary.effects) visit(effect, undefined);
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
