/** Changing a build step by step, as the setup screen does. */
import {
  readyBuilds,
  validateContent,
  type CharacterBuild,
  type Content,
  type ItemInstance,
} from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  affixOptions,
  createRng,
  emptyBuild,
  equipmentBySlot,
  itemOptions,
  jobOptions,
  loadoutOptions,
  pointsSummary,
  skillOptions,
  validateBuild,
  withItem,
  withJob,
  withLevel,
  withLoadoutSkill,
  withSkillPoint,
  withoutItem,
  withoutJob,
  withoutLoadoutSkill,
  type BuildEdit,
  type Rng,
} from "../src/index.ts";
import { content } from "./helpers.ts";

/** Freezes a build all the way down: an edit that modified its input would throw. */
function frozen<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value)) frozen(inner);
  }
  return value;
}

const preset = (id: string): CharacterBuild => {
  const build = readyBuilds(content).find((p) => p.id === id);
  if (!build) throw new Error(`no preset ${id}`);
  return frozen(JSON.parse(JSON.stringify(build)) as CharacterBuild);
};

/** The build of an edit that must be accepted. */
const done = (edit: BuildEdit): CharacterBuild => {
  if (!edit.ok) throw new Error(`expected the change to be accepted, got: ${edit.error}`);
  return frozen(edit.build);
};

/** The sentence of an edit that must be refused. */
const refusal = (edit: BuildEdit): string => {
  expect(edit.ok, "expected the change to be refused").toBe(false);
  return edit.ok ? "" : edit.error;
};

const item = (id: string, rarity = "common", ...affixes: string[]): ItemInstance => ({
  item: id,
  rarity,
  affixes,
});

/** A fresh character with some jobs taken and points spent, in order. */
function character(
  level: number,
  jobs: string[] = [],
  points: Record<string, number> = {},
  c: Content = content,
): CharacterBuild {
  let build = frozen(emptyBuild(c, { id: "tess", name: "Tess", level }));
  for (const job of jobs) build = done(withJob(c, build, job));
  for (const [skill, n] of Object.entries(points)) {
    for (let i = 0; i < n; i++) build = done(withSkillPoint(c, build, skill, 1));
  }
  return build;
}

/** The real data with an edit, for rules the real data does not exercise yet. */
const contentWith = (edit: (c: Content) => void): Content => {
  const copy = JSON.parse(JSON.stringify(content)) as Content;
  edit(copy);
  return copy;
};

const skillOption = (build: CharacterBuild, skillId: string, c: Content = content) => {
  const option = skillOptions(c, build, c.skills.find((s) => s.id === skillId)?.job).find(
    (o) => o.skill.id === skillId,
  );
  if (!option) throw new Error(`no option for ${skillId}`);
  return option;
};

const jobOption = (build: CharacterBuild, jobId: string) => {
  const option = jobOptions(content, build).find((o) => o.job.id === jobId);
  if (!option) throw new Error(`no option for ${jobId}`);
  return option;
};

describe("a new character", () => {
  it("is a level 1 Adventurer with nothing spent or equipped, and is legal", () => {
    const build = emptyBuild(content, { id: "tess", name: "Tess" });
    expect(build).toEqual({
      id: "tess",
      name: "Tess",
      level: 1,
      jobs: ["adventurer"],
      skills: {},
      loadout: [],
      equipment: [],
    });
    expect(validateBuild(content, build)).toEqual([]);
  });

  it("can start at a higher level", () => {
    expect(emptyBuild(content, { id: "tess", name: "Tess", level: 12 }).level).toBe(12);
  });
});

describe("level and points", () => {
  it("a level 12 character has 12 points; the summary shows them spent per job", () => {
    const summary = pointsSummary(content, preset("warrior-sword-and-board"));
    expect(summary).toMatchObject({ total: 12, spent: 12, left: 0 });
    expect(summary.perJob.map((j) => [j.job.id, j.spent, j.max])).toEqual([
      ["adventurer", 1, 15],
      ["warrior", 11, 15],
    ]);
  });

  it("gaining a level gives a point to spend", () => {
    const brakk = preset("warrior-sword-and-board");
    expect(refusal(withSkillPoint(content, brakk, "swipe", 1))).toBe(
      "Brakk has no skill points left: a level 12 character has 12.",
    );
    const leveled = done(withLevel(content, brakk, 13));
    expect(pointsSummary(content, leveled).left).toBe(1);
    expect(done(withSkillPoint(content, leveled, "swipe", 1)).skills.swipe).toBe(5);
  });

  it("a character cannot drop below the level its spent points need", () => {
    expect(refusal(withLevel(content, preset("warrior-sword-and-board"), 11))).toBe(
      "Brakk has spent 12 skill points; a level 11 character has only 11. Take some back first.",
    );
  });

  it("a character cannot drop below the level a job it holds needs", () => {
    const warrior = character(12, ["warrior"]);
    expect(refusal(withLevel(content, warrior, 9))).toBe(
      "Warrior needs level 10; drop it before going down to level 9.",
    );
    expect(done(withLevel(content, warrior, 10)).level).toBe(10);
  });

  it("a level is a whole number of at least 1", () => {
    const tess = character(3);
    expect(refusal(withLevel(content, tess, 0))).toContain("whole number");
    expect(refusal(withLevel(content, tess, 2.5))).toContain("whole number");
  });
});

