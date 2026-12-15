import { describe, expect, it } from "vitest";
import { loadContent, skillAttributeNames } from "../src/index.ts";
import { issuesFor } from "./helpers.ts";

const skill = (d: Record<string, any>, id: string) => d.skills.find((s: any) => s.id === id);
const status = (d: Record<string, any>, id: string) => d.statuses.find((s: any) => s.id === id);
const terrain = (d: Record<string, any>, id: string) => d.terrains.find((t: any) => t.id === id);
const contains = (text: string) => expect.stringContaining(text);

describe("skill effects in the data", () => {
  it("every active skill says what it does, and every reaction when it fires", () => {
    const c = loadContent();
    for (const s of c.skills) {
      if (s.kind === "active") expect(s.effects?.length, s.id).toBeGreaterThan(0);
      if (s.kind === "reaction") expect(s.reaction, s.id).toBeDefined();
    }
    expect(issuesFor((d) => delete skill(d, "heal").effects)).toContainEqual(
      contains("active skills need effects"),
    );
    expect(issuesFor((d) => delete skill(d, "guard").reaction)).toContainEqual(
      contains("reaction skills need a reaction"),
    );
  });

  it("keeps effects, passive rules and reactions on the right kind of skill", () => {
    expect(
      issuesFor((d) => (skill(d, "toughness").effects = [{ type: "heal", amount: "maxHpBonus" }])),
    ).toContainEqual(contains("only active skills have effects"));
    expect(
      issuesFor((d) => (skill(d, "toughness").requires = [{ type: "noEnemyAdjacent" }])),
    ).toContainEqual(contains("only active skills have requirements"));
    expect(
      issuesFor((d) => (skill(d, "heal").passive = [{ type: "maxHp", amount: "heal" }])),
    ).toContainEqual(contains("only passive skills have passive rules"));
    expect(
      issuesFor((d) => (skill(d, "heal").reaction = { type: "block", ratio: "heal" })),
    ).toContainEqual(contains("only reaction skills have a reaction"));
  });

  it("rejects an effect type the rules core does not know", () => {
    expect(issuesFor((d) => (skill(d, "heal").effects = [{ type: "teleport" }]))).not.toEqual([]);
  });

  it("rejects numbers that name no attribute of the skill", () => {
    expect(issuesFor((d) => (skill(d, "firebolt").effects[0].amount = "dmg"))).toContainEqual(
      contains('skills.firebolt: effects[0] reads unknown attribute "dmg"'),
    );
    // Inside a follow-up, and in a list of multipliers.
    expect(
      issuesFor((d) => skill(d, "swipe").effects[0].onHit[0].multiplier.push("oops")),
    ).toContainEqual(contains('effects[0].onHit[0] reads unknown attribute "oops"'));
    expect(issuesFor((d) => (skill(d, "toughness").passive[0].amount = "hp"))).toContainEqual(
      contains('passive[0] reads unknown attribute "hp"'),
    );
    expect(issuesFor((d) => (skill(d, "shield-block").reaction.ratio = "block"))).toContainEqual(
      contains('the reaction reads unknown attribute "block"'),
    );
  });

  it("lets an evolved skill read the attributes of its base (D10)", () => {
    const c = loadContent();
    const cleave = c.skills.find((s) => s.id === "cleave")!;
    expect("damageMultiplier" in cleave.attributes).toBe(false);
    expect(skillAttributeNames(c, cleave)).toContain("damageMultiplier");
    // Without the link to Swipe, Cleave's first hit has nothing to read.
    expect(issuesFor((d) => delete skill(d, "cleave").evolves)).toContainEqual(
      contains('skills.cleave: effects[0] reads unknown attribute "damageMultiplier"'),
    );
  });

  it("rejects unknown statuses, terrains, stats and tags", () => {
    expect(issuesFor((d) => (skill(d, "provoke").effects[0].status = "angry"))).toContainEqual(
      contains('applies unknown status "angry"'),
    );
    expect(issuesFor((d) => (skill(d, "firebolt").effects[1].terrain = "lava"))).toContainEqual(
      contains('creates unknown terrain "lava"'),
    );
    expect(issuesFor((d) => (skill(d, "heal").effects[0].scalesWith = "luk"))).toContainEqual(
      contains('scales with unknown stat "luk"'),
    );
    expect(issuesFor((d) => (skill(d, "mend-bones").targeting.tag = "dragon"))).toContainEqual(
      contains('targets the tag "dragon"'),
    );
  });

  it("rejects job resources that no passive gives a pool to", () => {
    expect(issuesFor((d) => (skill(d, "smite").effects[1].resource = "rage"))).toContainEqual(
      contains('uses resource "rage"'),
    );
    expect(issuesFor((d) => (skill(d, "smite").requires[0].resource = "rage"))).toContainEqual(
      contains('a requirement uses resource "rage"'),
    );
    expect(issuesFor((d) => (skill(d, "charge").effects[0].gain.resource = "rage"))).toContainEqual(
      contains('uses resource "rage"'),
    );
    // Removing the pool orphans everything that reads the resource.
    expect(
      issuesFor((d) => {
        const devotion = skill(d, "devotion");
        devotion.passive = devotion.passive.filter((rule: any) => rule.type !== "resource");
      }),
    ).toContainEqual(contains('skills.smite: effects[0] uses resource "devotion"'));
  });

  it("rejects job resources that are not in resources.json", () => {
    const without = (id: string) =>
      issuesFor((d) => (d.resources = d.resources.filter((r: any) => r.id !== id)));
    // Everything that names the resource is reported: the pool, what builds it, what spends it.
    expect(without("devotion")).toEqual(
      expect.arrayContaining([
        contains('skills.devotion: passive[0] gives a pool of "devotion", which is not in'),
        contains('skills.devotion: passive[1] uses resource "devotion", which is not in'),
        contains('skills.smite: effects[0] uses resource "devotion", which is not in'),
        contains('skills.smite: effects[1] uses resource "devotion", which is not in'),
        contains('skills.smite: a requirement uses resource "devotion", which is not in'),
      ]),
    );
    expect(without("momentum")).toEqual(
      expect.arrayContaining([
        contains('skills.momentum: passive[0] gives a pool of "momentum", which is not in'),
        contains('skills.momentum: passive[2] uses resource "momentum", which is not in'),
        contains('skills.charge: effects[0] uses resource "momentum", which is not in'),
      ]),
    );
    // A misspelt id in a skill is caught the same way.
    expect(issuesFor((d) => (skill(d, "smite").effects[1].resource = "devotoin"))).toEqual([
      'skills.smite: effects[1] uses resource "devotoin", which is not in resources.json',
    ]);
  });

  it("rejects a resource nobody can hold, a duplicate and one without a colour", () => {
    const rage = { id: "rage", name: "Rage", color: "#aa0000", description: "Built by being hit." };
    expect(issuesFor((d) => d.resources.push(rage))).toEqual([
      "resources.rage: no passive gives units a pool of it",
    ]);
    expect(issuesFor((d) => d.resources.push({ ...d.resources[0] }))).toContainEqual(
      contains('resources: duplicate id "momentum"'),
    );
    expect(issuesFor((d) => delete d.resources[0].color)).not.toEqual([]);
    expect(issuesFor((d) => delete d.resources)).not.toEqual([]);
  });

  it("names every job resource of the starting jobs", () => {
    expect(loadContent().resources.map((r) => r.id)).toEqual(["momentum", "devotion"]);
  });

  it("rejects effects that cannot work with the skill's targeting", () => {
    // Spark Line targets the ground: there is no single "target" unit.
    expect(issuesFor((d) => delete skill(d, "spark-line").effects[0].to)).toContainEqual(
      contains('aims at "target", but the skill targets the ground'),
    );
    expect(issuesFor((d) => skill(d, "provoke").effects.unshift({ type: "dash" }))).toContainEqual(
      contains("needs an enemy target to run to"),
    );
  });
});

