/**
 * The companions in the data (D21 to D27, D30), read as a player would: four
 * jobs with small trees of rules, the states the player's skills leave on
 * enemies for those rules to follow up on, and the preset companions and
 * parties. The other direction (D28: what companions set up for the player's
 * payoffs) is in two-way-setups.test.ts.
 *
 * These are sanity checks on the content, not on the schema: a follow-up
 * rule nobody can set up, a rule that does not say when it applies or a party
 * whose leader opens for no one is valid JSON and dead data.
 */
import { describe, expect, it } from "vitest";
import {
  buildHolder,
  companionJobs,
  indexContent,
  isCompanionJob,
  jobAncestors,
  loadContent,
  partyMembers,
  type CharacterBuild,
  type Content,
  type FollowUpEffect,
  type Job,
  type Skill,
  type SkillEffect,
  type TriggerCondition,
} from "../src/index.ts";
import { cloneRaw, issuesFor } from "./helpers.ts";

const content = loadContent();
const index = indexContent(content);

// ---------------------------------------------------------------------------
// Reading the data: states, who produces them and which rules wait for them.
// A state is a status on a unit or the ground under it: "status:weak",
// "terrain:burning-ground".

type State = `status:${string}` | `terrain:${string}`;

const statusState = (id: string): State => `status:${id}`;
const terrainState = (id: string): State => `terrain:${id}`;

/** What the player reads for a state: "Weak", "Burning ground". */
function stateName(c: Content, state: State): string {
  const [kind, id] = state.split(":") as [string, string];
  const list: ReadonlyArray<{ id: string; name: string }> =
    kind === "status" ? c.statuses : c.terrains;
  return list.find((entry) => entry.id === id)?.name ?? id;
}

/** Laying a terrain also gives the statuses that terrain puts on who walks or stands on it. */
function terrainStates(c: Content, terrainId: string): State[] {
  const terrain = c.terrains.find((t) => t.id === terrainId);
  const given = (terrain?.rules ?? []).flatMap((rule) =>
    rule.type === "status" ? [statusState(rule.status)] : [],
  );
  return [terrainState(terrainId), ...given];
}

/**
 * The states a skill can leave on its user's ENEMIES: statuses it applies to
 * them (directly or with a hit), what a weapon coating it gives then applies
 * on a hit, and the ground it lays (with what that ground does).
 */
function statesOnEnemies(c: Content, skill: Skill): Set<State> {
  const out = new Set<State>();
  const aim = skill.targeting?.target;
  const visit = (effect: SkillEffect | FollowUpEffect, struckEnemy: boolean): void => {
    if (effect.type === "terrain") {
      for (const state of terrainStates(c, effect.terrain)) out.add(state);
      return;
    }
    if (effect.type === "strike") {
      const to = effect.to ?? "target";
      const hitsEnemy =
        to === "enemies" || to === "otherEnemies" || (to === "target" && aim === "enemy");
      if ("onHit" in effect) for (const next of effect.onHit ?? []) visit(next, hitsEnemy);
      return;
    }
    if (effect.type !== "status") return;
    const to = effect.to ?? "target";
    const onEnemy =
      to === "enemies" ||
      to === "otherEnemies" ||
      (to === "target" && (struckEnemy || aim === "enemy"));
    if (onEnemy) {
      out.add(statusState(effect.status));
      return;
    }
    // On the user's side: a coating puts its status on whoever the bearer then hits.
    const status = c.statuses.find((s) => s.id === effect.status);
    for (const rule of status?.rules ?? []) {
      if (rule.type === "coating") out.add(statusState(rule.status));
    }
  };
  for (const effect of skill.effects ?? []) visit(effect, false);
  return out;
}

/** The states a gear affix leaves on the enemy its wearer hits. */
function affixStates(c: Content, affixId: string): Set<State> {
  const out = new Set<State>();
  for (const effect of c.affixes.find((a) => a.id === affixId)?.effects ?? []) {
    if (effect.kind !== "on-hit") continue;
    if (effect.apply.type === "status") out.add(statusState(effect.apply.status));
    if (effect.apply.type === "terrain") {
      for (const state of terrainStates(c, effect.apply.terrain)) out.add(state);
    }
  }
  return out;
}

