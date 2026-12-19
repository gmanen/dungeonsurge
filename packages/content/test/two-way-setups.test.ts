/**
 * Setups in both directions (D28) in the real data, read as a player would.
 * The player opens for the companions (companion-data.test.ts); here the
 * companions open for the player: their setup rules put a status on an enemy
 * or on the leader, and skills of the player's pay off on it.
 *
 * Like the companion checks, these are about the content, not the schema: a
 * setup nobody can exploit, a payoff nobody can set up or a companion job
 * with nothing to offer one of the player's jobs is valid JSON and dead data.
 */
import { describe, expect, it } from "vitest";
import {
  buildHolder,
  companionJobs,
  indexContent,
  isCompanionJob,
  loadContent,
  payoffStatuses,
  setsUp,
  statusesApplied,
  type CharacterBuild,
  type Content,
  type Job,
  type Skill,
  type TriggerCondition,
} from "../src/index.ts";
import { cloneRaw } from "./helpers.ts";

const content = loadContent();
const index = indexContent(content);

const has = (skill: Skill, type: TriggerCondition["type"]): boolean =>
  (skill.trigger ?? []).some((condition) => condition.type === type);

/** A setup rule: a companion's active skill that waits for a leader who can exploit it. */
const isSetup = (skill: Skill): boolean => skill.kind === "active" && has(skill, "leaderExploits");

const firstJobsOf = (c: Content): Job[] => c.jobs.filter((j) => !isCompanionJob(j) && j.tier === 1);
const setupsOf = (c: Content, job: Job): Skill[] =>
  c.skills.filter((s) => s.job === job.id && isSetup(s));
const payoffSkillsOf = (c: Content, job: Job): Skill[] =>
  c.skills.filter((s) => s.job === job.id && s.payoff !== undefined);

const companions = companionJobs(content);
const firstJobs = firstJobsOf(content);
const playerSkills = content.skills.filter((s) => {
  const job = content.jobs.find((j) => j.id === s.job);
  return job !== undefined && !isCompanionJob(job);
});
const withPayoff = content.skills.filter((s) => s.payoff !== undefined);
const setups = companions.flatMap((job) => setupsOf(content, job));
const statusOf = (id: string) => index.statuses.get(id);
const names = (ids: readonly string[]): string =>
  ids.map((id) => statusOf(id)?.name ?? id).join(", ");

const companionPresets = content.presets.filter((p) => buildHolder(content, p) === "companion");
const playerPresets = content.presets.filter((p) => buildHolder(content, p) === "player");
const preset = (id: string): CharacterBuild => {
  const build = index.presets.get(id);
  if (!build) throw new Error(`no preset "${id}"`);
  return build;
};
const loadoutSkills = (build: CharacterBuild): Skill[] =>
  build.loadout.flatMap((id) => index.skills.get(id) ?? []);

/** A changed copy of the real data, to prove that a check notices broken data. */
function changed(mutate: (data: Record<string, any>) => void): Content {
  const data = cloneRaw();
  mutate(data);
  return data as unknown as Content;
}

