/** What makes a character build legal: points, jobs, skills, loadout and gear. */
import type { CharacterBuild, Content, ItemInstance } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { validateBuild, validateItemInstance } from "../src/index.ts";
import { content } from "./helpers.ts";

/** Tess: a level 12 Warrior with nothing spent or equipped. Override what the test is about. */
const tess = (overrides: Partial<CharacterBuild> = {}): CharacterBuild => ({
  id: "tess",
  name: "Tess",
  level: 12,
  jobs: ["adventurer", "warrior"],
  skills: {},
  loadout: [],
  equipment: [],
  ...overrides,
});

const issues = (overrides: Partial<CharacterBuild> = {}, c: Content = content): string[] =>
  validateBuild(c, tess(overrides));

/** The real data with an edit, for rules the real data does not exercise yet. */
const contentWith = (edit: (c: Content) => void): Content => {
  const copy = JSON.parse(JSON.stringify(content)) as Content;
  edit(copy);
  return copy;
};

const job = (id: string) => {
  const found = content.jobs.find((j) => j.id === id);
  if (!found) throw new Error(`no job ${id}`);
  return found;
};

const item = (id: string, rarity = "common", ...affixes: string[]): ItemInstance => ({
  item: id,
  rarity,
  affixes,
});

describe("skill points (D8)", () => {
  it("a level 12 character cannot spend 13 points", () => {
    expect(issues({ skills: { swipe: 5, charge: 5, toughness: 3 } })).toEqual([
      "Tess has spent 13 skill points, but a level 12 character has only 12.",
    ]);
    expect(issues({ skills: { swipe: 5, charge: 5, toughness: 2 } })).toEqual([]);
  });

  it("points can be kept for later", () => {
    expect(issues({ skills: { swipe: 1 } })).toEqual([]);
    expect(issues()).toEqual([]);
  });

  it("the points gained per level come from the rules data", () => {
    const generous = contentWith((c) => (c.rules.character.pointsPerLevel = 2));
    expect(issues({ skills: { swipe: 5, charge: 5, toughness: 3 } }, generous)).toEqual([]);
  });

  it("a level is a whole number of at least 1", () => {
    expect(issues({ level: 0, jobs: ["adventurer"] })).toContain(
      "Tess's level must be a whole number of at least 1.",
    );
    expect(issues({ level: 2.5, jobs: ["adventurer"] })).toContain(
      "Tess's level must be a whole number of at least 1.",
    );
  });
});

describe("jobs", () => {
  it("every character starts as an Adventurer", () => {
    expect(issues({ jobs: ["warrior"] })).toContain("Tess's first job must be Adventurer.");
    expect(issues({ jobs: ["adventurer"] })).toEqual([]);
  });

  it("a Knight must have been a Warrior first", () => {
    expect(issues({ level: 20, jobs: ["adventurer", "knight"] })).toEqual([
      "Knight can only be taken after Warrior.",
    ]);
    expect(issues({ level: 20, jobs: ["adventurer", "warrior", "knight"] })).toEqual([]);
  });

  it("jobs are listed in the order they were taken: Knight cannot come before Warrior", () => {
    expect(issues({ level: 20, jobs: ["adventurer", "knight", "warrior"] })).toEqual([
      "Knight can only be taken after Warrior.",
    ]);
  });

  it("a character below a job's level requirement cannot hold it", () => {
    const first = job("warrior").requirements.level;
    expect(issues({ level: first - 1 })).toEqual([
      `Warrior needs level ${first}; Tess is level ${first - 1}.`,
    ]);
    expect(issues({ level: first })).toEqual([]);

    const second = job("knight").requirements.level;
    const knight = { jobs: ["adventurer", "warrior", "knight"] };
    expect(issues({ ...knight, level: second - 1 })).toEqual([
      `Knight needs level ${second}; Tess is level ${second - 1}.`,
    ]);
    expect(issues({ ...knight, level: second })).toEqual([]);
  });

  it("first jobs open at level 10 and second jobs at level 15 in the sandbox", () => {
    for (const j of content.jobs) {
      expect(j.requirements.level, j.id).toBe([1, 10, 15][j.tier]);
    }
  });

  it("job change quests are not needed in the sandbox", () => {
    expect(job("warrior").requirements.quest).toBeDefined();
    expect(issues()).toEqual([]);
  });

  it("a job cannot be held twice", () => {
    expect(issues({ jobs: ["adventurer", "warrior", "warrior"] })).toEqual([
      "Tess holds Warrior twice.",
    ]);
  });

  it("a job takes no more points than its cap", () => {
    const cap = job("warrior").maxPoints;
    expect(cap).toBe(15);
    const all16 = { swipe: 5, charge: 5, toughness: 5, provoke: 1 };
    expect(issues({ level: 20, skills: all16 })).toEqual([
      "Tess has 16 points in Warrior; that job takes at most 15.",
    ]);
    expect(issues({ level: 20, skills: { ...all16, toughness: 4 } })).toEqual([]);
  });

  it("a character may hold two first jobs: each only needs its own parent", () => {
    expect(issues({ jobs: ["adventurer", "warrior", "acolyte"] })).toEqual([]);
  });

  it("an unknown job is reported", () => {
    expect(issues({ jobs: ["adventurer", "pirate"] })).toEqual(['Unknown job "pirate".']);
  });
});