const union = <T>(sets: Iterable<Iterable<T>>): Set<T> => {
  const out = new Set<T>();
  for (const set of sets) for (const value of set) out.add(value);
  return out;
};

const jobOf = (c: Content, skill: Skill): Job | undefined => c.jobs.find((j) => j.id === skill.job);
const isPlayerSkill = (c: Content, skill: Skill): boolean => {
  const job = jobOf(c, skill);
  return job !== undefined && !isCompanionJob(job);
};
const isCompanionSkill = (c: Content, skill: Skill): boolean => {
  const job = jobOf(c, skill);
  return job !== undefined && isCompanionJob(job);
};

/** The states the skills of one player job leave on enemies. */
const jobStates = (c: Content, jobId: string): Set<State> =>
  union(c.skills.filter((s) => s.job === jobId).map((s) => statesOnEnemies(c, s)));

/** Everything the player can do to an enemy: every skill of every player job, and every gear affix. */
const playerStates = (c: Content): Set<State> =>
  union([
    ...c.skills.filter((s) => isPlayerSkill(c, s)).map((s) => statesOnEnemies(c, s)),
    ...c.affixes.map((a) => affixStates(c, a.id)),
  ]);

/** What one preset build can leave on enemies in a fight: the skills it equips and its gear. */
function buildStates(c: Content, build: CharacterBuild): Set<State> {
  const skills = build.loadout.flatMap((id) => c.skills.filter((s) => s.id === id));
  const affixes = build.equipment.flatMap((piece) => piece.affixes);
  return union([
    ...skills.map((s) => statesOnEnemies(c, s)),
    ...affixes.map((id) => affixStates(c, id)),
  ]);
}

const conditions = (skill: Skill): readonly TriggerCondition[] => skill.trigger ?? [];
const has = (skill: Skill, type: TriggerCondition["type"]): boolean =>
  conditions(skill).some((condition) => condition.type === type);

/**
 * The states a FOLLOW-UP rule waits for: a rule aimed at an enemy whose
 * trigger names statuses on it or the ground under it. Empty for other skills.
 */
function awaitedStates(skill: Skill): State[] {
  if (skill.targeting?.target !== "enemy") return [];
  return conditions(skill).flatMap((condition) =>
    condition.type === "targetHasStatus"
      ? condition.statuses.map(statusState)
      : condition.type === "targetOnTerrain"
        ? condition.terrains.map(terrainState)
        : [],
  );
}
const isFollowUp = (skill: Skill): boolean => awaitedStates(skill).length > 0;

/** True when the leader, with these states at hand, can set the follow-up rule off. */
const canSetOff = (skill: Skill, states: ReadonlySet<State>): boolean =>
  awaitedStates(skill).some((state) => states.has(state));

/**
 * A skill that answers a threat to the leader: a reaction that takes a hit
 * for someone, a rule about the leader or about an enemy that stands next to
 * or can reach the leader, or a guard zone. A setup for the leader's payoffs
 * (D28) is not a protection, wherever it lands.
 */
function protectsLeader(skill: Skill): boolean {
  if (skill.reaction?.type === "intercept" || skill.reaction?.type === "guard") return true;
  if (skill.passive?.some((rule) => rule.type === "guardZone")) return true;
  if (has(skill, "leaderExploits")) return false;
  return (
    has(skill, "targetIsLeader") ||
    has(skill, "targetAdjacentToLeader") ||
    has(skill, "targetThreatensLeader")
  );
}

/** Every state a follow-up rule waits for that the player has no way to produce: "rule: state". */
function deadFollowUps(c: Content): string[] {
  const producible = playerStates(c);
  return c.skills
    .filter((s) => isCompanionSkill(c, s))
    .flatMap((s) =>
      awaitedStates(s)
        .filter((state) => !producible.has(state))
        .map((state) => `${s.id}: nobody can make an enemy ${stateName(c, state)}`),
    );
}

/** Every state a companion skill itself produces that some follow-up rule waits for: [skill, state]. */
function companionOpenings(c: Content): [Skill, State][] {
  const companionSkills = c.skills.filter((s) => isCompanionSkill(c, s));
  const awaited = new Set(companionSkills.flatMap(awaitedStates));
  return companionSkills.flatMap((s) =>
    [...statesOnEnemies(c, s)]
      .filter((state) => awaited.has(state))
      .map((state): [Skill, State] => [s, state]),
  );
}