/** Every pair of a companion job and a first job with no setup the second can exploit. */
function uncovered(c: Content): string[] {
  const out: string[] = [];
  for (const companion of companionJobs(c)) {
    for (const job of firstJobsOf(c)) {
      const payoffs = payoffSkillsOf(c, job).map((s) => s.id);
      if (!setupsOf(c, companion).some((setup) => setsUp(c, setup, payoffs))) {
        out.push(`the ${companion.name} sets up nothing a ${job.name} can exploit`);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------

describe("the statuses of two-way combos (D28)", () => {
  it("Marked does nothing by itself: it is there for payoffs to read", () => {
    const marked = statusOf("marked");
    expect(marked?.polarity).toBe("debuff");
    expect(marked?.rules).toBeUndefined();
    expect(marked?.flags).toBeUndefined();
  });

  it("an Exposed unit takes more damage", () => {
    const exposed = statusOf("exposed");
    expect(exposed?.polarity).toBe("debuff");
    expect(exposed?.rules).toEqual([{ type: "damageTaken", perPotency: 1 }]);
  });

  it("an Inspired unit has more action points (D29)", () => {
    const inspired = statusOf("inspired");
    expect(inspired?.polarity).toBe("buff");
    expect(inspired?.rules).toEqual([{ type: "actionPoints", perPotency: 1 }]);
  });

  it("few statuses to learn: payoffs read debuffs on the target or buffs on the user, at most ten statuses in all", () => {
    const read = new Set<string>();
    for (const skill of withPayoff) {
      const wanted = skill.payoff?.on === "self" ? "buff" : "debuff";
      for (const id of payoffStatuses(skill)) {
        expect(statusOf(id)?.polarity, `${skill.id} pays off on ${id}`).toBe(wanted);
        read.add(id);
      }
    }
    expect(read.size, names([...read])).toBeLessThanOrEqual(10);
  });
});

describe("payoffs on the player's skills (D28)", () => {
  it("only the player's skills have a payoff: companions gain from a setup through their rules", () => {
    expect(withPayoff.length).toBeGreaterThan(0);
    for (const skill of withPayoff) {
      expect(playerSkills.includes(skill), `${skill.id} is not a skill of the player's`).toBe(true);
    }
  });

  it.each(firstJobs.map((j) => [j.name, j] as const))(
    "a %s has at least two skills with a payoff, and they do not all give the same thing",
    (_name, job) => {
      const skills = payoffSkillsOf(content, job);
      expect(skills.length, skills.map((s) => s.id).join(", ")).toBeGreaterThanOrEqual(2);
      const gives = new Set(
        skills.flatMap((s) => [
          ...(s.payoff?.damage !== undefined ? ["damage"] : []),
          ...(s.payoff?.effects !== undefined ? ["effect"] : []),
          ...(s.payoff?.refund !== undefined ? ["action points"] : []),
        ]),
      );
      expect(gives.size, [...gives].join(", ")).toBeGreaterThanOrEqual(2);
    },
  );

  it("across the jobs, payoffs give damage, an extra effect or action points back; some use the setup up, most do not", () => {
    expect(withPayoff.some((s) => s.payoff?.damage !== undefined)).toBe(true);
    expect(withPayoff.some((s) => s.payoff?.effects !== undefined)).toBe(true);
    expect(withPayoff.some((s) => s.payoff?.refund !== undefined)).toBe(true);
    const consuming = withPayoff.filter((s) => s.payoff?.consumes === true);
    expect(consuming.length).toBeGreaterThan(0);
    expect(consuming.length).toBeLessThan(withPayoff.length / 2);
  });

  it("a skill with a payoff says so in its description, in a sentence that starts with Payoff:", () => {
    for (const skill of content.skills) {
      const says = /(^|\. )Payoff: .+\.$/.test(skill.description);
      expect(says, skill.id).toBe(skill.payoff !== undefined);
    }
  });

  it("a payoff's numbers are the same at every level, so its sentence stays true", () => {
    for (const skill of withPayoff) {
      for (const name of [skill.payoff?.damage, skill.payoff?.refund]) {
        if (name === undefined) continue;
        expect(skill.attributes[name]?.perLevel, `${skill.id} / ${name}`).toBe(0);
      }
    }
  });

  it("a damage payoff is a real bonus, and none gives back as many action points as its skill costs", () => {
    for (const skill of withPayoff) {
      const { damage, refund } = skill.payoff ?? {};
      if (damage !== undefined) {
        expect(skill.attributes[damage]?.base, skill.id).toBeGreaterThan(1);
      }
      if (refund !== undefined) {
        expect(skill.attributes[refund]?.base, skill.id).toBeGreaterThanOrEqual(1);
        expect(skill.attributes[refund]?.base, skill.id).toBeLessThan(skill.cost?.ap ?? 0);
      }
    }
  });

  it("being Inspired is never used up by a payoff: the action points it gave would go with it", () => {
    for (const skill of withPayoff) {
      if (skill.payoff?.consumes !== true) continue;
      for (const id of payoffStatuses(skill)) {
        const givesPoints = statusOf(id)?.rules?.some((rule) => rule.type === "actionPoints");
        expect(givesPoints ?? false, `${skill.id} uses up ${id}`).toBe(false);
      }
    }
  });

  it.each(firstJobs.map((j) => [j.name, j] as const))(
    "a %s has a heavy skill: one that costs 5 action points or more (D29)",
    (_name, job) => {
      const heavy = content.skills.filter((s) => s.job === job.id && (s.cost?.ap ?? 0) >= 5);
      expect(heavy.length).toBeGreaterThanOrEqual(1);
    },
  );

  it("no payoff is dead: each waits for at least one status that a companion's setup rule gives", () => {
    const given = new Set(setups.flatMap(statusesApplied));
    for (const skill of withPayoff) {
      expect(
        payoffStatuses(skill).some((id) => given.has(id)),
        `no companion sets up ${skill.name}`,
      ).toBe(true);
    }
  });
});

describe("setup rules of the companions (D28)", () => {
  it.each(companions.map((j) => [j.name, j] as const))(
    "the %s has two setup rules, for two different statuses",
    (_name, job) => {
      const rules = setupsOf(content, job);
      expect(rules.map((s) => s.id)).toHaveLength(2);
      expect(new Set(rules.flatMap(statusesApplied)).size).toBe(2);
    },
  );

  it("a setup is cheap and nothing but a setup: 1 or 2 action points, a cooldown, and a status on one unit", () => {
    expect(setups.length).toBeGreaterThan(0);
    for (const rule of setups) {
      expect(rule.cost?.ap, rule.id).toBeLessThanOrEqual(2);
      expect(rule.cooldown ?? 0, `${rule.id} has no cooldown`).toBeGreaterThanOrEqual(2);
      expect(rule.targeting?.area.shape, rule.id).toBe("single");
      expect(
        rule.effects?.map((effect) => effect.type),
        rule.id,
      ).toEqual(["status"]);
    }
  });

  it("a setup rule reads as a whole: the leader can exploit it and the target does not have the status yet", () => {
    for (const rule of setups) {
      const given = statusesApplied(rule);
      const lacks = (rule.trigger ?? []).flatMap((c) =>
        c.type === "targetLacksStatus" ? c.statuses : [],
      );
      expect(lacks, `${rule.id} can be laid twice`).toEqual(expect.arrayContaining(given));
      const buff = given.every((id) => statusOf(id)?.polarity === "buff");
      if (buff) {
        // A buff is for the leader.
        expect(rule.targeting?.target, rule.id).toBe("ally");
        expect(has(rule, "targetIsLeader"), rule.id).toBe(true);
      } else {
        // A debuff goes on an enemy. Which one is the companion's choice: the enemy the
        // leader fights first, then one the leader can get at, and the rule says so.
        expect(rule.targeting?.target, rule.id).toBe("enemy");
        expect(rule.description, rule.id).toMatch(/The enemy the leader fights comes first/);
      }
      expect(rule.description, rule.id).toMatch(/^When the leader has a skill that pays off /);
    }
  });

  it("a debuff laid for the leader lasts at least 2 turns at every level: 1 would be gone before the leader acts", () => {
    for (const rule of setups) {
      for (const effect of rule.effects ?? []) {
        if (effect.type !== "status" || statusOf(effect.status)?.polarity !== "debuff") continue;
        const turns = rule.attributes[effect.turns];
        expect(turns?.base, rule.id).toBeGreaterThanOrEqual(2);
        expect(turns?.perLevel, rule.id).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("no setup is dead: a skill of the player's pays off on the status it gives", () => {
    const paid = new Set(playerSkills.flatMap(payoffStatuses));
    for (const rule of setups) {
      for (const id of statusesApplied(rule)) {
        expect(paid.has(id), `${rule.id}: nobody pays off on ${id}`).toBe(true);
      }
    }
  });

  it("a companion job never sets up its own follow-ups: what it gives is for the leader, or for another job's rules", () => {
    for (const job of companions) {
      const awaited = new Set(
        content.skills
          .filter((s) => s.job === job.id && s.targeting?.target === "enemy")
          .flatMap((s) =>
            (s.trigger ?? []).flatMap((c) => (c.type === "targetHasStatus" ? c.statuses : [])),
          ),
      );
      for (const rule of setupsOf(content, job)) {
        for (const id of statusesApplied(rule)) {
          expect(awaited.has(id), `${rule.id} serves the ${job.name}'s own rules`).toBe(false);
        }
      }
    }
  });
});

describe("every pairing works (D28)", () => {
  const pairs = companions.flatMap((companion) =>
    firstJobs.map((job) => [companion.name, job.name, companion, job] as const),
  );

  it.each(pairs)(
    "the %s has a setup that a %s can exploit with a skill of its own job",
    (_companionName, _jobName, companion, job) => {
      const matches = setupsOf(content, companion).flatMap((setup) =>
        payoffSkillsOf(content, job)
          .filter((skill) => setsUp(content, setup, [skill.id]))
          .map((skill) => `${setup.id} > ${skill.id}`),
      );
      expect(matches.length, matches.join(", ")).toBeGreaterThanOrEqual(1);
    },
  );

  it("the check notices a pairing that stops working", () => {
    expect(uncovered(content)).toEqual([]);
    for (const [, , companion, job] of pairs) {
      // Take away every payoff of the job that this companion job's setups reach.
      const given = new Set(setupsOf(content, companion).flatMap(statusesApplied));
      const broken = changed((data) => {
        for (const skill of data.skills) {
          if (skill.job !== job.id || !skill.payoff) continue;
          if (skill.payoff.statuses.some((id: string) => given.has(id))) delete skill.payoff;
        }
      });
      expect(uncovered(broken)).toContain(
        `the ${companion.name} sets up nothing a ${job.name} can exploit`,
      );
    }
  });

  it("a second job keeps the payoffs of the job before it, and the Knight's own Cleave has one too", () => {
    const cleave = index.skills.get("cleave");
    expect(cleave?.evolves).toBe("swipe");
    expect(payoffStatuses(cleave!)).toEqual(payoffStatuses(index.skills.get("swipe")!));
  });
});

describe("presets and parties show combos in both directions (D28, D30)", () => {
  it("every preset companion has learned both setup rules of its job and lists them among its rules", () => {
    for (const build of companionPresets) {
      const job = content.jobs.find((j) => j.id === build.jobs[0])!;
      for (const rule of setupsOf(content, job)) {
        expect(build.skills[rule.id] ?? 0, `${build.id} / ${rule.id}`).toBeGreaterThanOrEqual(1);
        expect(build.loadout, `${build.id} / ${rule.id}`).toContain(rule.id);
      }
    }
  });

  it("every preset character of the player's fights with at least one payoff skill, within the loadout limit", () => {
    for (const build of playerPresets) {
      expect(build.loadout.length, build.id).toBeLessThanOrEqual(content.rules.loadoutLimit);
      const payoffs = loadoutSkills(build).filter((s) => s.payoff !== undefined);
      expect(payoffs.length, build.id).toBeGreaterThanOrEqual(1);
    }
  });

  it("in every party all companions but one have a setup that the leader's loadout pays off on", () => {
    for (const party of content.parties) {
      const leader = preset(party.leader);
      const partners = party.companions.filter((id) =>
        loadoutSkills(preset(id)).some(
          (rule) => isSetup(rule) && setsUp(content, rule, leader.loadout),
        ),
      );
      expect(partners.length, `${party.id}: only ${partners.join(", ")}`).toBeGreaterThanOrEqual(
        party.companions.length - 1,
      );
    }
  });

  it("a companion lays nothing for a leader who has no use for it: change the loadout and the setup goes idle", () => {
    // The starter Warrior exploits Marked with Swipe; without Swipe the Marksman's mark has no taker.
    const starter = preset(content.parties[0]!.leader);
    const marks = setups.filter((rule) => statusesApplied(rule).includes("marked"));
    expect(marks.length).toBe(1);
    expect(setsUp(content, marks[0]!, starter.loadout)).toBe(true);
    const withoutTakers = starter.loadout.filter(
      (id) => !payoffStatuses(index.skills.get(id)!).includes("marked"),
    );
    expect(withoutTakers.length).toBeLessThan(starter.loadout.length);
    expect(setsUp(content, marks[0]!, withoutTakers)).toBe(false);
  });

  it("no setup rule is dead weight in the presets: each is live in at least one party", () => {
    for (const rule of setups) {
      const live = content.parties.filter(
        (party) =>
          party.companions.some((id) => preset(id).loadout.includes(rule.id)) &&
          setsUp(content, rule, preset(party.leader).loadout),
      );
      expect(live.length, `${rule.name} is idle in every preset party`).toBeGreaterThanOrEqual(1);
    }
  });
});