describe("skills (D9, D10)", () => {
  it("a Warrior cannot put points in Heal, an Acolyte skill", () => {
    expect(issues({ skills: { heal: 1 } })).toEqual([
      "Heal belongs to the Acolyte job, which Tess does not hold.",
    ]);
  });

  it("Swipe stops at level 5", () => {
    expect(issues({ skills: { swipe: 6 } })).toEqual([
      "Swipe is at level 6; its highest level is 5.",
    ]);
    expect(issues({ skills: { swipe: 5 } })).toEqual([]);
  });

  it("Provoke needs Toughness at level 2", () => {
    expect(issues({ skills: { provoke: 1 } })).toEqual([
      "Provoke needs Toughness at level 2; Tess has not learned it.",
    ]);
    expect(issues({ skills: { provoke: 1, toughness: 1 } })).toEqual([
      "Provoke needs Toughness at level 2; Tess has it at level 1.",
    ]);
    expect(issues({ skills: { provoke: 1, toughness: 2 } })).toEqual([]);
  });

  it("no points go into a skill that comes from gear", () => {
    expect(issues({ skills: { "shield-block": 1 } })).toEqual([
      "Shield Block cannot be learned with skill points.",
    ]);
  });

  it("no points go into an innate skill: it comes with the job", () => {
    const withInnate = contentWith((c) => {
      const toughness = c.skills.find((s) => s.id === "toughness")!;
      toughness.innate = true;
      toughness.maxLevel = 1;
    });
    expect(issues({ skills: { toughness: 1 } }, withInnate)).toEqual([
      "Toughness comes with the Warrior job; no points can be spent on it.",
    ]);
  });

  it("an innate skill satisfies a prerequisite without any point", () => {
    const withInnate = contentWith((c) => {
      const toughness = c.skills.find((s) => s.id === "toughness")!;
      toughness.innate = true;
      toughness.maxLevel = 1;
      c.skills.find((s) => s.id === "provoke")!.prerequisites = [{ skill: "toughness", level: 1 }];
    });
    expect(issues({ skills: { provoke: 1 } }, withInnate)).toEqual([]);
  });

  it("points in a skill are a whole number of at least 1", () => {
    expect(issues({ skills: { swipe: 1.5 } })).toEqual([
      "Points in Swipe must be a whole number of at least 1.",
    ]);
    expect(issues({ skills: { swipe: 0 } })).toEqual([
      "Points in Swipe must be a whole number of at least 1.",
    ]);
  });

  it("an unknown skill is reported", () => {
    expect(issues({ skills: { fly: 1 } })).toEqual(['Unknown skill "fly".']);
  });
});

describe("evolved skills (D7, D10)", () => {
  const knight = { level: 20, jobs: ["adventurer", "warrior", "knight"] };

  it("a Knight who knows Swipe can learn Cleave on top of it, and keeps both levels", () => {
    expect(issues({ ...knight, skills: { swipe: 4, cleave: 2 }, loadout: ["cleave"] })).toEqual([]);
  });

  it("Cleave needs the Knight job", () => {
    expect(issues({ level: 20, skills: { swipe: 3, cleave: 1 } })).toEqual([
      "Cleave belongs to the Knight job, which Tess does not hold.",
    ]);
  });

  it("Cleave needs at least one level of Swipe", () => {
    expect(issues({ ...knight, skills: { cleave: 1 } })).toEqual([
      "Cleave is the evolved form of Swipe; Tess needs at least one level of Swipe first.",
    ]);
  });

  it("Swipe cannot be equipped once Cleave has replaced it", () => {
    expect(issues({ ...knight, skills: { swipe: 3, cleave: 1 }, loadout: ["swipe"] })).toEqual([
      "Tess's Swipe has become Cleave; equip Cleave instead.",
    ]);
    expect(issues({ ...knight, skills: { swipe: 3 }, loadout: ["swipe"] })).toEqual([]);
  });
});

