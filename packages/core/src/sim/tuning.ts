/**
 * What-ifs for balancing: the monsters of a fight with a change applied,
 * without editing the data. `simulateFight` and the batches take a
 * `MonsterTuning`; the same seeds then play the changed fight, so two runs
 * can be compared number for number.
 *
 * A what-if says which way a number should move and roughly how far. The
 * change itself is then made in `monsters.json` (action points, CON and level
 * for HP, the attack for damage) and checked by running the simulator again.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import { attackDamage } from "../combat/formulas.ts";
import type { CombatSetup, CombatState, UnitSpec } from "../combat/types.ts";

/** A change tried on every unit of the monsters' side. Absent fields change nothing. */
export interface MonsterTuning {
  /**
   * Added to the action points a monster gets per turn (D29); negative takes
   * some away. A monster never drops below what its attack and each of its
   * skills cost, so it can still do everything it does in the data.
   */
  actionPoints?: number;
  /** Multiplies max HP (1.2 = 20% more), rounded, at least 1. */
  hp?: number;
  /**
   * Multiplies the damage of the monster's weapon before armor (0.8 = 20%
   * less): its basic attack and the skills that strike with it. Damage that
   * does not come from the weapon (poison, burning ground, a spell's own
   * damage) is not changed.
   */
  damage?: number;
}

/** True when the tuning changes something. */
export const tunes = (tuning: MonsterTuning | undefined): tuning is MonsterTuning =>
  tuning !== undefined &&
  ((tuning.actionPoints ?? 0) !== 0 || (tuning.hp ?? 1) !== 1 || (tuning.damage ?? 1) !== 1);

/** The action points a unit would have per turn with `delta` more, never below what it needs to act. */
function tunedActionPoints(content: Content, spec: UnitSpec, delta: number): number {
  const { perTurn, attack } = content.rules.combat.actionPoints;
  const skills = indexContent(content).skills;
  const needed = Math.max(
    spec.attack.ap ?? attack,
    ...spec.loadout.map((id) => skills.get(id)?.cost?.ap ?? 0),
  );
  const own = spec.actionPoints ?? perTurn;
  return Math.max(Math.min(own, needed), Math.round(own + delta));
}

/**
 * The setup of a fight with the monsters' action points and weapon damage
 * changed. HP is not part of a setup: see `tuneCombat`.
 */
export function tuneSetup(
  content: Content,
  setup: CombatSetup,
  tuning: MonsterTuning,
): CombatSetup {
  const delta = tuning.actionPoints ?? 0;
  const damage = tuning.damage ?? 1;
  if (delta === 0 && damage === 1) return setup;
  return {
    ...setup,
    units: setup.units.map((placed) => {
      if (placed.team !== "monsters") return placed;
      const spec: UnitSpec = { ...placed.spec, attack: { ...placed.spec.attack } };
      if (delta !== 0) spec.actionPoints = tunedActionPoints(content, placed.spec, delta);
      if (damage !== 1) {
        // A hit is weapon damage plus what the stat adds: scale the whole hit, not the weapon alone.
        const hit = attackDamage(content, spec.attack, spec.stats);
        const fromStat = attackDamage(content, { ...spec.attack, damage: 0 }, spec.stats);
        spec.attack.damage = hit * damage - fromStat;
      }
      return { ...placed, spec };
    }),
  };
}

/**
 * A fight that has just been created, with the monsters' max HP multiplied.
 * For the state `createCombat` returns, before any command: nobody has been
 * hurt yet, so every monster starts at its new maximum.
 */
export function tuneCombat(state: CombatState, tuning: MonsterTuning): CombatState {
  const factor = tuning.hp ?? 1;
  if (factor === 1) return state;
  const units = Object.fromEntries(
    Object.entries(state.units).map(([id, unit]) => {
      if (unit.team !== "monsters") return [id, unit];
      const maxHp = Math.max(1, Math.round(unit.maxHp * factor));
      return [id, { ...unit, maxHp, hp: maxHp }];
    }),
  );
  return { ...state, units };
}
