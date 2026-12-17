/**
 * What a click or a skill key aims at, from where the pointer is. Pure: it
 * only asks core's queries (`skillTargets` through `turnView`), and leaves
 * every "may it?" to the engine, which refuses in a sentence.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  distance,
  hexToWorld,
  skillTargets,
  turnView,
  worldToHex,
  type ActionInput,
  type ActionState,
  type Hex,
  type Unit,
  type UnitId,
  type Vec,
} from "@dungeonsurge/core";

export type Act = Exclude<ActionInput["act"], undefined>;

/** An act to send, or why there is none, in words for the player. */
export type Aimed = { act: Act } | { error: string };

/** The point among `points` nearest `aim`; null when there is none. */
export function nearest<T>(items: readonly T[], at: (item: T) => Vec, aim: Vec): T | null {
  let best: T | null = null;
  let bestDistance = Infinity;
  for (const item of items) {
    const d = distance(at(item), aim);
    if (d < bestDistance) {
      best = item;
      bestDistance = d;
    }
  }
  return best;
}

/** Where a unit stands: its body between hex centres, or its hex. */
export function unitPoint(state: ActionState, unit: Unit): Vec {
  return state.bodies[unit.id]?.pos ?? hexToWorld(unit.position);
}

/** The standing enemies of `leader`. */
export function enemiesOf(state: ActionState, leader: Unit): Unit[] {
  return Object.values(state.combat.units).filter((u) => !u.downed && u.team !== leader.team);
}

/** The enemy nearest the pointer: what a left click attacks. */
export function enemyNearest(state: ActionState, leaderId: UnitId, aim: Vec): Unit | null {
  const leader = state.combat.units[leaderId];
  if (!leader) return null;
  return nearest(enemiesOf(state, leader), (u) => unitPoint(state, u), aim);
}

/** A left click: the basic attack on the enemy nearest the pointer. */
export function attackAt(state: ActionState, leaderId: UnitId, aim: Vec): Aimed {
  const target = enemyNearest(state, leaderId, aim);
  if (!target) return { error: "There is no enemy left to attack." };
  return { act: { type: "attack", target: target.id } };
}

/**
 * A skill key: the skill aimed where the pointer is. A skill aimed at a unit
 * goes to the valid unit nearest the pointer; when none is valid right now
 * (out of reach, not ready), to the nearest unit of the right side, so the
 * engine can say why not. A ground skill lands on the hex under the pointer,
 * a skill on oneself on the leader's own hex.
 */
export function skillAt(
  content: Content,
  state: ActionState,
  leaderId: UnitId,
  skillId: string,
  aim: Vec,
): Aimed {
  const leader = state.combat.units[leaderId];
  const skill = indexContent(content).skills.get(skillId);
  if (!leader || !skill?.targeting) return { error: "That skill cannot be used here." };
  const target = skillTarget(content, state, leader, skillId, aim);
  if (!target) {
    const side = skill.targeting.target === "ally" ? "ally" : "enemy";
    return { error: `There is no ${side} to aim ${skill.name} at.` };
  }
  return { act: { type: "skill", skill: skillId, target } };
}

/** The hex `skillAt` aims a skill at, or null when there is nobody to aim it at. */
export function skillTarget(
  content: Content,
  state: ActionState,
  leader: Unit,
  skillId: string,
  aim: Vec,
): Hex | null {
  const targeting = indexContent(content).skills.get(skillId)?.targeting;
  if (!targeting) return null;
  switch (targeting.target) {
    case "self":
      return leader.position;
    case "ground":
      return worldToHex(aim);
    case "enemy":
    case "ally": {
      const valid = skillTargets(content, turnView(content, state, leader.id), skillId);
      const best = nearest(valid, hexToWorld, aim);
      if (best) return best;
      const side = Object.values(state.combat.units).filter(
        (u) => !u.downed && (targeting.target === "ally") === (u.team === leader.team),
      );
      const fallback = nearest(side, (u) => unitPoint(state, u), aim);
      return fallback?.position ?? null;
    }
  }
}