/**
 * D28: a companion skill may bring about a state that a follow-up rule waits
 * for only when it carries `leaderExploits`, so that the player's loadout is
 * what switches it on. Lists every one that does so unasked: "skill: state".
 */
function unaskedOpenings(c: Content): string[] {
  return companionOpenings(c)
    .filter(([skill]) => !has(skill, "leaderExploits"))
    .map(
      ([skill, state]) => `${skill.id}: makes an enemy ${stateName(c, state)} without the player`,
    );
}

/** A changed copy of the real data, to prove that a check above notices broken data. */
function changed(mutate: (data: Record<string, any>) => void): Content {
  const data = cloneRaw();
  mutate(data);
  return data as unknown as Content;
}

const companions = companionJobs(content);
const treeOf = (job: Job): Skill[] => content.skills.filter((s) => s.job === job.id);
const rulesOf = (job: Job): Skill[] => treeOf(job).filter((s) => s.kind === "active");
const firstJobs = content.jobs.filter((j) => !isCompanionJob(j) && j.tier === 1);
const companionPresets = content.presets.filter((p) => buildHolder(content, p) === "companion");
const playerPresets = content.presets.filter((p) => buildHolder(content, p) === "player");
const preset = (id: string): CharacterBuild => {
  const build = index.presets.get(id);
  if (!build) throw new Error(`no preset "${id}"`);
  return build;
};

// ---------------------------------------------------------------------------

