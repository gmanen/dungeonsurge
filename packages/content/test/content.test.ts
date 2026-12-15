import { describe, expect, it } from "vitest";
import { loadContent, rawContent, skillAttributes, validateContent } from "../src/index.ts";

/** Deep copy of the real data, for mutation tests. */
const clone = () => structuredClone(rawContent) as unknown as Record<string, any>;

const issuesFor = (mutate: (data: Record<string, any>) => void): string[] => {
  const data = clone();
  mutate(data);
  return validateContent(data).issues;
};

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