describe("jobs", () => {
  it("a level 12 Adventurer can take any first job, but no second job yet", () => {
    const tess = character(12);
    const can = jobOptions(content, tess)
      .filter((o) => o.canTake)
      .map((o) => o.job.id);
    expect(can).toEqual(["warrior", "acolyte", "mage", "thief"]);
    expect(jobOption(tess, "knight").takeBlocker).toBe("Knight can only be taken after Warrior.");
    expect(jobOption(tess, "adventurer")).toMatchObject({
      held: true,
      canTake: false,
      takeBlocker: "Tess already holds Adventurer.",
      canDrop: false,
      dropBlocker: "Every character keeps Adventurer, the starting job.",
    });
  });

  it("a level 9 Adventurer is too young for a first job", () => {
    const tess = character(9);
    expect(jobOption(tess, "warrior")).toMatchObject({
      canTake: false,
      takeBlocker: "Warrior needs level 10; Tess is level 9.",
    });
    expect(refusal(withJob(content, tess, "warrior"))).toBe(
      "Warrior needs level 10; Tess is level 9.",
    );
  });

  it("a Warrior becomes a Knight at level 15, not before", () => {
    expect(refusal(withJob(content, character(14, ["warrior"]), "knight"))).toBe(
      "Knight needs level 15; Tess is level 14.",
    );
    expect(done(withJob(content, character(15, ["warrior"]), "knight")).jobs).toEqual([
      "adventurer",
      "warrior",
      "knight",
    ]);
  });

  it("a job cannot be taken twice, and unknown jobs are refused", () => {
    const warrior = character(12, ["warrior"]);
    expect(refusal(withJob(content, warrior, "warrior"))).toBe("Tess already holds Warrior.");
    expect(refusal(withJob(content, warrior, "pirate"))).toBe('Unknown job "pirate".');
  });

  it("dropping a job gives back its points and empties its skills from the loadout", () => {
    const brakk = preset("warrior-sword-and-board");
    const dropped = done(withoutJob(content, brakk, "warrior"));
    expect(dropped.jobs).toEqual(["adventurer"]);
    expect(dropped.skills).toEqual({ "first-aid": 1 });
    expect(dropped.loadout).toEqual(["first-aid"]);
    expect(pointsSummary(content, dropped).left).toBe(11);
    expect(validateBuild(content, dropped)).toEqual([]);
  });

  it("Warrior cannot be dropped while the character is a Knight", () => {
    const knight = preset("knight-shield-wall");
    expect(jobOption(knight, "warrior")).toMatchObject({ held: true, canDrop: false });
    expect(refusal(withoutJob(content, knight, "warrior"))).toBe(
      "Knight builds on Warrior; drop Knight first.",
    );
  });

  it("dropping Knight turns Cleave back into Swipe in the loadout", () => {
    const knight = preset("knight-shield-wall");
    const dropped = done(withoutJob(content, knight, "knight"));
    expect(dropped.skills.cleave).toBeUndefined();
    expect(dropped.skills.guard).toBeUndefined();
    expect(dropped.loadout).toEqual(["swipe", "charge", "provoke", "crushing-blow", "first-aid"]);
    expect(validateBuild(content, dropped)).toEqual([]);
  });

  it("a secret job is not offered until the character holds it", () => {
    const secret = contentWith((c) => {
      const monk = c.jobs.find((j) => j.id === "monk")!;
      monk.hidden = true;
      monk.unlock = "Win a fight without a weapon.";
    });
    const acolyte = character(20, ["acolyte"], {}, secret);
    expect(jobOptions(secret, acolyte).map((o) => o.job.id)).not.toContain("monk");
    // Unlock conditions, like quests, are not tracked in the sandbox.
    const monk = done(withJob(secret, acolyte, "monk"));
    expect(jobOptions(secret, monk).map((o) => o.job.id)).toContain("monk");
    expect(validateBuild(secret, monk)).toEqual([]);
  });

  it("the starting job is never dropped, and a job not held cannot be", () => {
    const tess = character(12, ["warrior"]);
    expect(refusal(withoutJob(content, tess, "adventurer"))).toBe(
      "Every character keeps Adventurer, the starting job.",
    );
    expect(refusal(withoutJob(content, tess, "mage"))).toBe("Tess does not hold Mage.");
  });
});

