/** Weapon masteries: points that change the attacks of one type of weapon (D45). */
import { indexContent, masteredMoves, type CharacterBuild } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  buildUnitSpec,
  emptyBuild,
  moveOf,
  pointsSummary,
  skillOptions,
  validateBuild,
  withJob,
  withSkillPoint,
  withoutJob,
  type BuildEdit,
} from "../src/index.ts";
import { content } from "./helpers.ts";

const got = (edit: BuildEdit): CharacterBuild => {
  if (!edit.ok) throw new Error(edit.error);
  return edit.build;
};
const mina = emptyBuild(content, { id: "mina", name: "Mina", level: 12 });
const learned = (build: CharacterBuild, ...ids: string[]): CharacterBuild =>
  ids.reduce((b, id) => got(withSkillPoint(content, b, id, 1)), build);
const attack = { damage: 5, stat: "str", reach: 0 };
const move = (id: string, skills: Record<string, number> = {}) =>
  moveOf(content, { skills, attack }, id);

describe("weapon masteries", () => {
  it("cost the same points as skills, but are not points in a job", () => {
    const build = learned(mina, "mastery-sword-edge", "mastery-sword-edge", "first-aid");
    const { left, perJob } = pointsSummary(content, build);
    expect(left).toBe(pointsSummary(content, mina).left - 3);
    expect(perJob[0]?.spent).toBe(1);
    expect(validateBuild(content, build)).toEqual([]);
  });

  it("are open for the weapons somebody's jobs fight with, and no others", () => {
    const types = (b: CharacterBuild) =>
      new Set(skillOptions(content, b).flatMap((o) => o.skill.weapon ?? []));
    expect(types(mina)).toEqual(new Set(["sword", "bow", "fire-staff"]));
    expect(withSkillPoint(content, mina, "mastery-spear-thrust", 1)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/^Sure Thrusts is learned with .* Mina's jobs fights with\.$/),
    });
    expect(types(got(withJob(content, mina, "warrior")))).toContain("spear");
  });

  it("go with the job that brought the weapon, and their points come back", () => {
    const warrior = got(withJob(content, mina, "warrior"));
    const trained = learned(warrior, "mastery-spear-thrust", "mastery-sword-edge");
    const back = got(withoutJob(content, trained, "warrior"));
    expect(back.skills).toEqual({ "mastery-sword-edge": 1 });
  });

  it("make the attacks of their weapon stronger with each level, and leave other weapons alone", () => {
    const at = (level: number) => move("blade-1", { "mastery-sword-edge": level }).power;
    expect(at(1)).toBeGreaterThan(move("blade-1").power);
    expect(at(3)).toBeGreaterThan(at(1));
    expect(move("bow-1", { "mastery-sword-edge": 3 })).toEqual(move("bow-1"));
  });

  it("change every blow of a heavy attack, and only the last one of a combo", () => {
    const deep = { "mastery-sword-cross": 2 };
    for (const id of ["blade-heavy", "blade-heavy-2"])
      expect(move(id, deep).applies?.[0]?.seconds).toBe((move(id).applies?.[0]?.seconds ?? 0) + 2);
    const through = { "mastery-sword-opening": 1 };
    expect(move("blade-3", through).applies).toMatchObject([{ status: "exposed" }]);
    expect(move("blade-2", through).applies).toBeUndefined();
  });

  it("add arrows, shards and time", () => {
    expect(move("bow-3", { "mastery-bow-split": 1 }).shape).toMatchObject({ fan: { shots: 3 } });
    const { shape } = move("ice-heavy", { "mastery-ice-staff-hail": 2 });
    expect(shape).toMatchObject({ fan: { shots: 7 } });
    expect(move("parry", { "mastery-sword-guard": 2 }).parry?.seconds).toBeCloseTo(0.45);
  });

  it("all change something, at each level", () => {
    const { weapons } = indexContent(content);
    for (const skill of content.skills.filter((s) => s.weapon))
      for (const { of } of skill.mastery ?? [])
        for (const id of masteredMoves(content, weapons.get(skill.weapon!)!, of))
          for (let level = 1; level <= skill.maxLevel; level++)
            expect(move(id, { [skill.id]: level }), `${skill.id} ${level}`).not.toEqual(
              move(id, { [skill.id]: level - 1 }),
            );
  });

  it("go into the fight with the character", () => {
    const { skills, passives } = buildUnitSpec(content, learned(mina, "mastery-bow-hand"));
    expect(skills["mastery-bow-hand"]).toBe(1);
    expect(passives).toEqual([]);
  });
});
