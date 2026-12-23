/**
 * The companions in the data (D21 to D30), read as a player would: an answer
 * nobody can set off, or a party whose leader opens for no one, is valid JSON
 * and dead data.
 */
import { describe, expect, it } from "vitest";
import {
  answeredStatuses,
  buildHolder,
  companionJobs,
  indexContent,
  isCompanionJob,
  loadContent,
  partyMembers,
  payoffStatuses,
  statusesCaused,
  type CharacterBuild,
  type Skill,
} from "../src/index.ts";

const content = loadContent();
const { skills, presets, statuses, terrains, items, affixes } = indexContent(content);
const companions = companionJobs(content);
const treeOf = (job: string): Skill[] => content.skills.filter((s) => s.job === job);
const firstJobs = content.jobs.filter((j) => !isCompanionJob(j) && j.tier === 1);
const recruits = content.presets.filter((p) => buildHolder(content, p) === "companion");
const preset = (id: string): CharacterBuild => presets.get(id)!;

/** The statuses skills leave on enemies. */
const onEnemies = (list: Iterable<Skill>): Set<string> =>
  new Set(
    [...list]
      .flatMap((s) => statusesCaused(content, s))
      .filter((id) => statuses.get(id)?.polarity === "debuff"),
  );
/** What a build can leave on enemies: the skills it takes along, and its gear. */
function opens(build: CharacterBuild): Set<string> {
  const out = onEnemies(build.loadout.map((id) => skills.get(id)!));
  for (const { affixes: worn } of build.equipment)
    for (const effect of worn.flatMap((id) => affixes.get(id)?.effects ?? [])) {
      if (effect.kind !== "on-hit") continue;
      if (effect.apply.type === "status") out.add(effect.apply.status);
      if (effect.apply.type === "ground") out.add(terrains.get(effect.apply.ground)!.status);
    }
  return out;
}
const answers = (build: CharacterBuild) =>
  Object.keys(build.skills).flatMap((id) => answeredStatuses(skills.get(id)!));

describe("companion jobs", () => {
  it("there are four, each the companion version of another second job of the player's", () => {
    expect(companions.map((j) => j.id)).toEqual(["shieldbearer", "marksman", "chaplain", "evoker"]);
    expect(new Set(companions.map((j) => j.versionOf)).size).toBe(4);
  });

  it.each(companions.map((j) => j.id))(
    "the %s answers the player and has a role of its own",
    (job) => {
      const uses = treeOf(job).flatMap((s) => s.use?.when ?? []);
      expect(uses).toContain("answer");
      expect(uses.some((u) => u !== "answer" && u !== "open")).toBe(true);
    },
  );

  it("every status a companion answers can be left by a skill of the player's", () => {
    const possible = onEnemies(content.skills.filter((s) => firstJobs.some((j) => j.id === s.job)));
    for (const s of companions.flatMap((j) => treeOf(j.id)))
      expect(
        answeredStatuses(s).some((id) => possible.has(id)),
        s.id,
      ).toBe(answeredStatuses(s).length > 0);
  });

  it("every opening a companion makes pays off for a skill of the player's (D28)", () => {
    const wanted = new Set(content.skills.flatMap(payoffStatuses));
    const openers = content.skills.filter((s) => s.use?.when === "open");
    expect(openers.length).toBeGreaterThan(0);
    for (const s of openers)
      expect(
        statusesCaused(content, s).some((id) => wanted.has(id)),
        s.id,
      ).toBe(true);
  });

  it("each first job can set off companions of at least two jobs", () => {
    for (const job of firstJobs) {
      const left = onEnemies(treeOf(job.id));
      const partners = companions.filter((c) =>
        treeOf(c.id).some((s) => answeredStatuses(s).some((id) => left.has(id))),
      );
      expect(partners.length, job.id).toBeGreaterThanOrEqual(2);
    }
  });

  it("a cleanse only lifts what hurts", () => {
    for (const s of content.skills)
      for (const id of s.move?.cleanses ?? [])
        expect(statuses.get(id)?.polarity, `${s.id} lifts ${id}`).toBe("debuff");
  });
});

describe("preset companions", () => {
  it("each job has a recruit at level 12 and a veteran at level 20, with a name of their own", () => {
    for (const job of companions) {
      expect(preset(`${job.id}-recruit`).level).toBe(12);
      expect(preset(`${job.id}-veteran`).level).toBe(20);
    }
    expect(new Set(recruits.map((p) => p.name)).size).toBe(companions.length * 2);
  });

  it("each has spent one point per level in its own tree, and has a weapon", () => {
    for (const build of recruits) {
      const spent = Object.values(build.skills).reduce((sum, level) => sum + level, 0);
      expect(spent, build.id).toBe(build.level * content.rules.character.pointsPerLevel);
      expect(
        build.equipment.some((p) => items.get(p.item)?.attack),
        build.id,
      ).toBe(true);
    }
  });
});

describe("preset parties", () => {
  it("are one leader of the player's and three companions of other jobs, all of one level", () => {
    for (const party of content.parties) {
      const leader = preset(party.leader);
      expect(buildHolder(content, leader), party.id).toBe("player");
      expect(partyMembers(party), party.id).toHaveLength(content.rules.party.size);
      const others = party.companions.map(preset);
      for (const c of others) expect(c.level, party.id).toBe(leader.level);
      expect(new Set(others.map((c) => c.jobs[0])).size, party.id).toBe(others.length);
    }
    expect(content.parties[0]?.id).toBe("starter");
  });

  it("every first job leads one, and every companion is in one", () => {
    const leading = new Set(content.parties.flatMap((p) => preset(p.leader).jobs));
    for (const job of firstJobs) expect(leading.has(job.id), job.id).toBe(true);
    const used = new Set(content.parties.flatMap((p) => p.companions));
    for (const c of recruits) expect(used.has(c.id), c.id).toBe(true);
  });

  it("each says its tactic in one line that names the leader", () => {
    for (const party of content.parties)
      expect(party.description, party.id).toContain(preset(party.leader).name);
  });

  it("in each, the leader sets off at least two of the companions", () => {
    for (const party of content.parties) {
      const left = opens(preset(party.leader));
      const partners = party.companions.filter((id) =>
        answers(preset(id)).some((s) => left.has(s)),
      );
      expect(partners.length, `${party.id}: ${partners.join(", ")}`).toBeGreaterThanOrEqual(2);
    }
  });
});