describe("skill points", () => {
  it("one point learns a skill, more points level it up (D9)", () => {
    let tess = character(12, ["warrior"]);
    expect(skillOption(tess, "swipe")).toMatchObject({ level: 0, maxLevel: 5, canAdd: true });
    tess = done(withSkillPoint(content, tess, "swipe", 1));
    tess = done(withSkillPoint(content, tess, "swipe", 1));
    expect(tess.skills).toEqual({ swipe: 2 });
    expect(skillOption(tess, "swipe")).toMatchObject({ level: 2, canAdd: true, canRemove: true });
    expect(pointsSummary(content, tess)).toMatchObject({ spent: 2, left: 10 });
  });

  it("a skill stops at its highest level", () => {
    const tess = character(12, ["warrior"], { swipe: 5 });
    expect(skillOption(tess, "swipe")).toMatchObject({
      canAdd: false,
      addBlocker: "Swipe is already at its highest level (5).",
    });
    expect(refusal(withSkillPoint(content, tess, "swipe", 1))).toBe(
      "Swipe is already at its highest level (5).",
    );
  });

  it("a level 12 character cannot spend a 13th point", () => {
    const tess = character(12, ["warrior"], { swipe: 5, charge: 5, toughness: 2 });
    expect(refusal(withSkillPoint(content, tess, "toughness", 1))).toBe(
      "Tess has no skill points left: a level 12 character has 12.",
    );
  });

  it("a job stops taking points at its cap, even with points left", () => {
    const tess = character(20, ["warrior"], { swipe: 5, charge: 5, toughness: 5 });
    expect(pointsSummary(content, tess).left).toBe(5);
    expect(skillOption(tess, "provoke")).toMatchObject({
      canAdd: false,
      addBlocker: "Warrior already has 15 points, the most that job takes.",
    });
    // The points left can still go to another job.
    expect(done(withSkillPoint(content, tess, "first-aid", 1)).skills["first-aid"]).toBe(1);
  });

  it("Provoke unlocks once Toughness is at level 2", () => {
    let tess = character(12, ["warrior"], { toughness: 1 });
    expect(skillOption(tess, "provoke").addBlocker).toBe(
      "Provoke needs Toughness at level 2; Tess has it at level 1.",
    );
    tess = done(withSkillPoint(content, tess, "toughness", 1));
    expect(skillOption(tess, "provoke").canAdd).toBe(true);
    expect(done(withSkillPoint(content, tess, "provoke", 1)).skills.provoke).toBe(1);
  });

  it("Toughness cannot go below level 2 while Provoke is learned", () => {
    const tess = character(12, ["warrior"], { toughness: 3, provoke: 1 });
    const once = done(withSkillPoint(content, tess, "toughness", -1));
    expect(once.skills.toughness).toBe(2);
    expect(refusal(withSkillPoint(content, once, "toughness", -1))).toBe(
      "Provoke needs Toughness at level 2; take the points out of Provoke first.",
    );
  });

  it("a Warrior cannot learn another job's skills", () => {
    const tess = character(12, ["warrior"]);
    expect(refusal(withSkillPoint(content, tess, "heal", 1))).toBe(
      "Heal belongs to the Acolyte job, which Tess does not hold.",
    );
    // The options of a job not held explain the same thing.
    expect(skillOptions(content, tess, "acolyte").every((o) => !o.canAdd)).toBe(true);
    // By default the options cover the jobs held, the job's innate signature included.
    const own = skillOptions(content, tess).filter((o) => o.skill.job !== undefined);
    expect(own.map((o) => o.skill.id)).toEqual([
      "first-aid",
      "shoulder-barge",
      "stone-throw",
      "sand-in-the-eyes",
      "leg-sweep",
      "fire-flask",
      "second-wind",
      "keen-eye",
      "quick-feet",
      "swipe",
      "charge",
      "toughness",
      "provoke",
      "crushing-blow",
    ]);
  });

  it("points cannot be spent on gear skills, and nothing is taken from an unlearned skill", () => {
    const tess = character(12, ["warrior"]);
    expect(refusal(withSkillPoint(content, tess, "shield-block", 1))).toBe(
      "Shield Block cannot be learned with skill points.",
    );
    expect(refusal(withSkillPoint(content, tess, "swipe", -1))).toBe(
      "Tess has no points in Swipe.",
    );
    expect(refusal(withSkillPoint(content, tess, "fly", 1))).toBe('Unknown skill "fly".');
  });

  it("taking the last point back unlearns the skill and removes it from the loadout", () => {
    let tess = character(12, ["warrior"], { swipe: 1, charge: 1 });
    tess = done(withLoadoutSkill(content, tess, "swipe"));
    tess = done(withLoadoutSkill(content, tess, "charge"));
    tess = done(withSkillPoint(content, tess, "swipe", -1));
    expect(tess.skills).toEqual({ charge: 1 });
    expect(tess.loadout).toEqual(["charge"]);
  });

  it("an innate skill shows at level 1 and takes no points either way", () => {
    const withInnate = contentWith((c) => {
      const toughness = c.skills.find((s) => s.id === "toughness")!;
      toughness.innate = true;
      toughness.maxLevel = 1;
      c.skills.find((s) => s.id === "provoke")!.prerequisites = [{ skill: "toughness", level: 1 }];
    });
    const tess = character(12, ["warrior"], {}, withInnate);
    expect(skillOption(tess, "toughness", withInnate)).toMatchObject({
      level: 1,
      canAdd: false,
      addBlocker: "Toughness comes with the Warrior job; no points can be spent on it.",
      canRemove: false,
      removeBlocker: "Toughness comes with the Warrior job; it holds no points.",
    });
    // It still opens what it is a prerequisite of.
    expect(skillOption(tess, "provoke", withInnate).canAdd).toBe(true);
  });
});