describe("loadout (D20)", () => {
  // Seven active skills, learned by a level 12 Warrior who is also an Acolyte.
  const versatile = {
    jobs: ["adventurer", "warrior", "acolyte"],
    skills: {
      "first-aid": 1,
      swipe: 1,
      charge: 1,
      toughness: 2,
      provoke: 1,
      heal: 2,
      blessing: 1,
      smite: 1,
    },
  };

  it("a character takes at most five active skills into a fight", () => {
    const five = ["first-aid", "swipe", "charge", "provoke", "heal"];
    expect(issues({ ...versatile, loadout: five })).toEqual([]);
    expect(issues({ ...versatile, loadout: [...five, "smite"] })).toEqual([
      "Tess equips 6 active skills; the limit is 5.",
    ]);
  });

  it("the limit comes from the rules data", () => {
    const strict = contentWith((c) => (c.rules.loadoutLimit = 2));
    expect(issues({ ...versatile, loadout: ["swipe", "charge", "heal"] }, strict)).toEqual([
      "Tess equips 3 active skills; the limit is 2.",
    ]);
  });

  it("a passive like Toughness is always on and takes no loadout slot", () => {
    expect(issues({ skills: { toughness: 2 }, loadout: ["toughness"] })).toEqual([
      "Toughness is not an active skill: it works without a loadout slot.",
    ]);
  });

  it("a skill must be learned before it is equipped", () => {
    expect(issues({ loadout: ["swipe"] })).toEqual(["Tess has not learned Swipe."]);
    expect(issues({ skills: { swipe: 1 }, loadout: ["swipe"] })).toEqual([]);
  });

  it("a skill is equipped once", () => {
    expect(issues({ skills: { swipe: 1 }, loadout: ["swipe", "swipe"] })).toEqual([
      "Swipe is in Tess's loadout twice.",
    ]);
  });

  it("an active skill granted by gear can be equipped while the item is worn", () => {
    const hornShield = contentWith((c) => {
      c.items.find((i) => i.id === "wooden-shield")!.grantsSkills = ["shield-block", "war-cry"];
    });
    const shield = { equipment: [item("wooden-shield")] };
    expect(issues({ ...shield, loadout: ["war-cry"] }, hornShield)).toEqual([]);
    expect(issues({ loadout: ["war-cry"] }, hornShield)).toEqual(["Tess has not learned War Cry."]);
  });

  it("an unknown skill is reported", () => {
    expect(issues({ loadout: ["fly"] })).toEqual(['Unknown skill "fly".']);
  });
});

describe("gear slots (D11)", () => {
  it("a two-handed bow and a shield cannot both be equipped", () => {
    expect(issues({ equipment: [item("shortbow"), item("wooden-shield")] })).toEqual([
      "Tess cannot equip Shortbow and Wooden Shield together: there is room for 1 in the Off hand slot.",
    ]);
  });

  it("a one-handed sword and a shield can", () => {
    expect(issues({ equipment: [item("short-sword"), item("wooden-shield")] })).toEqual([]);
  });

  it("only one weapon fits the main hand", () => {
    expect(issues({ equipment: [item("short-sword"), item("kept-sword")] })).toEqual([
      "Tess cannot equip Short Sword and Jorun's Sword together: there is room for 1 in the Main hand slot.",
    ]);
  });

  it("a weapon takes a job that fights with it, a companion's among companions", () => {
    expect(issues({ equipment: [item("dagger")] })).toEqual([
      "Tess can't fight with the Dagger: it takes the Thief job.",
    ]);
    expect(issues({ jobs: ["marksman"], equipment: [item("short-sword")] })).toEqual([
      "Tess can't fight with the Short Sword: it takes the Shieldbearer job.",
    ]);
  });

  it("two rings fit, a third does not", () => {
    const ring = item("copper-ring");
    expect(issues({ equipment: [ring, ring] })).toEqual([]);
    expect(issues({ equipment: [ring, ring, ring] })).toEqual([
      "Tess cannot equip Copper Ring, Copper Ring and Copper Ring together: there is room for 2 in the Ring slot.",
    ]);
  });

  it("a robe covers body and legs, so nothing else goes on either", () => {
    expect(issues({ equipment: [item("apprentice-robe"), item("leather-leggings")] })).toEqual([
      "Tess cannot equip Apprentice Robe and Leather Leggings together: there is room for 1 in the Legs slot.",
    ]);
    expect(issues({ equipment: [item("apprentice-robe"), item("leather-vest")] })).toEqual([
      "Tess cannot equip Apprentice Robe and Leather Vest together: there is room for 1 in the Body slot.",
    ]);
    expect(issues({ equipment: [item("leather-vest"), item("leather-leggings")] })).toEqual([]);
  });

  it("a full set fits: every slot once and both rings", () => {
    expect(
      issues({
        equipment: [
          item("short-sword"),
          item("tower-shield"),
          item("iron-helm"),
          item("chain-mail"),
          item("iron-gauntlets"),
          item("leather-leggings"),
          item("leather-boots"),
          item("silver-amulet"),
          item("copper-ring"),
          item("copper-ring"),
        ],
      }),
    ).toEqual([]);
  });
});

