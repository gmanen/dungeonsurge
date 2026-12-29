import { loadContent, meetingBuilds, type CharacterBuild } from "@dungeonsurge/content";
import { blankForm, register, validateBuild } from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { pointsLeft, skillRows, skillsInUse, spendPoint, useSkill } from "../src/guild/spend.ts";

const content = loadContent();
const [first, second] = content.registration.skills.map((s) => s.skill);
/** Somebody back from their first run. */
const mina: CharacterBuild = {
  ...register(content, { ...blankForm(content), name: "Mina", skill: first! }, "mina"),
  level: 2,
};
const row = (build: CharacterBuild, id: string) =>
  skillRows(content, build).find((r) => r.skill.id === id)!;
const spent = (build: CharacterBuild, skill: string, change: 1 | -1 = 1): CharacterBuild => {
  const edit = spendPoint(content, build, skill, change);
  if (!edit.ok) throw new Error(edit.error);
  return edit.build;
};

describe("spending points on the adventurer card", () => {
  it("a new skill is ready to be used at once", () => {
    expect(pointsLeft(content, mina)).toBe(1);
    const after = spent(mina, second!);
    expect(after.loadout).toEqual([first, second]);
    expect(pointsLeft(content, after)).toBe(0);
    expect(validateBuild(content, after)).toEqual([]);
  });

  it("a better one stays where it was, and says beforehand what gets better", () => {
    expect(row(mina, first!).brings).toBe("Next level: Heals 34% (now 30%) of max health.");
    const after = spent(mina, first!);
    expect(after.loadout).toEqual([first]);
    expect(row(after, first!).level).toBe(2);
  });

  it("nobody spends more than they have, and a point can be taken back", () => {
    const after = spent(mina, second!);
    expect(spendPoint(content, after, first!, 1).ok).toBe(false);
    expect(row(after, first!).addBlocker).toContain("no skill points left");
    expect(spent(after, second!, -1)).toEqual(mina);
  });

  it("with a full loadout a new skill is learned all the same", () => {
    const [none, ...full] = content.registration.skills.map((s) => s.skill);
    const limit = content.rules.loadoutLimit;
    const small = { ...content, rules: { ...content.rules, loadoutLimit: full.length } };
    const many = {
      ...mina,
      level: 9,
      skills: Object.fromEntries(full.map((id) => [id, 1])),
      loadout: full,
    };
    expect(limit).toBeGreaterThanOrEqual(full.length);
    const edit = spendPoint(small, many, none!, 1);
    expect(edit.ok && edit.build.skills[none!]).toBe(1);
    expect(edit.ok && edit.build.loadout).toEqual(full);
  });

  it("companions learn what the player chooses, from their own skills, and use all of it", () => {
    for (const met of meetingBuilds(content, content.meetings[0]!)) {
      const grown = { ...met, level: met.level + 1 };
      expect(pointsLeft(content, grown)).toBe(1);
      const open = skillRows(content, grown).filter((r) => r.addBlocker === null);
      expect(open.some((r) => r.level === 0)).toBe(true);
      for (const { skill, level } of open) {
        const after = spent(grown, skill.id);
        expect(after.skills[skill.id]).toBe(level + 1);
        expect(validateBuild(content, after)).toEqual([]);
        if (skill.kind === "active") expect(after.loadout).toContain(skill.id);
      }
    }
  });

  it("what has to be learned first is said, with or without points to spend", () => {
    const [dorn] = meetingBuilds(content, content.meetings[0]!);
    for (const level of [dorn!.level, dorn!.level + 1]) {
      const rows = skillRows(content, { ...dorn!, level });
      const locked = rows.filter((r) => r.needs !== null);
      expect(locked.length).toBeGreaterThan(0);
      for (const { needs, level: known } of locked) {
        expect(known).toBe(0);
        expect(needs).toMatch(/^Needs .+ at level \d\.$/);
      }
      expect(rows.some((r) => r.needs?.includes("points left"))).toBe(false);
    }
  });

  it("nothing is offered that does nothing yet", () => {
    const offered = skillRows(content, mina).map((r) => r.skill.id);
    expect(offered).toEqual(
      expect.arrayContaining(content.registration.skills.map((s) => s.skill)),
    );
    // Everything an adventurer can learn does something, and there is more of it than points.
    const own = content.skills.filter((s) => s.job === mina.jobs[0]);
    expect(offered).toEqual(expect.arrayContaining(own.map((s) => s.id)));
    const idle = structuredClone(content);
    delete idle.skills.find((s) => s.id === "keen-eye")!.passive;
    expect(skillRows(idle, mina).map((r) => r.skill.id)).not.toContain("keen-eye");
  });

  it("with more skills than there is room for, the player chooses which go into a fight", () => {
    const all = content.registration.skills.map((s) => s.skill);
    const limit = all.length - 1;
    const small = { ...content, rules: { ...content.rules, loadoutLimit: limit } };
    const many = {
      ...mina,
      level: 9,
      skills: Object.fromEntries(all.map((id) => [id, 1])),
      loadout: all.slice(0, limit),
    };
    const left = all[limit]!;
    expect(skillsInUse(small, many)?.get(left)).toBe(false);
    // First one out, then the other in.
    expect(useSkill(small, many, left, true).ok).toBe(false);
    const out = useSkill(small, many, all[0]!, false);
    const both = out.ok && useSkill(small, out.build, left, true);
    expect(both && both.ok && both.build.loadout).toEqual([...all.slice(1, limit), left]);
    expect(validateBuild(small, many)).toEqual([]);
  });

  it("nothing is asked while all skills have room", () => {
    expect(skillsInUse(content, mina)).toBeNull();
    for (const met of meetingBuilds(content, content.meetings[0]!))
      expect(skillsInUse(content, met)).toBeNull();
  });
});