describe("companion jobs (D22, D24)", () => {
  it("there are four, each the companion version of a different second job of the player's", () => {
    expect(companions.map((j) => j.id)).toEqual(["shieldbearer", "marksman", "chaplain", "evoker"]);
    const versions = companions.map((j) => index.jobs.get(j.versionOf ?? ""));
    for (const original of versions) {
      expect(original && !isCompanionJob(original) && original.tier).toBe(2);
    }
    expect(new Set(versions).size).toBe(companions.length);
    for (const job of companions) {
      expect(job.role, job.id).toBeTruthy();
      expect(job.signature, job.id).toBeTruthy();
      expect(job.statBonuses.length, `${job.id} gains stats with its points`).toBeGreaterThan(0);
    }
  });

  it.each(companions.map((j) => [j.name, j] as const))(
    "the %s has a small skill tree: five to eight skills, some behind a prerequisite, and levels enough for a level 20 companion",
    (_name, job) => {
      const tree = treeOf(job);
      expect(tree.length).toBeGreaterThanOrEqual(5);
      expect(tree.length).toBeLessThanOrEqual(8);
      expect(tree.filter((s) => s.prerequisites.length > 0).length).toBeGreaterThanOrEqual(2);
      expect(tree.filter((s) => s.prerequisites.length === 0).length).toBeGreaterThanOrEqual(2);
      const levels = tree.reduce((sum, s) => sum + s.maxLevel, 0);
      const veteran = Math.max(...companionPresets.map((p) => p.level));
      expect(levels).toBeGreaterThanOrEqual(veteran * content.rules.character.pointsPerLevel);
      expect(levels, "a small tree").toBeLessThanOrEqual(30);
    },
  );

  it("every active skill of a companion is a rule: it has a trigger, and its description says the whole rule, starting with When (D23)", () => {
    for (const job of companions) {
      for (const rule of rulesOf(job)) {
        expect(rule.trigger?.length, `${rule.id} has no trigger`).toBeGreaterThan(0);
        expect(rule.description, rule.id).toMatch(/^When .+, .+\.$/);
      }
      // A reaction is a rule too: it says when it fires.
      for (const reaction of treeOf(job).filter((s) => s.kind === "reaction")) {
        expect(reaction.description, reaction.id).toMatch(/^When .+, .+\.$/);
      }
    }
  });

  it("a rule that names a share of HP keeps it at every level, so its description stays true", () => {
    for (const job of companions) {
      for (const rule of rulesOf(job)) {
        for (const condition of conditions(rule)) {
          if (condition.type !== "targetHpBelow") continue;
          const threshold = rule.attributes[condition.ratio];
          expect(threshold?.perLevel, `${rule.id} moves its threshold with levels`).toBe(0);
          expect(threshold?.base, rule.id).toBeGreaterThan(0);
          expect(threshold?.base, rule.id).toBeLessThan(1);
        }
      }
    }
  });

  it.each(companions.map((j) => [j.name, j] as const))(
    "the %s has at least two rules, one of them a follow-up, and something for when nobody opened: a protection, a passive or a rule of its own",
    (_name, job) => {
      const tree = treeOf(job);
      const rules = rulesOf(job);
      expect(rules.length).toBeGreaterThanOrEqual(2);
      expect(rules.filter(isFollowUp).length, "follow-up rules").toBeGreaterThanOrEqual(1);
      const protections = tree.filter(protectsLeader);
      const passives = tree.filter((s) => s.kind === "passive");
      expect(protections.length + passives.length).toBeGreaterThanOrEqual(1);
      // Never idle: a rule that needs no state from the player, or a passive that is always on.
      const unprompted = rules.filter((s) => !isFollowUp(s));
      expect(unprompted.length + passives.length).toBeGreaterThanOrEqual(1);
    },
  );

  it("three of the four jobs can protect the leader; the Evoker only follows up", () => {
    const protectors = companions.filter((job) => treeOf(job).some(protectsLeader));
    expect(protectors.map((j) => j.id)).toEqual(["shieldbearer", "marksman", "chaplain"]);
  });

  it("Guillaume's four example skills are in the data as he described them", () => {
    const skill = (id: string): Skill => {
      const found = index.skills.get(id);
      if (!found) throw new Error(`no skill "${id}"`);
      return found;
    };
    // Exploit Weakness: an enemy has the Weak debuff, the companion attacks it for heavy damage.
    const exploit = skill("exploit-weakness");
    expect(exploit.job).toBe("shieldbearer");
    expect(awaitedStates(exploit)).toEqual(["status:weak"]);
    expect(exploit.effects?.[0]?.type).toBe("strike");
    expect(exploit.attributes.damageMultiplier?.base).toBeGreaterThanOrEqual(1.5);

    // Guard: the leader is struck with no block ready, the companion rushes in and takes the strike.
    const guard = skill("guard-leader");
    expect(guard.job).toBe("shieldbearer");
    expect(guard.name).toBe("Guard");
    expect(guard.reaction?.type).toBe("intercept");

    // Suppressing Fire: a ranged enemy has the leader in range, it gets a hit or damage penalty.
    const suppress = skill("suppressing-fire");
    expect(suppress.job).toBe("marksman");
    expect(suppress.trigger).toEqual([
      { type: "targetThreatensLeader", minReach: content.rules.companions.rangedReach },
    ]);
    const penalties = (suppress.effects ?? []).flatMap((effect) =>
      effect.type === "status" ? (index.statuses.get(effect.status)?.rules ?? []) : [],
    );
    expect(
      penalties.some(
        (rule) => (rule.type === "hitChance" || rule.type === "damageDealt") && rule.perPotency < 0,
      ),
    ).toBe(true);

    // Leave Him Alone: the leader is not a melee fighter and an enemy engages them, a knockback shot.
    const leave = skill("leave-him-alone");
    expect(leave.job).toBe("marksman");
    expect(conditions(leave).map((condition) => condition.type)).toEqual([
      "leaderIsRanged",
      "targetAdjacentToLeader",
    ]);
    const shot = leave.effects?.[0];
    expect(shot?.type === "strike" && shot.onHit?.some((e) => e.type === "push")).toBe(true);
  });
});

describe("validation holds the companion data together", () => {
  const without = (list: string, id: string) => (data: Record<string, any>) => {
    data[list] = data[list].filter((entry: any) => entry.id !== id);
  };
  const skill = (data: Record<string, any>, id: string) =>
    data.skills.find((s: any) => s.id === id);

  it("a rule is reported when the status it gives is not in statuses.json", () => {
    expect(issuesFor(without("statuses", "suppressed"))).toEqual([
      'skills.suppressing-fire: effects[1] applies unknown status "suppressed"',
    ]);
    expect(issuesFor(without("statuses", "challenged"))).toEqual([
      'skills.challenge: effects[0] applies unknown status "challenged"',
    ]);
    expect(issuesFor(without("statuses", "warded"))).toEqual([
      'skills.ward: effects[0] applies unknown status "warded"',
    ]);
    expect(
      issuesFor((data) => skill(data, "purify").effects[0].statuses.push("doomed")),
    ).toContainEqual('skills.purify: effects[0] removes unknown status "doomed"');
  });

  it("a companion's tree stays its own: no prerequisite from another companion job", () => {
    expect(
      issuesFor((data) => (skill(data, "shield-bash").prerequisites[0].skill = "mend")),
    ).toContainEqual('skills.shield-bash: prerequisite "mend" is in another job tree (D10)');
  });

  it("an opener affix a preset carries has to exist", () => {
    expect(issuesFor(without("affixes", "sapping"))).toEqual([
      'presets.acolyte-shield: unknown affix "sapping"',
    ]);
  });
});

