/**
 * What the data says about setups and payoffs (D28): which statuses and
 * terrains a skill brings about, and which statuses its payoff holds on.
 * The rules core and the client read combos through these, so nothing has to
 * name a skill or a status in code.
 */
import { indexContent } from "./lookup.ts";
import type { Content, FollowUpEffect, Skill, SkillEffect } from "./schemas/index.ts";

type AnyEffect = SkillEffect | FollowUpEffect;

/** Every effect of a skill: its own, those that follow a hit, and those of its payoff. */
export function allEffects(skill: Skill): AnyEffect[] {
  const out: AnyEffect[] = [];
  const add = (effects: readonly AnyEffect[] | undefined): void => {
    for (const effect of effects ?? []) {
      out.push(effect);
      if (effect.type === "strike" && "onHit" in effect) add(effect.onHit);
    }
  };
  add(skill.effects);
  add(skill.payoff?.effects);
  return out;
}

const unique = (ids: string[]): string[] => [...new Set(ids)];

/** Ids of the statuses a skill puts on units itself, in the order the data lists them. */
export function statusesApplied(skill: Skill): string[] {
  return unique(allEffects(skill).flatMap((e) => (e.type === "status" ? [e.status] : [])));
}

/** Ids of the terrains a skill leaves on the ground. */
export function terrainsCreated(skill: Skill): string[] {
  return unique(allEffects(skill).flatMap((e) => (e.type === "terrain" ? [e.terrain] : [])));
}

/**
 * Ids of every status using a skill can lead to: the ones it applies, the
 * ones those then put on whoever the bearer strikes (a coated blade), and
 * the ones the terrain it leaves gives to units standing on it.
 */
export function statusesCaused(content: Content, skill: Skill): string[] {
  const index = indexContent(content);
  const out = statusesApplied(skill);
  for (const id of [...out]) {
    for (const rule of index.statuses.get(id)?.rules ?? []) {
      if (rule.type === "coating") out.push(rule.status);
    }
  }
  for (const id of terrainsCreated(skill)) {
    for (const rule of index.terrains.get(id)?.rules ?? []) {
      if (rule.type === "status") out.push(rule.status);
    }
  }
  return unique(out);
}

/** Ids of the statuses a skill's payoff holds on (D28); empty for a skill without a payoff. */
export function payoffStatuses(skill: Skill): string[] {
  return skill.payoff ? [...skill.payoff.statuses] : [];
}

/**
 * True when `skill` sets up a unit that fights with `loadout`: one of the
 * statuses it leads to (`statusesCaused`) is one a skill of that loadout has
 * a payoff on. This is what the trigger condition `leaderExploits` asks about
 * the leader.
 */
export function setsUp(content: Content, skill: Skill, loadout: readonly string[]): boolean {
  const index = indexContent(content);
  const wanted = new Set<string>();
  for (const id of loadout) {
    const other = index.skills.get(id);
    if (other) for (const status of payoffStatuses(other)) wanted.add(status);
  }
  return statusesCaused(content, skill).some((id) => wanted.has(id));
}