describe("evolving a skill (D7, D9, D10)", () => {
  const squire = () => character(20, ["warrior", "knight"]);

  it("Cleave cannot be learned without a level of Swipe", () => {
    expect(skillOption(squire(), "cleave").addBlocker).toBe(
      "Cleave is the evolved form of Swipe; Tess needs at least one level of Swipe first.",
    );
    expect(refusal(withSkillPoint(content, squire(), "cleave", 1))).toContain("evolved form");
  });

  it("the first point in Cleave replaces Swipe in the loadout and keeps Swipe's levels", () => {
    let tess = squire();
    for (let i = 0; i < 3; i++) tess = done(withSkillPoint(content, tess, "swipe", 1));
    tess = done(withSkillPoint(content, tess, "charge", 1));
    tess = done(withLoadoutSkill(content, tess, "charge"));
    tess = done(withLoadoutSkill(content, tess, "swipe"));

    tess = done(withSkillPoint(content, tess, "cleave", 1));
    expect(tess.skills).toEqual({ swipe: 3, charge: 1, cleave: 1 });
    expect(tess.loadout).toEqual(["charge", "cleave"]);
    expect(validateBuild(content, tess)).toEqual([]);

    // Swipe still levels up under Cleave (D10), but no longer goes in the loadout.
    tess = done(withSkillPoint(content, tess, "swipe", 1));
    expect(tess.skills.swipe).toBe(4);
    expect(refusal(withLoadoutSkill(content, tess, "swipe"))).toBe(
      "Tess's Swipe has become Cleave; equip Cleave instead.",
    );
    expect(loadoutOptions(content, tess).map((o) => o.skill.id)).toEqual(["charge", "cleave"]);
  });

  it("Swipe cannot be unlearned while Cleave stands on it", () => {
    const tess = character(20, ["warrior", "knight"], { swipe: 2, cleave: 1 });
    const one = done(withSkillPoint(content, tess, "swipe", -1));
    expect(one.skills.swipe).toBe(1);
    expect(skillOption(one, "swipe")).toMatchObject({
      canRemove: false,
      removeBlocker: "Cleave is the evolved form of Swipe; take the points out of Cleave first.",
    });
    expect(refusal(withSkillPoint(content, one, "swipe", -1))).toContain("Cleave");
  });

  it("taking the last point out of Cleave puts Swipe back in the loadout", () => {
    let tess = character(20, ["warrior", "knight"], { swipe: 2, cleave: 1 });
    tess = done(withLoadoutSkill(content, tess, "cleave"));
    tess = done(withSkillPoint(content, tess, "cleave", -1));
    expect(tess.skills).toEqual({ swipe: 2 });
    expect(tess.loadout).toEqual(["swipe"]);
  });
});