describe("combos: the player opens, a companion follows", () => {
  it("the player can generate the Weak debuff: Charge leaves its target Weak", () => {
    const charge = index.skills.get("charge");
    expect(charge && [...statesOnEnemies(content, charge)]).toContain("status:weak");
  });

  it("every state a follow-up rule waits for can be produced by a skill of the player's or by a gear affix", () => {
    expect(deadFollowUps(content)).toEqual([]);
    // The check notices a follow-up nobody can set up: take Weak away from the player.
    const noWeak = changed((data) => {
      for (const skill of data.skills) {
        const strip = (effects: any[] | undefined): any[] | undefined =>
          effects
            ?.filter((e) => !(e.type === "status" && e.status === "weak"))
            .map((e) => (e.onHit ? { ...e, onHit: strip(e.onHit) } : e));
        if (skill.effects) skill.effects = strip(skill.effects);
      }
      data.affixes = data.affixes.filter((a: any) => a.id !== "sapping");
    });
    expect(deadFollowUps(noWeak)).toContain("exploit-weakness: nobody can make an enemy Weak");
    // Ground counts through what it does: without charged ground nobody is Stunned.
    const noCharge = changed((data) => {
      data.terrains.find((t: any) => t.id === "charged-ground").rules = [];
    });
    expect(deadFollowUps(noCharge)).toContain("shield-bash: nobody can make an enemy Stunned");
  });

  it("the player's loadout decides what opens (D28): a companion skill brings about a state that a follow-up rule waits for only when the leader can exploit it", () => {
    expect(unaskedOpenings(content)).toEqual([]);
    // A companion that provokes would set off Sitting Duck without the player.
    const provoking = changed((data) => {
      data.skills.find((s: any) => s.id === "challenge").effects[0].status = "taunted";
    });
    expect(unaskedOpenings(provoking)).toEqual([
      "challenge: makes an enemy Provoked without the player",
    ]);
    // The same skill is fine once it waits for a leader who has a use for the state.
    const asked = changed((data) => {
      const challenge = data.skills.find((s: any) => s.id === "challenge");
      challenge.effects[0].status = "taunted";
      challenge.trigger.push({ type: "leaderExploits" });
    });
    expect(unaskedOpenings(asked)).toEqual([]);
    // The setups that do open for other companions are the ones the rule is about:
    // each loses its right to do so with its `leaderExploits` condition.
    const openers = companionOpenings(content);
    expect(openers.length).toBeGreaterThan(0);
    for (const [opener, state] of openers) {
      const unasked = changed((data) => {
        const skill = data.skills.find((s: any) => s.id === opener.id);
        skill.trigger = skill.trigger.filter((c: any) => c.type !== "leaderExploits");
      });
      expect(unaskedOpenings(unasked)).toContain(
        `${opener.id}: makes an enemy ${stateName(content, state)} without the player`,
      );
    }
  });

  it("the preset companions carry no gear that opens for them either", () => {
    const awaited = new Set(content.skills.flatMap(awaitedStates));
    for (const build of companionPresets) {
      const fromGear = union(
        build.equipment.flatMap((p) => p.affixes.map((a) => affixStates(content, a))),
      );
      expect(
        [...fromGear].filter((state) => awaited.has(state)),
        `${build.id} opens its own combos with its gear`,
      ).toEqual([]);
    }
  });

  it.each(firstJobs.map((j) => [j.name, j] as const))(
    "a %s can open: its own skills leave at least two different states that companions follow up on",
    (_name, job) => {
      const awaited = new Set(content.skills.flatMap(awaitedStates));
      const opens = [...jobStates(content, job.id)].filter((state) => awaited.has(state));
      expect(opens.length, `${job.id} only makes: ${opens.join(", ")}`).toBeGreaterThanOrEqual(2);
    },
  );

  it("so can every second job that has skills, with the skills that carry over from the job before it (D7)", () => {
    const awaited = new Set(content.skills.flatMap(awaitedStates));
    const secondJobs = content.jobs.filter(
      (j) => !isCompanionJob(j) && j.tier === 2 && content.skills.some((s) => s.job === j.id),
    );
    expect(secondJobs.length).toBeGreaterThan(0);
    for (const job of secondJobs) {
      const held = [job.id, ...jobAncestors(content, job.id)];
      const opens = [...union(held.map((id) => jobStates(content, id)))].filter((s) =>
        awaited.has(s),
      );
      expect(opens.length, job.id).toBeGreaterThanOrEqual(2);
    }
  });

  it.each(firstJobs.map((j) => [j.name, j] as const))(
    "a %s leader sets off follow-up rules of at least two different companion jobs",
    (_name, job) => {
      const states = jobStates(content, job.id);
      const partners = companions.filter((c) => rulesOf(c).some((rule) => canSetOff(rule, states)));
      expect(partners.length, partners.map((p) => p.id).join(", ")).toBeGreaterThanOrEqual(2);
    },
  );

  it("every companion job follows up on the openings of at least two first jobs", () => {
    for (const companion of companions) {
      const openers = firstJobs.filter((job) =>
        rulesOf(companion).some((rule) => canSetOff(rule, jobStates(content, job.id))),
      );
      expect(openers.length, companion.id).toBeGreaterThanOrEqual(2);
    }
  });

  it("a cleanse lifts harmful statuses only, and at least one that monsters inflict", () => {
    const monsterSkills = new Set([
      ...content.monsters.flatMap((m) => m.skills),
      ...content.encounters.flatMap((e) => e.monsters.flatMap((m) => m.elite?.extraSkills ?? [])),
    ]);
    const inflicted = union(
      content.skills.filter((s) => monsterSkills.has(s.id)).map((s) => statesOnEnemies(content, s)),
    );
    const cleanses = content.skills
      .filter((s) => isCompanionSkill(content, s))
      .flatMap((s) => (s.effects ?? []).flatMap((e) => (e.type === "cleanse" ? [{ s, e }] : [])));
    expect(cleanses.length).toBeGreaterThan(0);
    for (const { s, e } of cleanses) {
      for (const id of e.statuses) {
        expect(index.statuses.get(id)?.polarity, `${s.id} lifts ${id}`).toBe("debuff");
      }
      expect(
        e.statuses.some((id) => inflicted.has(statusState(id))),
        s.id,
      ).toBe(true);
      // The rule fires on exactly the ailments it lifts.
      const waited = conditions(s).flatMap((c) => (c.type === "targetHasStatus" ? c.statuses : []));
      expect([...waited].sort(), s.id).toEqual([...e.statuses].sort());
    }
  });
});

