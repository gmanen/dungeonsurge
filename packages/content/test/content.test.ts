import { describe, expect, it } from "vitest";
import {
  jobStatBonuses,
  loadContent,
  rawContent,
  skillAttributes,
  validateContent,
} from "../src/index.ts";
import { issuesFor } from "./helpers.ts";

describe("game data", () => {
  it("is valid", () => {
    const result = validateContent(rawContent);
    expect(result.issues).toEqual([]);
    expect(() => loadContent()).not.toThrow();
  });

  it("matches the decisions log", () => {
    const c = loadContent();
    expect(c.stats.map((s) => s.id)).toEqual(["str", "dex", "agi", "con", "int", "spi"]); // D18
    expect(c.rarities.map((r) => r.affixCount)).toEqual([0, 1, 2, 3, 4]); // D19
    expect(c.rules.loadoutLimit).toBe(5); // D20
    expect(c.slots.find((s) => s.id === "ring")?.count).toBe(2); // D11
  });
});

describe("validation catches broken edits", () => {
  it("rejects unknown keys (typos)", () => {
    expect(issuesFor((d) => (d.jobs[0].parnets = []))).not.toEqual([]);
  });

  it("rejects duplicate ids", () => {
    expect(issuesFor((d) => d.skills.push({ ...d.skills[0] }))).toContainEqual(
      expect.stringContaining("duplicate id"),
    );
  });

  it("rejects unknown parent jobs and loops", () => {
    expect(issuesFor((d) => (d.jobs[1].parents = ["nobody"]))).toContainEqual(
      expect.stringContaining("unknown parent"),
    );
    expect(
      issuesFor((d) => {
        const warrior = d.jobs.find((j: any) => j.id === "warrior");
        warrior.parents = ["knight"];
        warrior.tier = 3;
      }),
    ).toContainEqual(expect.stringContaining("loop"));
  });

  it("requires a single root job", () => {
    expect(issuesFor((d) => (d.jobs[1].parents = []))).toContainEqual(
      expect.stringContaining("exactly one root"),
    );
  });

  it("rejects prerequisites from another job tree or above max level", () => {
    const provoke = (d: any) => d.skills.find((s: any) => s.id === "provoke");
    expect(
      issuesFor((d) => (provoke(d).prerequisites = [{ skill: "heal", level: 1 }])),
    ).toContainEqual(expect.stringContaining("another job tree"));
    expect(
      issuesFor((d) => (provoke(d).prerequisites = [{ skill: "toughness", level: 9 }])),
    ).toContainEqual(expect.stringContaining("above its max"));
  });

  it("only allows evolutions of skills from earlier jobs", () => {
    expect(
      issuesFor((d) => (d.skills.find((s: any) => s.id === "cleave").evolves = "firebolt")),
    ).toContainEqual(expect.stringContaining("not an earlier job"));
  });

  it("rejects unknown stats and slots", () => {
    expect(issuesFor((d) => (d.monsters[0].stats.luk = 3))).toContainEqual(
      expect.stringContaining('unknown stat "luk"'),
    );
    expect(issuesFor((d) => (d.items[0].occupies = ["tail"]))).toContainEqual(
      expect.stringContaining('unknown slot "tail"'),
    );
  });

  it("rejects decreasing affix counts", () => {
    expect(issuesFor((d) => (d.rarities[4].affixCount = 1))).toContainEqual(
      expect.stringContaining("fewer affixes"),
    );
  });
});