describe("status and terrain rules in the data", () => {
  it("rejects unknown flags and rule types", () => {
    expect(issuesFor((d) => (status(d, "root").flags = ["frozen"]))).not.toEqual([]);
    expect(issuesFor((d) => (status(d, "slow").rules = [{ type: "shrink" }]))).not.toEqual([]);
    expect(issuesFor((d) => (status(d, "root").flags = ["root", "root"]))).toContainEqual(
      contains("lists a flag twice"),
    );
  });

  it("rejects a coating with an unknown status, or with another coating", () => {
    const coat = (d: Record<string, any>) => status(d, "poisoned-blade").rules[0];
    expect(issuesFor((d) => (coat(d).status = "venom"))).toContainEqual(
      contains('coats with unknown status "venom"'),
    );
    expect(issuesFor((d) => (coat(d).status = "poisoned-blade"))).toContainEqual(
      contains("which is itself a coating"),
    );
  });

  it("rejects terrain that applies an unknown status", () => {
    expect(
      issuesFor((d) => (terrain(d, "charged-ground").rules[0].status = "zapped")),
    ).toContainEqual(contains('terrains.charged-ground: applies unknown status "zapped"'));
  });

  it("rejects terrain reactions with unknown terrain, with itself or listed twice", () => {
    const reactions = (d: Record<string, any>) => terrain(d, "burning-ground").reactions;
    expect(issuesFor((d) => (reactions(d)[0].with = "swamp"))).toContainEqual(
      contains('reacts with unknown terrain "swamp"'),
    );
    expect(issuesFor((d) => (reactions(d)[0].becomes = "steam"))).toContainEqual(
      contains('becomes unknown terrain "steam"'),
    );
    expect(issuesFor((d) => (reactions(d)[0].with = "burning-ground"))).toContainEqual(
      contains("reacts with itself"),
    );
    expect(issuesFor((d) => reactions(d).push({ ...reactions(d)[0] }))).toContainEqual(
      contains('reacts with "frozen-ground" twice'),
    );
  });

  it("rejects a terrain that costs no movement", () => {
    expect(issuesFor((d) => (terrain(d, "frozen-ground").moveCost = 0))).not.toEqual([]);
  });
});

