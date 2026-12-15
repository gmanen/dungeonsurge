/** The preset builds and parties of the sandbox: all legal, and different from each other. */
import { indexContent } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  buildUnitSpec,
  createCombat,
  encounterSetup,
  partyBuilds,
  simulateFight,
  validateBuild,
} from "../src/index.ts";
import { content } from "./helpers.ts";

const index = indexContent(content);

/** The highest tier among the jobs a preset holds: 1 = first job, 2 = second job. */
const tierOf = (presetId: string): number =>
  Math.max(...(index.presets.get(presetId)?.jobs ?? []).map((j) => index.jobs.get(j)?.tier ?? 0));

describe("preset builds", () => {
  it.each(content.presets.map((p) => [p.id, p] as const))("%s is a legal build", (_id, build) => {
    expect(validateBuild(content, build)).toEqual([]);
  });

  it("there are at least a dozen, each saying how it plays", () => {
    expect(content.presets.length).toBeGreaterThanOrEqual(12);
    for (const build of content.presets) expect(build.description, build.id).toBeTruthy();
  });

  it("the four starter builds keep their ids", () => {
    expect(content.presets.slice(0, 4).map((p) => p.id)).toEqual([
      "warrior-sword-and-board",
      "acolyte-healer",
      "mage-fire",
      "thief-daggers",
    ]);
    expect(index.parties.get("starter")?.members).toEqual([
      "warrior-sword-and-board",
      "acolyte-healer",
      "mage-fire",
      "thief-daggers",
    ]);
  });

  it("come in two tiers: level 12 with a first job, level 20 with a second job", () => {
    const tiers = new Map<number, number[]>();
    for (const build of content.presets) {
      tiers.set(tierOf(build.id), [...(tiers.get(tierOf(build.id)) ?? []), build.level]);
    }
    expect([...tiers.keys()].sort()).toEqual([1, 2]);
    expect(new Set(tiers.get(1))).toEqual(new Set([12]));
    expect(new Set(tiers.get(2))).toEqual(new Set([20]));
    expect(tiers.get(1)?.length).toBeGreaterThanOrEqual(6);
    expect(tiers.get(2)?.length).toBeGreaterThanOrEqual(4);
  });

  it("two Knights learned Cleave on top of Swipe (D7, D10)", () => {
    const knights = content.presets.filter(
      (p) => p.jobs.includes("knight") && (p.skills.cleave ?? 0) > 0 && (p.skills.swipe ?? 0) > 0,
    );
    expect(knights.length).toBeGreaterThanOrEqual(2);
    for (const knight of knights) {
      const unit = buildUnitSpec(content, knight);
      expect(unit.loadout).toContain("cleave");
      expect(unit.loadout).not.toContain("swipe");
      expect(unit.skills.swipe).toBe(knight.skills.swipe);
    }
  });

  it("play differently: no two fight with the same attack, loadout and on-hit effects", () => {
    const signatures = content.presets.map((build) => {
      const unit = buildUnitSpec(content, build);
      return JSON.stringify([unit.attack, [...unit.loadout].sort(), unit.onHit, unit.armor]);
    });
    expect(new Set(signatures).size).toBe(content.presets.length);
  });

  it("cover melee, reach and ranged weapons, shields and two-handers", () => {
    const units = content.presets.map((build) => buildUnitSpec(content, build));
    const ranges = new Set(units.map((u) => u.attack.range));
    expect(ranges.has(1)).toBe(true); // melee
    expect(ranges.has(3)).toBe(true); // a Long spear
    expect(Math.max(...ranges)).toBeGreaterThanOrEqual(5); // bows
    expect(units.some((u) => u.skills["shield-block"])).toBe(true);
    expect(new Set(units.map((u) => u.attack.stat)).size).toBeGreaterThanOrEqual(3);
    // Every on-hit verb of the affix list shows up somewhere: status, push and terrain.
    expect(new Set(units.flatMap((u) => u.onHit.map((e) => e.apply.type)))).toEqual(
      new Set(["status", "push", "terrain"]),
    );
  });
});

describe("preset parties", () => {
  it("there are at least four, each a full party saying its tactic", () => {
    expect(content.parties.length).toBeGreaterThanOrEqual(4);
    for (const party of content.parties) {
      expect(party.members, party.id).toHaveLength(content.rules.party.size);
      expect(new Set(party.members).size, `${party.id} lists a member twice`).toBe(
        party.members.length,
      );
      expect(party.description, party.id).toBeTruthy();
    }
  });

  it("each party is of one tier, and both tiers have parties", () => {
    const tiers = content.parties.map((party) => {
      const memberTiers = new Set(party.members.map(tierOf));
      expect(memberTiers.size, `${party.id} mixes tiers`).toBe(1);
      return [...memberTiers][0];
    });
    expect(tiers.filter((t) => t === 1).length).toBeGreaterThanOrEqual(2);
    expect(tiers.filter((t) => t === 2).length).toBeGreaterThanOrEqual(2);
  });

  it("every preset belongs to at least one party", () => {
    const used = new Set(content.parties.flatMap((p) => p.members));
    expect(content.presets.filter((p) => !used.has(p.id)).map((p) => p.id)).toEqual([]);
  });

  it("every party can start every encounter and be played by the AI without an illegal command", () => {
    for (const party of content.parties) {
      const builds = partyBuilds(content, party.id);
      for (const encounter of content.encounters) {
        const setup = encounterSetup(content, { encounter: encounter.id, party: builds, seed: 1 });
        const { state } = createCombat(content, setup);
        const players = Object.values(state.units).filter((u) => u.team === "players");
        expect(players.map((u) => u.name)).toEqual(builds.map((b) => b.name));
        for (const unit of players) {
          expect(unit.maxHp, unit.name).toBeGreaterThan(0);
          expect(unit.movement, unit.name).toBeGreaterThan(0);
        }
        expect(() => simulateFight(content, setup), `${party.id} in ${encounter.id}`).not.toThrow();
      }
    }
  }, 60_000);
});