describe("loadout (D20)", () => {
  it("only learned active skills are offered, and each is equipped once", () => {
    let tess = character(12, ["warrior"], { swipe: 1, toughness: 2, provoke: 1 });
    expect(loadoutOptions(content, tess).map((o) => [o.skill.id, o.equipped, o.canEquip])).toEqual([
      ["swipe", false, true],
      ["provoke", false, true],
    ]);
    tess = done(withLoadoutSkill(content, tess, "swipe"));
    expect(tess.loadout).toEqual(["swipe"]);
    expect(loadoutOptions(content, tess)[0]).toMatchObject({
      equipped: true,
      canEquip: false,
      equipBlocker: "Swipe is already in the loadout.",
    });
    expect(refusal(withLoadoutSkill(content, tess, "swipe"))).toBe(
      "Swipe is already in the loadout.",
    );
  });

  it("a passive, an unlearned skill and an unknown skill are refused", () => {
    const tess = character(12, ["warrior"], { toughness: 1 });
    expect(refusal(withLoadoutSkill(content, tess, "toughness"))).toBe(
      "Toughness is not an active skill: it works without a loadout slot.",
    );
    expect(refusal(withLoadoutSkill(content, tess, "charge"))).toBe("Tess has not learned Charge.");
    expect(refusal(withLoadoutSkill(content, tess, "fly"))).toBe('Unknown skill "fly".');
  });

  it("a sixth active skill does not fit", () => {
    let tess = character(12, ["warrior", "acolyte"], {
      "first-aid": 1,
      swipe: 1,
      charge: 1,
      toughness: 2,
      provoke: 1,
      heal: 1,
      blessing: 1,
    });
    for (const skill of ["first-aid", "swipe", "charge", "provoke", "heal"]) {
      tess = done(withLoadoutSkill(content, tess, skill));
    }
    expect(refusal(withLoadoutSkill(content, tess, "blessing"))).toBe(
      "The loadout is full: Tess takes 5 active skills into a fight. Remove one first.",
    );
    // Making room works.
    tess = done(withoutLoadoutSkill(content, tess, "swipe"));
    expect(done(withLoadoutSkill(content, tess, "blessing")).loadout).toEqual([
      "first-aid",
      "charge",
      "provoke",
      "heal",
      "blessing",
    ]);
  });

  it("removing a skill from the loadout keeps it learned", () => {
    const brakk = preset("warrior-sword-and-board");
    const without = done(withoutLoadoutSkill(content, brakk, "charge"));
    expect(without.loadout).toEqual(["swipe", "provoke", "crushing-blow", "first-aid"]);
    expect(without.skills.charge).toBe(3);
    expect(refusal(withoutLoadoutSkill(content, without, "charge"))).toBe(
      "Charge is not in the loadout.",
    );
  });
});

