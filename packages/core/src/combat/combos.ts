/**
 * Combos in a party (D28): who sets what up, and who gains from it. Read from
 * the data alone: the skills of each loadout, the weapon's on-hit effects,
 * triggers and payoffs. The setup screen shows these before a fight, so the
 * player sees what a change of loadout does to the companions.
 */
import {
  indexContent,
  payoffStatuses,
  setsUp,
  statusesCaused,
  terrainsCreated,
  type Content,
} from "@dungeonsurge/content";
import type { UnitSpec } from "./types.ts";

export interface ComboLink {
  /** What links the two: a status or a terrain, by id. */
  kind: "status" | "terrain";
  id: string;
  /** Who brings it about: index in the party, and the skill (null: the weapon's on-hit effects). */
  from: { member: number; skill: string | null };
  /** Who gains from it, with which skill: a rule that triggers on it, or a payoff. */
  to: { member: number; skill: string; how: "trigger" | "payoff" };
}

export interface RuleNeed {
  /**
   * What a rule waits for: a status on an enemy, a terrain under it, a leader
   * whose loadout pays off on what the rule applies, or a leader who fights at range.
   */
  kind: "status" | "terrain" | "leaderPayoff" | "rangedLeader";
  /** The statuses or terrains, any one of which will do; empty for "rangedLeader". */
  ids: string[];
  /** Whether the party brings it about (for the last two: whether the leader is such a leader). */
  met: boolean;
}

type Party = readonly Pick<UnitSpec, "loadout" | "onHit" | "attack" | "role">[];

interface Source {
  kind: ComboLink["kind"];
  id: string;
  member: number;
  skill: string | null;
}

/** Everything the members of a party can bring about: statuses and terrains, by skill or by weapon. */
function sources(content: Content, party: Party): Source[] {
  const index = indexContent(content);
  const out: Source[] = [];
  const terrainStatuses = (terrain: string): string[] =>
    (index.terrains.get(terrain)?.rules ?? []).flatMap((r) =>
      r.type === "status" ? [r.status] : [],
    );

  party.forEach((unit, member) => {
    for (const id of unit.loadout) {
      const skill = index.skills.get(id);
      if (!skill) continue;
      for (const status of statusesCaused(content, skill)) {
        out.push({ kind: "status", id: status, member, skill: id });
      }
      for (const terrain of terrainsCreated(skill)) {
        out.push({ kind: "terrain", id: terrain, member, skill: id });
      }
    }
    for (const { apply } of unit.onHit) {
      if (apply.type === "status") {
        out.push({ kind: "status", id: apply.status, member, skill: null });
      } else if (apply.type === "terrain") {
        out.push({ kind: "terrain", id: apply.terrain, member, skill: null });
        for (const status of terrainStatuses(apply.terrain)) {
          out.push({ kind: "status", id: status, member, skill: null });
        }
      }
    }
  });
  return out;
}

/**
 * Every combo in the party, in party order of who gains: a rule that triggers
 * on a status or a terrain somebody brings about, and a payoff on a status
 * somebody applies. A skill never links to itself.
 */
export function comboLinks(content: Content, party: Party): ComboLink[] {
  const index = indexContent(content);
  const from = sources(content, party);
  const links: ComboLink[] = [];
  const seen = new Set<string>();
  const link = (kind: ComboLink["kind"], ids: readonly string[], to: ComboLink["to"]): void => {
    for (const source of from) {
      if (source.kind !== kind || !ids.includes(source.id)) continue;
      if (source.member === to.member && source.skill === to.skill) continue;
      const key = [
        kind,
        source.id,
        source.member,
        source.skill,
        to.member,
        to.skill,
        to.how,
      ].join();
      if (seen.has(key)) continue;
      seen.add(key);
      links.push({
        kind,
        id: source.id,
        from: { member: source.member, skill: source.skill },
        to,
      });
    }
  };

  party.forEach((unit, member) => {
    for (const id of unit.loadout) {
      const skill = index.skills.get(id);
      if (!skill) continue;
      for (const condition of skill.trigger ?? []) {
        // A rule about an ally's statuses (a cleanse) waits for the enemy, not for the party.
        if (condition.type === "targetHasStatus" && skill.targeting?.target === "enemy") {
          link("status", condition.statuses, { member, skill: id, how: "trigger" });
        } else if (condition.type === "targetOnTerrain") {
          link("terrain", condition.terrains, { member, skill: id, how: "trigger" });
        }
      }
      link("status", payoffStatuses(skill), { member, skill: id, how: "payoff" });
    }
  });
  return links;
}

/**
 * What the rule `skillId` of party member `member` needs from the rest of the
 * party to ever apply (D28, D30). A rule with every need met is live; one
 * with an unmet need will sit idle with this party. Empty for a rule that
 * depends on nobody.
 */
export function ruleNeeds(
  content: Content,
  party: Party,
  member: number,
  skillId: string,
): RuleNeed[] {
  const skill = indexContent(content).skills.get(skillId);
  if (!skill?.trigger) return [];
  const leader = party.find((unit) => unit.role === "leader");
  const from = sources(content, party).filter((s) => s.member !== member || s.skill !== skillId);
  const brought = (kind: ComboLink["kind"], ids: readonly string[]): boolean =>
    from.some((s) => s.kind === kind && ids.includes(s.id));

  const needs: RuleNeed[] = [];
  for (const condition of skill.trigger) {
    switch (condition.type) {
      case "targetHasStatus":
        if (skill.targeting?.target !== "enemy") break;
        needs.push({
          kind: "status",
          ids: [...condition.statuses],
          met: brought("status", condition.statuses),
        });
        break;
      case "targetOnTerrain":
        needs.push({
          kind: "terrain",
          ids: [...condition.terrains],
          met: brought("terrain", condition.terrains),
        });
        break;
      case "leaderExploits":
        needs.push({
          kind: "leaderPayoff",
          ids: statusesCaused(content, skill),
          met: leader !== undefined && setsUp(content, skill, leader.loadout),
        });
        break;
      case "leaderIsRanged":
        needs.push({
          kind: "rangedLeader",
          ids: [],
          met: leader !== undefined && leader.attack.range >= content.rules.companions.rangedReach,
        });
        break;
      default:
        break;
    }
  }
  return needs;
}