describe("facing rules", () => {
  it("rejects a flank that starts behind the rear", () => {
    expect(
      issuesFor((d) => (d.rules.combat.facing = { flankFrom: 3, rearFrom: 2 })),
    ).toContainEqual(contains("rules.combat.facing"));
    expect(issuesFor((d) => (d.rules.combat.facing.rearFrom = 4))).not.toEqual([]);
  });
});

describe("job signature mechanics", () => {
  it("each first job, and the Knight, has an innate passive", () => {
    const c = loadContent();
    const innate = (job: string) =>
      c.skills.filter((s) => s.innate && s.job === job).map((s) => s.id);
    expect(innate("warrior")).toEqual(["momentum"]);
    expect(innate("acolyte")).toEqual(["devotion"]);
    expect(innate("mage")).toEqual(["elemental-attunement"]);
    expect(innate("thief")).toEqual(["flanking"]);
    expect(innate("knight")).toEqual(["guard-zone"]);
  });
});

describe("companion jobs in the data (D22)", () => {
  const job = (d: Record<string, any>, id: string) => d.jobs.find((j: any) => j.id === id);
  const companionJob = loadContent().jobs.find((j) => j.holder === "companion")!.id;

  it("stand outside the player's job tree: no parents, a role, a version of a player job", () => {
    expect(issuesFor((d) => (job(d, companionJob).parents = ["adventurer"]))).toContainEqual(
      contains("companion jobs have no parents"),
    );
    expect(issuesFor((d) => delete job(d, companionJob).role)).toContainEqual(
      contains("companion jobs need a role"),
    );
    expect(issuesFor((d) => (job(d, companionJob).versionOf = "pirate"))).toContainEqual(
      contains('is a version of unknown job "pirate"'),
    );
    expect(issuesFor((d) => (job(d, companionJob).versionOf = companionJob))).toContainEqual(
      contains("which is not a player job"),
    );
  });

  it("player jobs carry no companion fields and never build on a companion job", () => {
    expect(issuesFor((d) => (job(d, "warrior").versionOf = "knight"))).toContainEqual(
      contains("only companion jobs have versionOf"),
    );
    expect(issuesFor((d) => (job(d, "warrior").role = "Tank"))).toContainEqual(
      contains("only companion jobs have a role"),
    );
    expect(issuesFor((d) => job(d, "knight").parents.push(companionJob))).toContainEqual(
      contains(`parent "${companionJob}" is a companion job`),
    );
  });

  it("do not count as a second starting job", () => {
    expect(issuesFor((d) => delete job(d, companionJob).holder)).toContainEqual(
      contains("exactly one root job"),
    );
  });
});