describe("gear", () => {
  it("shows what sits in each slot, with both ring slots and two-handed weapons in both hands", () => {
    const brakk = preset("warrior-sword-and-board");
    const slots = equipmentBySlot(content, brakk);
    expect(slots.map((s) => s.slot.id)).toEqual(content.slots.map((s) => s.id));
    const names = (slotId: string, build: CharacterBuild = brakk) =>
      equipmentBySlot(content, build)
        .find((s) => s.slot.id === slotId)!
        .items.map((i) => i?.item.name ?? null);
    expect(names("main-hand")).toEqual(["Short Sword"]);
    expect(names("off-hand")).toEqual(["Wooden Shield"]);
    expect(names("hands")).toEqual([null]);
    expect(names("ring")).toEqual([null, null]);

    const archer = preset("thief-archer");
    expect(names("main-hand", archer)).toEqual(["Longbow"]);
    expect(names("off-hand", archer)).toEqual(["Longbow"]);
    const wizard = preset("wizard-storm");
    expect(names("ring", wizard)).toEqual(["Copper Ring", "Copper Ring"]);
  });

  it("equipping a bow, which takes both hands, unequips the sword and the shield", () => {
    const brakk = preset("warrior-sword-and-board");
    const archer = done(withItem(content, brakk, item("shortbow", "uncommon", "long")));
    expect(archer.equipment.map((e) => e.item)).toEqual([
      "leather-cap",
      "leather-vest",
      "leather-boots",
      "shortbow",
    ]);
    expect(validateBuild(content, archer)).toEqual([]);
  });

  it("a Warrior's spear takes the sword's place and leaves the shield", () => {
    const brakk = preset("warrior-sword-and-board");
    const lancer = done(withItem(content, brakk, item("spear")));
    const held = lancer.equipment.map((e) => e.item);
    expect(held).toEqual(expect.arrayContaining(["spear", "wooden-shield"]));
    expect(held).not.toContain("short-sword");
    expect(validateBuild(content, lancer)).toEqual([]);
  });

  it("a weapon none of somebody's jobs can fight with is refused, and says which job can", () => {
    const tess = character(12);
    expect(refusal(withItem(content, tess, item("greatsword")))).toBe(
      "Tess can't fight with the Greatsword: it takes the Master at Arms job.",
    );
    expect(refusal(withItem(content, tess, item("spear")))).toBe(
      "Tess can't fight with the Spear: it takes the Warrior job.",
    );
    // What the first job allows stays allowed after a job change.
    const warrior = character(12, ["warrior"]);
    for (const weapon of ["short-sword", "shortbow", "fire-staff", "spear"])
      expect(done(withItem(content, warrior, item(weapon))).equipment).toHaveLength(1);
  });

  it("a job cannot be dropped with a weapon in hand that only it allows", () => {
    const armed = (weapon: string) =>
      done(withItem(content, character(12, ["warrior"]), item(weapon)));
    expect(refusal(withoutJob(content, armed("spear"), "warrior"))).toBe(
      "Only Warrior lets Tess fight with the Spear; put it away first.",
    );
    expect(done(withoutJob(content, armed("short-sword"), "warrior")).jobs).toEqual(["adventurer"]);
  });

  it("equipping a shield unequips a two-handed weapon", () => {
    const archer = preset("thief-archer");
    const shielded = done(withItem(content, archer, item("wooden-shield")));
    expect(shielded.equipment.map((e) => e.item)).not.toContain("longbow");
    expect(shielded.equipment.map((e) => e.item)).toContain("wooden-shield");
  });

  it("a robe replaces both the vest and the leggings", () => {
    let tess = character(12);
    tess = done(withItem(content, tess, item("leather-vest")));
    tess = done(withItem(content, tess, item("leather-leggings")));
    tess = done(withItem(content, tess, item("apprentice-robe")));
    expect(tess.equipment.map((e) => e.item)).toEqual(["apprentice-robe"]);
  });

  it("a third ring replaces the one worn longest, unless told which to replace", () => {
    let tess = character(12);
    tess = done(withItem(content, tess, item("copper-ring", "uncommon", "of-strength")));
    tess = done(withItem(content, tess, item("copper-ring", "uncommon", "of-insight")));
    expect(tess.equipment).toHaveLength(2);

    const third = item("copper-ring", "uncommon", "of-swiftness");
    expect(done(withItem(content, tess, third)).equipment.map((e) => e.affixes[0])).toEqual([
      "of-insight",
      "of-swiftness",
    ]);
    expect(
      done(withItem(content, tess, third, { replace: 1 })).equipment.map((e) => e.affixes[0]),
    ).toEqual(["of-strength", "of-swiftness"]);
    expect(refusal(withItem(content, tess, third, { replace: 5 }))).toBe(
      "There is no equipped item to replace.",
    );
  });

  it("an equipped item's rarity and affixes are changed by replacing it in place", () => {
    const brakk = preset("warrior-sword-and-board");
    const better = done(
      withItem(content, brakk, item("short-sword", "rare", "barbed", "heavy"), { replace: 0 }),
    );
    expect(better.equipment[0]).toEqual(item("short-sword", "rare", "barbed", "heavy"));
    expect(better.equipment.slice(1)).toEqual(brakk.equipment.slice(1));
  });

  it("an item that is not well formed is refused, with the reason", () => {
    const tess = character(12);
    expect(refusal(withItem(content, tess, item("leather-boots", "common", "of-swiftness")))).toBe(
      "Leather Boots is Common, so it carries no affix, not 1.",
    );
    expect(refusal(withItem(content, tess, item("leather-boots", "uncommon", "barbed")))).toBe(
      'The affix "Barbed" does not fit Leather Boots; it goes on: Main hand.',
    );
    expect(refusal(withItem(content, tess, item("spear", "rare", "long", "long")))).toBe(
      'Spear carries the affix "Long" twice.',
    );
    expect(refusal(withItem(content, tess, item("excalibur")))).toBe('Unknown item "excalibur".');
  });

  it("unequipping takes one item off and leaves the rest", () => {
    const brakk = preset("warrior-sword-and-board");
    const offHand = equipmentBySlot(content, brakk).find((s) => s.slot.id === "off-hand")!;
    const shield = offHand.items[0]!;
    const without = done(withoutItem(content, brakk, shield.index));
    expect(without.equipment.map((e) => e.item)).toEqual([
      "short-sword",
      "leather-cap",
      "leather-vest",
      "leather-boots",
    ]);
    expect(refusal(withoutItem(content, without, 9))).toBe("There is no equipped item there.");
  });

  it("an active skill granted by gear leaves the loadout with the item", () => {
    const hornShield = contentWith((c) => {
      c.items.find((i) => i.id === "wooden-shield")!.grantsSkills = ["shield-block", "war-cry"];
    });
    let tess = character(12, ["warrior"], {}, hornShield);
    expect(refusal(withLoadoutSkill(hornShield, tess, "war-cry"))).toBe(
      "Tess has not learned War Cry.",
    );
    tess = done(withItem(hornShield, tess, item("wooden-shield")));
    expect(loadoutOptions(hornShield, tess).map((o) => o.skill.id)).toEqual(["war-cry"]);
    tess = done(withLoadoutSkill(hornShield, tess, "war-cry"));
    expect(validateBuild(hornShield, tess)).toEqual([]);

    // Unequipping the shield, or pushing it out with a two-handed weapon, removes the skill.
    expect(done(withoutItem(hornShield, tess, 0)).loadout).toEqual([]);
    expect(done(withItem(hornShield, tess, item("shortbow"))).loadout).toEqual([]);
  });

  it("lists the items that go in a slot and the affixes an item can carry", () => {
    expect(itemOptions(content, "off-hand").map((i) => i.id)).toEqual(
      content.items.filter((i) => i.occupies.includes("off-hand")).map((i) => i.id),
    );
    expect(itemOptions(content, "ring").map((i) => i.id)).toEqual(["copper-ring"]);

    const forSpear = affixOptions(content, "spear").map((a) => a.id);
    expect(forSpear).toContain("long");
    expect(forSpear).toContain("smouldering"); // main hand or off hand
    expect(forSpear).not.toContain("of-swiftness"); // feet, legs, ring
    // A robe covers body and legs, so it takes the affixes of both.
    const forRobe = affixOptions(content, "apprentice-robe").map((a) => a.id);
    expect(forRobe).toEqual(expect.arrayContaining(["of-the-bear", "of-swiftness", "of-devotion"]));
    expect(affixOptions(content, "excalibur")).toEqual([]);
  });
});