describe("preset companions (D24, D27)", () => {
  it("each companion job has a recruit at level 12 and a veteran at level 20, with a name and a line on how it plays", () => {
    for (const job of companions) {
      const recruit = preset(`${job.id}-recruit`);
      const veteran = preset(`${job.id}-veteran`);
      expect(recruit.jobs).toEqual([job.id]);
      expect(veteran.jobs).toEqual([job.id]);
      expect(recruit.level).toBe(12);
      expect(veteran.level).toBe(20);
      for (const build of [recruit, veteran]) {
        expect(build.name, build.id).toMatch(/^\p{Lu}\p{Ll}+$/u);
        expect(build.description, build.id).toMatch(/^Companion\. .+\.$/);
      }
    }
    expect(new Set(companionPresets.map((p) => p.name)).size).toBe(companionPresets.length);
    expect(companionPresets).toHaveLength(companions.length * 2);
  });

  it("each has spent exactly one point per level, in its own job's tree", () => {
    for (const build of companionPresets) {
      const spent = Object.values(build.skills).reduce((sum, level) => sum + level, 0);
      expect(spent, build.id).toBe(build.level * content.rules.character.pointsPerLevel);
      for (const id of Object.keys(build.skills)) {
        expect(index.skills.get(id)?.job, `${build.id} / ${id}`).toBe(build.jobs[0]);
      }
    }
  });

  it("each lists its rules in priority order, as many as it likes (D30): all learned, none twice, at least one follow-up", () => {
    for (const build of companionPresets) {
      expect(build.loadout.length, build.id).toBeGreaterThanOrEqual(2);
      expect(new Set(build.loadout).size, build.id).toBe(build.loadout.length);
      const rules = build.loadout.map((id) => index.skills.get(id));
      for (const rule of rules) {
        expect(rule?.kind, `${build.id} / ${rule?.id}`).toBe("active");
        expect(rule?.trigger, `${build.id} / ${rule?.id}`).toBeDefined();
        expect(build.skills[rule?.id ?? ""], `${build.id} / ${rule?.id}`).toBeGreaterThan(0);
      }
      expect(
        rules.some((rule) => rule !== undefined && isFollowUp(rule)),
        build.id,
      ).toBe(true);
    }
  });

  it("a veteran knows more than a recruit: more rules or rules at a higher level", () => {
    for (const job of companions) {
      const recruit = preset(`${job.id}-recruit`);
      const veteran = preset(`${job.id}-veteran`);
      expect(veteran.loadout.length, job.id).toBeGreaterThanOrEqual(recruit.loadout.length);
      for (const id of recruit.loadout) {
        expect(veteran.skills[id] ?? 0, `${job.id} / ${id}`).toBeGreaterThanOrEqual(
          recruit.skills[id] ?? 0,
        );
      }
    }
  });

  it("their gear suits the job: a weapon that reaches as far as the rules that strike with it, and a shield for the one that guards", () => {
    for (const build of companionPresets) {
      const pieces = build.equipment.map((piece) => ({ piece, item: index.items.get(piece.item) }));
      const weapon = pieces.find(({ item }) => item?.attack !== undefined);
      expect(weapon, `${build.id} is unarmed`).toBeDefined();
      const reach = weapon?.item?.attack?.range ?? 0;
      for (const id of build.loadout) {
        const rule = index.skills.get(id);
        if (!rule?.effects?.some((effect) => effect.type === "strike")) continue;
        expect(rule.targeting?.range, `${build.id} / ${id}`).toBeLessThanOrEqual(reach);
      }
      // "Guard: ... uses his own shield block reaction": whoever intercepts carries a block.
      const intercepts = Object.keys(build.skills).some(
        (id) => index.skills.get(id)?.reaction?.type === "intercept",
      );
      if (intercepts) {
        const granted = pieces.flatMap(({ item }) => item?.grantsSkills ?? []);
        expect(
          granted.some((id) => index.skills.get(id)?.reaction?.type === "block"),
          `${build.id} guards without a shield`,
        ).toBe(true);
      }
    }
    // The Marksman fights from range, as the rules that read "a ranged leader" understand it.
    for (const id of ["marksman-recruit", "marksman-veteran"]) {
      const bow = preset(id)
        .equipment.map((p) => index.items.get(p.item))
        .find((i) => i?.attack);
      expect(bow?.attack?.range, id).toBeGreaterThanOrEqual(content.rules.companions.rangedReach);
    }
  });
});

