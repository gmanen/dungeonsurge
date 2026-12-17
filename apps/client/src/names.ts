/** Builds the `Names` the log needs from the game data and the fight as currently shown. */
import { indexContent, skillAttributes, statusesCaused, type Content } from "@dungeonsurge/content";
import { hexKey, leaderFocus, leaderOf, unitAt, type CombatState } from "@dungeonsurge/core";
import { resourceName, skillName, statusName, terrainName } from "./describe.ts";
import { unitLabels } from "./labels.ts";
import type { Names } from "./log.ts";
import { exploitingSkills, unitPart } from "./rules.ts";
import { describeTrigger } from "./skillText.ts";

export function createNames(content: Content, view: CombatState): Names {
  const labels = unitLabels(Object.values(view.units));
  const unit = (id: string): string => labels.get(id)?.name ?? id;
  return {
    unit,
    skill: (id) => skillName(content, id),
    status: (id) => statusName(content, id),
    terrain: (id) => terrainName(content, id),
    resource: (id) => resourceName(content, id),
    unitAt: (hex) => {
      const found = unitAt(view, hex);
      return found ? unit(found.id) : undefined;
    },
    isUnit: (id) => id in view.units,
    mana: (id) => view.units[id]?.mana,
    actionPoints: (id) => (view.turn?.unit === id ? view.turn.actionPoints : undefined),
    hasFlag: (id, flag) =>
      view.units[id]?.statuses.some((s) => (s.flags as string[] | undefined)?.includes(flag)) ??
      false,
    part: (id) => {
      const found = view.units[id];
      return found ? unitPart(found) : undefined;
    },
    reason: (userId, skillId, target) => {
      const user = view.units[userId];
      const skill = indexContent(content).skills.get(skillId);
      if (!user || !skill?.trigger) return undefined;
      // "The target is the leader" alone adds nothing to "uses it on the leader".
      if (skill.trigger.every((condition) => condition.type === "targetIsLeader")) return undefined;
      const aimed = unitAt(view, target);
      const leader = leaderOf(view, user);
      const text = describeTrigger(
        content,
        skill.trigger,
        skillAttributes(content, skill, user.skills),
        {
          // An enemy just named in the sentence is "it"; an ally keeps its name.
          target: aimed && aimed.team === user.team ? unit(aimed.id) : "it",
          leader: leader ? unit(leader.id) : "the leader",
          brief: true,
          // What the rule sets up, and what the leader has to exploit it with (D28).
          setup: statusesCaused(content, skill),
          exploiters: leader
            ? exploitingSkills(content, leader, skill).map((id) => skillName(content, id))
            : [],
          seen: aimed
            ? {
                statuses: aimed.statuses.map((s) => s.status),
                terrain: view.arena.terrain[hexKey(aimed.position)]?.terrain,
              }
            : {},
        },
      );
      return text === "" ? undefined : text;
    },
    attackNote: (attackerId, targetId) => {
      const attacker = view.units[attackerId];
      if (!attacker || unitPart(attacker) !== "companion") return undefined;
      // What a companion does with no rule to apply: it attacks the leader's last target.
      const leader = leaderOf(view, attacker);
      return leader && leaderFocus(view)?.id === targetId
        ? `${unit(leader.id)}'s target`
        : undefined;
    },
    reaction: (skillId) => indexContent(content).skills.get(skillId)?.reaction?.type,
    fallenLeader: () => {
      const leaders = Object.values(view.units).filter((u) => unitPart(u) === "leader");
      const first = leaders[0];
      return first && leaders.every((u) => u.downed) ? unit(first.id) : undefined;
    },
  };
}