describe("validation of M1 combat data", () => {
  it("rejects on-hit affixes naming unknown statuses or terrains", () => {
    const barbed = (d: any) => d.affixes.find((a: any) => a.id === "barbed");
    expect(issuesFor((d) => (barbed(d).effects[0].apply.status = "itchy"))).toContainEqual(
      expect.stringContaining('unknown status "itchy"'),
    );
  });

  it("rejects encounters with units outside the arena, on walls or stacked", () => {
    expect(
      issuesFor((d) => (d.encounters[0].monsters[0].position = { q: 9, r: 0 })),
    ).toContainEqual(expect.stringContaining("outside the arena"));
    expect(
      issuesFor((d) => (d.encounters[0].monsters[0].position = d.encounters[0].blocked[0])),
    ).toContainEqual(expect.stringContaining("blocked hex"));
    expect(
      issuesFor(
        (d) => (d.encounters[0].monsters[1].position = d.encounters[0].monsters[0].position),
      ),
    ).toContainEqual(expect.stringContaining("shares a hex"));
    expect(issuesFor((d) => (d.encounters[0].monsters[0].monster = "dragon"))).toContainEqual(
      expect.stringContaining('unknown monster "dragon"'),
    );
  });

  it("rejects presets and parties with unknown references", () => {
    expect(issuesFor((d) => d.presets[0].loadout.push("fly"))).toContainEqual(
      expect.stringContaining('unknown skill "fly"'),
    );
    expect(issuesFor((d) => (d.presets[0].equipment[0].item = "excalibur"))).toContainEqual(
      expect.stringContaining('unknown item "excalibur"'),
    );
    expect(issuesFor((d) => d.parties[0].companions.push("nobody"))).toContainEqual(
      expect.stringContaining('unknown preset "nobody"'),
    );
  });

  it("rejects elites with job skills, and badly formed innate skills", () => {
    expect(
      issuesFor(
        (d) => (d.encounters[0].monsters[0].elite = { name: "Old Gnawer", extraSkills: ["heal"] }),
      ),
    ).toContainEqual(expect.stringContaining("uses job skill"));
    expect(
      issuesFor((d) => (d.skills.find((s: any) => s.id === "swipe").innate = true)),
    ).toContainEqual(expect.stringContaining("innate skills are passives or reactions"));
  });

  it("rejects an unarmed attack with an unknown stat", () => {
    expect(issuesFor((d) => (d.rules.combat.unarmed.stat = "luk"))).toContainEqual(
      expect.stringContaining("rules.combat.unarmed"),
    );
  });
});

describe("job stat bonuses", () => {
  it("follows the per-point pattern and repeats it (GDD 6.1 Warrior example)", () => {
    const warrior = loadContent().jobs.find((j) => j.id === "warrior")!;
    // 1st point +1 STR, 2nd +1 DEX, 3rd +2 CON, then the pattern repeats.
    expect(jobStatBonuses(warrior, 3)).toEqual({ str: 1, dex: 1, con: 2 });
    expect(jobStatBonuses(warrior, 4)).toEqual({ str: 2, dex: 1, con: 2 });
    expect(jobStatBonuses(warrior, 0)).toEqual({});
  });
});

describe("skill scaling", () => {
  it("stacks an evolved skill on its base (D10: Swipe into Cleave)", () => {
    const c = loadContent();
    const cleave = c.skills.find((s) => s.id === "cleave")!;
    const attrs = skillAttributes(c, cleave, { swipe: 5, cleave: 3 });
    // Swipe levels still raise the first hit.
    expect(attrs.damageMultiplier).toBeCloseTo(1.4);
    // Cleave levels raise the chain share.
    expect(attrs.chainRatio).toBeCloseTo(0.6);
    expect(attrs.chainTargets).toBe(2);
  });
});

describe("looks", () => {
  it("a monster without a figure, or with a colour that is none, is refused", () => {
    expect(issuesFor((d) => delete d.monsters[0].figure).join(" ")).toContain("figure");
    expect(issuesFor((d) => (d.monsters[0].figure.skin = "greenish")).join(" ")).toContain("skin");
  });

  it("a prop without a model and a job with half its colours are refused", () => {
    expect(issuesFor((d) => delete d.props[0].model).join(" ")).toContain("model");
    expect(issuesFor((d) => (d.jobs[0].colors = { main: "#ffffff" })).join(" ")).toContain("trim");
  });
});