describe("any sequence of accepted changes", () => {
  /**
   * The real data plus what it does not have yet: an innate skill, an active
   * skill granted by gear, and a third-tier job with two parents whose skills
   * evolve skills of both branches.
   */
  const stress = contentWith((c) => {
    c.skills.push(
      {
        id: "battle-instinct",
        name: "Battle Instinct",
        job: "warrior",
        kind: "passive",
        maxLevel: 1,
        prerequisites: [],
        innate: true,
        description: "A Warrior signature mechanic.",
      },
      {
        id: "holy-cleave",
        name: "Holy Cleave",
        job: "paladin",
        kind: "active",
        maxLevel: 3,
        prerequisites: [],
        evolves: "cleave",
        description: "Cleave, blessed.",
        move: {
          shape: { type: "circle", radius: 2 },
          power: 1.5,
          windup: 0.2,
          recover: 0.3,
          cooldown: 6,
        },
      },
      {
        id: "sanctuary",
        name: "Sanctuary",
        job: "paladin",
        kind: "active",
        maxLevel: 3,
        prerequisites: [{ skill: "holy-cleave", level: 1 }],
        evolves: "heal",
        description: "Heal, as an area.",
        move: {
          shape: { type: "circle", radius: 4 },
          power: 0,
          windup: 0.3,
          recover: 0.3,
          side: "allies",
          heals: 0.2,
          cooldown: 12,
        },
      },
    );
    c.jobs.push({
      id: "paladin",
      name: "Paladin",
      tier: 3,
      parents: ["knight", "priest"],
      requirements: { level: 18 },
      maxPoints: 4,
      weapons: [],
      signature: "A test job with two parents.",
      statBonuses: [],
    });
    c.items.find((i) => i.id === "wooden-shield")!.grantsSkills = ["shield-block", "war-cry"];
  });

  it("(the test data is itself valid)", () => {
    expect(validateContent(stress).issues).toEqual([]);
  });

  const randomItem = (rng: Rng, c: Content): ItemInstance => {
    const base = rng.pick(c.items);
    const rarity = rng.pick(c.rarities);
    const affixes = rng
      .shuffle(affixOptions(c, base.id))
      .slice(0, rarity.affixCount)
      .map((a) => a.id);
    return { item: base.id, rarity: rarity.id, affixes };
  };

  /** What monsters alone can do is tried too, but not so often that nothing else is. */
  const learnable = (c: Content) => c.skills.filter((s) => s.job !== undefined);

  const randomChange = (rng: Rng, c: Content, build: CharacterBuild): BuildEdit => {
    const skill = () => rng.pick(rng.chance(0.2) ? c.skills : learnable(c)).id;
    switch (rng.int(0, 11)) {
      case 0:
        return withLevel(c, build, rng.int(1, 30));
      case 1:
      case 2:
        return withJob(c, build, rng.pick(c.jobs).id);
      case 3:
        return withoutJob(c, build, rng.pick(c.jobs).id);
      case 4:
      case 5:
      case 6:
        return withSkillPoint(c, build, skill(), 1);
      case 7:
        return withSkillPoint(c, build, skill(), -1);
      case 8:
        return withLoadoutSkill(c, build, skill());
      case 9:
        return withoutLoadoutSkill(c, build, skill());
      case 10:
        return withItem(
          c,
          build,
          randomItem(rng, c),
          rng.chance(0.2) ? { replace: rng.int(0, 3) } : {},
        );
      default:
        return withoutItem(c, build, rng.int(0, 8));
    }
  };

  /** The options must promise exactly what the changes then do. */
  const expectOptionsToAgree = (c: Content, build: CharacterBuild) => {
    for (const option of jobOptions(c, build)) {
      expect(withJob(c, build, option.job.id).ok, `take ${option.job.id}`).toBe(option.canTake);
      expect(withoutJob(c, build, option.job.id).ok, `drop ${option.job.id}`).toBe(option.canDrop);
      expect(option.takeBlocker === null).toBe(option.canTake);
      expect(option.dropBlocker === null).toBe(option.canDrop);
    }
    for (const job of c.jobs) {
      for (const option of skillOptions(c, build, job.id)) {
        const id = option.skill.id;
        expect(withSkillPoint(c, build, id, 1).ok, `add ${id}`).toBe(option.canAdd);
        expect(withSkillPoint(c, build, id, -1).ok, `remove ${id}`).toBe(option.canRemove);
      }
    }
    for (const option of loadoutOptions(c, build)) {
      expect(withLoadoutSkill(c, build, option.skill.id).ok, option.skill.id).toBe(option.canEquip);
      expect(build.loadout.includes(option.skill.id)).toBe(option.equipped);
    }
  };

  for (const [label, c] of [
    ["the game data", content],
    ["data with innate, gear-granted and two-parent cases", stress],
  ] as const) {
    it(`keeps a legal build legal, never touches its input, and matches the options (${label})`, () => {
      let accepted = 0;
      const reached = { secondJob: false, evolution: false, fullLoadout: false, twoRings: false };
      for (let seed = 1; seed <= 30; seed++) {
        const rng = createRng(seed);
        let build = frozen(emptyBuild(c, { id: "walker", name: "Walker", level: 20 }));
        for (let step = 0; step < 800; step++) {
          const edit = randomChange(rng, c, build);
          if (!edit.ok) {
            expect(edit.error).toMatch(/^\S.*[.]$/);
            continue;
          }
          accepted++;
          expect(edit.build).not.toBe(build);
          build = frozen(edit.build);
          expect(validateBuild(c, build), `seed ${seed}, step ${step}`).toEqual([]);
          if (step % 20 === 0) expectOptionsToAgree(c, build);

          reached.secondJob ||= build.jobs.length >= 3;
          reached.evolution ||= c.skills.some((s) => s.evolves && (build.skills[s.id] ?? 0) > 0);
          reached.fullLoadout ||= build.loadout.length === c.rules.loadoutLimit;
          reached.twoRings ||= build.equipment.filter((e) => e.item === "copper-ring").length === 2;
        }
      }
      // The walk really went places.
      expect(accepted).toBeGreaterThan(500);
      expect(reached).toEqual({
        secondJob: true,
        evolution: true,
        fullLoadout: true,
        twoRings: true,
      });
    });
  }
});