describe("skill triggers in the data (D23)", () => {
  const trigger = (type: string, more: object = {}) => [{ type, ...more }];

  it("only active skills that target a unit carry conditions about the target", () => {
    expect(
      issuesFor((d) => (skill(d, "toughness").trigger = trigger("leaderIsRanged"))),
    ).toContainEqual(contains("only active skills have a trigger"));
    expect(
      issuesFor((d) => (skill(d, "frost-nova").trigger = trigger("targetIsLeaderFocus"))),
    ).toContainEqual(contains("is about the target, but the skill targets no unit"));
  });

  it("rejects conditions that name an unknown status, terrain or attribute", () => {
    expect(
      issuesFor(
        (d) =>
          (skill(d, "exploit-weakness").trigger = trigger("targetHasStatus", {
            statuses: ["doomed"],
          })),
      ),
    ).toContainEqual(contains('trigger[0] names unknown status "doomed"'));
    expect(
      issuesFor(
        (d) =>
          (skill(d, "exploit-weakness").trigger = trigger("targetOnTerrain", {
            terrains: ["lava"],
          })),
      ),
    ).toContainEqual(contains('trigger[0] names unknown terrain "lava"'));
    expect(
      issuesFor(
        (d) => (skill(d, "exploit-weakness").trigger = trigger("targetHpBelow", { ratio: "half" })),
      ),
    ).toContainEqual(contains('trigger[0] reads unknown attribute "half"'));
  });

  it("rejects conditions that can never hold for the skill's target", () => {
    expect(
      issuesFor((d) => (skill(d, "exploit-weakness").trigger = trigger("targetIsLeader"))),
    ).toContainEqual(contains("can never hold, the skill targets enemies"));
    expect(
      issuesFor((d) => (skill(d, "heal").trigger = trigger("targetThreatensLeader"))),
    ).toContainEqual(contains("can never hold, the skill targets allies"));
    expect(issuesFor((d) => (skill(d, "exploit-weakness").trigger = []))).not.toEqual([]);
    expect(
      issuesFor((d) => (skill(d, "exploit-weakness").trigger = trigger("onTuesdays"))),
    ).not.toEqual([]);
  });

  it("a cleanse names statuses that exist, and an intercept reads its range from the skill", () => {
    expect(
      issuesFor((d) => (skill(d, "heal").effects = [{ type: "cleanse", statuses: ["doomed"] }])),
    ).toContainEqual(contains('removes unknown status "doomed"'));
    expect(
      issuesFor((d) => (skill(d, "guard-leader").reaction = { type: "intercept", range: "far" })),
    ).toContainEqual(contains('the reaction reads unknown attribute "far"'));
  });

  it("the numbers companions read the fight with are whole and positive", () => {
    expect(issuesFor((d) => (d.rules.companions.rangedReach = 0))).not.toEqual([]);
    expect(issuesFor((d) => delete d.rules.companions.followDistance)).not.toEqual([]);
  });
});