describe("rarity and affixes (D12, D19)", () => {
  // Affixes that all fit a spear, enough for the highest rarity.
  const spearAffixes = ["long", "heavy", "barbed", "venomous"];

  it("an item carries exactly the number of affixes of its rarity: 0, 1, 2, 3, 4", () => {
    expect(content.rarities.map((r) => r.affixCount)).toEqual([0, 1, 2, 3, 4]);
    for (const rarity of content.rarities) {
      const n = rarity.affixCount;
      expect(
        issues({ equipment: [item("spear", rarity.id, ...spearAffixes.slice(0, n))] }),
      ).toEqual([]);
      const tooMany = issues({
        equipment: [item("spear", rarity.id, ...spearAffixes.slice(0, n), "snaring")],
      });
      expect(tooMany, rarity.id).toHaveLength(1);
      expect(tooMany[0]).toContain(`Spear is ${rarity.name}`);
      if (n > 0) {
        expect(
          issues({ equipment: [item("spear", rarity.id, ...spearAffixes.slice(0, n - 1))] }),
          rarity.id,
        ).toHaveLength(1);
      }
    }
  });

  it("a common item has no affix and an uncommon one has exactly one", () => {
    expect(validateItemInstance(content, item("spear", "common", "long"))).toEqual([
      "Spear is Common, so it carries no affix, not 1.",
    ]);
    expect(validateItemInstance(content, item("spear", "uncommon"))).toEqual([
      "Spear is Uncommon, so it carries exactly 1 affix, not 0.",
    ]);
    expect(validateItemInstance(content, item("spear", "rare", "long"))).toEqual([
      "Spear is Rare, so it carries exactly 2 affixes, not 1.",
    ]);
  });

  it("Barbed goes on a weapon, not on boots", () => {
    expect(issues({ equipment: [item("leather-boots", "uncommon", "barbed")] })).toEqual([
      'The affix "Barbed" does not fit Leather Boots; it goes on: Main hand.',
    ]);
    expect(issues({ equipment: [item("short-sword", "uncommon", "barbed")] })).toEqual([]);
  });

  it("an affix fits a multi-slot item through any slot it covers", () => {
    // "of Swiftness" goes on legs; plate armor covers body and legs.
    expect(issues({ equipment: [item("plate-armor", "uncommon", "of-swiftness")] })).toEqual([]);
  });

  it("the same affix cannot be on one item twice", () => {
    expect(issues({ equipment: [item("spear", "rare", "long", "long")] })).toEqual([
      'Spear carries the affix "Long" twice.',
    ]);
  });

  it("two items can carry the same affix", () => {
    const ring = item("copper-ring", "uncommon", "of-insight");
    expect(issues({ equipment: [ring, ring] })).toEqual([]);
  });

  it("unknown items, rarities and affixes are reported", () => {
    expect(issues({ equipment: [item("excalibur")] })).toEqual(['Unknown item "excalibur".']);
    expect(issues({ equipment: [item("spear", "mythic")] })).toEqual(['Unknown rarity "mythic".']);
    expect(issues({ equipment: [item("spear", "uncommon", "of-doom")] })).toEqual([
      'Unknown affix "of-doom".',
    ]);
  });
});

describe("a build with several problems", () => {
  it("lists every one of them", () => {
    const found = issues({
      level: 3,
      skills: { swipe: 6, heal: 1 },
      loadout: ["charge"],
      equipment: [item("shortbow"), item("wooden-shield", "uncommon")],
    });
    expect(found).toEqual([
      "Tess has spent 7 skill points, but a level 3 character has only 3.",
      "Warrior needs level 10; Tess is level 3.",
      "Swipe is at level 6; its highest level is 5.",
      "Heal belongs to the Acolyte job, which Tess does not hold.",
      "Tess has not learned Charge.",
      "Wooden Shield is Uncommon, so it carries exactly 1 affix, not 0.",
      "Tess cannot equip Shortbow and Wooden Shield together: there is room for 1 in the Off hand slot.",
    ]);
  });
});