describe("preset parties (D21)", () => {
  /** 1 = led by a character with a first job, 2 = with a second job. */
  const tierOf = (build: CharacterBuild): number =>
    Math.max(...build.jobs.map((id) => index.jobs.get(id)?.tier ?? 0));

  it("there are at least six: one leader of the player's and companions of the leader's level filling the party", () => {
    expect(content.parties.length).toBeGreaterThanOrEqual(6);
    for (const party of content.parties) {
      const leader = preset(party.leader);
      expect(buildHolder(content, leader), party.id).toBe("player");
      expect(party.companions, party.id).toHaveLength(content.rules.party.size - 1);
      expect(partyMembers(party), party.id).toHaveLength(content.rules.party.size);
      for (const id of party.companions) {
        expect(buildHolder(content, preset(id)), `${party.id} / ${id}`).toBe("companion");
        expect(preset(id).level, `${party.id} / ${id}`).toBe(leader.level);
      }
      const jobs = party.companions.map((id) => preset(id).jobs[0]);
      expect(new Set(jobs).size, `${party.id} brings the same job twice`).toBe(jobs.length);
    }
  });

  it("the starter party comes first and is led by the sword-and-board Warrior", () => {
    expect(content.parties[0]?.id).toBe("starter");
    expect(content.parties[0]?.leader).toBe("warrior-sword-and-board");
  });

  it("both tiers have at least three parties, each with another leader, and the companion mixes differ", () => {
    const leaders = content.parties.map((party) => party.leader);
    expect(new Set(leaders).size).toBe(leaders.length);
    for (const tier of [1, 2]) {
      const parties = content.parties.filter((party) => tierOf(preset(party.leader)) === tier);
      expect(parties.length, `tier ${tier}`).toBeGreaterThanOrEqual(3);
      const mixes = new Set(parties.map((party) => [...party.companions].sort().join("+")));
      expect(mixes.size, `tier ${tier}`).toBeGreaterThanOrEqual(3);
    }
    // Every first job leads a party, and every companion preset is in one.
    const leading = new Set(content.parties.flatMap((party) => preset(party.leader).jobs));
    expect(firstJobs.filter((job) => !leading.has(job.id)).map((job) => job.id)).toEqual([]);
    const used = new Set(content.parties.flatMap((party) => party.companions));
    expect(companionPresets.filter((p) => !used.has(p.id)).map((p) => p.id)).toEqual([]);
  });

  it("each says its tactic in one line: what the leader sets up and what the companions do with it", () => {
    for (const party of content.parties) {
      const leader = preset(party.leader);
      expect(party.description, party.id).toMatch(/^\S.+: .+\.$/);
      expect(party.description, party.id).toContain(leader.name);
      expect((party.description ?? "").length, party.id).toBeLessThanOrEqual(200);
    }
  });

  it("in every party the leader can set off a follow-up rule of all its companions but one", () => {
    for (const party of content.parties) {
      const opens = buildStates(content, preset(party.leader));
      const partners = party.companions.filter((id) =>
        preset(id).loadout.some((ruleId) => {
          const rule = index.skills.get(ruleId);
          return rule !== undefined && canSetOff(rule, opens);
        }),
      );
      expect(partners.length, `${party.id}: only ${partners.join(", ")}`).toBeGreaterThanOrEqual(
        party.companions.length - 1,
      );
    }
  });

  it("no rule of a preset companion is dead weight: some leader it travels with can set off each of its follow-ups", () => {
    for (const build of companionPresets) {
      const leaders = content.parties
        .filter((party) => party.companions.includes(build.id))
        .map((party) => buildStates(content, preset(party.leader)));
      for (const id of build.loadout) {
        const rule = index.skills.get(id);
        if (!rule || !isFollowUp(rule)) continue;
        expect(
          leaders.some((opens) => canSetOff(rule, opens)),
          `${build.id}: no leader of its parties sets off ${rule.name}`,
        ).toBe(true);
      }
    }
  });

  it("a rule for ranged leaders travels with one: the knockback shot has a leader who fights at range", () => {
    const reachOf = (build: CharacterBuild): number => {
      const weapon = build.equipment.find((p) => index.items.get(p.item)?.attack !== undefined);
      const base = index.items.get(weapon?.item ?? "")?.attack?.range ?? 0;
      const longer = (weapon?.affixes ?? [])
        .flatMap((id) => index.affixes.get(id)?.effects ?? [])
        .reduce((sum, effect) => sum + (effect.kind === "reach" ? effect.value : 0), 0);
      return base + longer;
    };
    const ranged = content.rules.companions.rangedReach;
    for (const build of companionPresets) {
      const forRanged = build.loadout.some((id) => {
        const rule = index.skills.get(id);
        return rule !== undefined && has(rule, "leaderIsRanged");
      });
      if (!forRanged) continue;
      const leaders = content.parties
        .filter((party) => party.companions.includes(build.id))
        .map((party) => preset(party.leader));
      expect(
        leaders.some((leader) => reachOf(leader) >= ranged),
        build.id,
      ).toBe(true);
    }
    // And the player's builds keep both kinds of leaders for it to tell apart.
    expect(playerPresets.some((p) => reachOf(p) >= ranged)).toBe(true);
    expect(playerPresets.some((p) => reachOf(p) < ranged)).toBe(true);
  });
});
