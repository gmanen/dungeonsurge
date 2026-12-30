import {
  readyBuilds,
  answeredStatuses,
  buildHolder,
  loadContent,
  payoffStatuses,
} from "@dungeonsurge/content";
import { buildUnitSpec, partyBuilds } from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { comboGroups, comboParty, type ComboGroupId, type ComboMember } from "../src/comboText.ts";

const content = loadContent();

/** Somebody who takes exactly these skills into the fight, and nothing on their gear. */
function member(name: string, kind: "player" | "companion", loadout: string[]): ComboMember {
  const preset = readyBuilds(content).find((p) => buildHolder(content, p) === kind);
  if (!preset) throw new Error(`the data has no ${kind} preset`);
  const skills = Object.fromEntries(loadout.map((id) => [id, 1]));
  // Bare of what the weapon does by itself, but where a test is about that.
  const { heavy: _heavy, special: _special, ...spec } = buildUnitSpec(content, preset);
  return { name, spec: { ...spec, loadout, skills, onHit: [] } };
}

const group = (party: ComboMember[], id: ComboGroupId) =>
  comboGroups(content, party).find((g) => g.id === id);

const you = (...loadout: string[]) => member("Brakk", "player", loadout);
const dorn = (...loadout: string[]) => member("Dorn", "companion", loadout);

describe("a party as its combos are read", () => {
  it("lists the player's character first, then its companions, each under its build's name", () => {
    for (const party of content.parties) {
      const builds = partyBuilds(content, party.id);
      const members = comboParty(content, builds);
      expect(members.map((m) => m.name)).toEqual(builds.map((b) => b.name));
      expect(members[0]?.spec.role).toBe("leader");
      expect(members.slice(1).every((m) => m.spec.role === "companion")).toBe(true);
    }
  });

  it("still reads a build that is not legal yet: an unfinished character keeps its place", () => {
    const party = [you("no-such-skill"), dorn("sunder")];
    expect(() => comboGroups(content, party)).not.toThrow();
  });
});

describe("the combos of a party, by direction (D28)", () => {
  it("a companion opens an enemy for the player's payoff, with what the payoff gives", () => {
    expect(group([you("crushing-blow"), dorn("sunder")], "companionsToLeader")?.lines).toEqual([
      "Dorn's Sunder leaves Exposed: your Crushing Blow (70% more damage) pays off on it.",
    ]);
  });

  it("of two openers that suit, a companion uses the first, and the line names the other", () => {
    const lines = (...order: string[]) =>
      group([you("crushing-blow", "swipe"), dorn(...order)], "companionsToLeader")?.lines;
    expect(lines("mark-target", "sunder")).toEqual([
      "Dorn's Mark Target leaves Marked: your Swipe (50% more damage) pays off on it. It comes before Sunder, which would do too.",
    ]);
    expect(lines("sunder", "mark-target")?.[0]).toMatch(/^Dorn's Sunder leaves Exposed/);
  });

  it("an opener the player has no payoff for is not used, so not told", () => {
    const opened = group([you("crushing-blow"), dorn("mark-target")], "companionsToLeader");
    expect(opened?.lines).toEqual([]);
    expect(opened?.note).toBe(
      "What you have pays off on Weak or Exposed, but no companion here opens an enemy with any of them.",
    );
  });

  it("companions follow up on what the player leaves, all of them in one sentence", () => {
    const odo = member("Odo", "companion", ["condemn"]);
    const party = [you("charge"), dorn("exploit-weakness"), odo];
    expect(group(party, "leaderToCompanions")?.lines).toEqual([
      "Your Charge leaves Weak: Dorn can follow up with Exploit Weakness and Odo can follow up with Condemn.",
    ]);
  });

  it("the weapon's heavy attack pays off, and its attacks leave something too", () => {
    const leader = you();
    Object.assign(leader.spec, { heavy: "blade-heavy", special: "parry" });
    const party = [leader, dorn("sunder", "exploit-weakness")];
    expect(group(party, "companionsToLeader")?.lines).toEqual([
      "Dorn's Sunder leaves Exposed: your heavy attack, Crossing cuts (60% more damage) pays off on it.",
    ]);
    expect(group(party, "leaderToCompanions")?.lines).toEqual([
      "Your special attack, Parry leaves Stunned: Dorn can follow up with Exploit Weakness.",
    ]);
  });

  it("what the player's weapon leaves counts as well", () => {
    const leader = you();
    leader.spec.onHit = [
      {
        kind: "on-hit",
        chance: 0.3,
        apply: { type: "status", status: "weak", seconds: 4, potency: 1 },
      },
    ];
    expect(group([leader, dorn("exploit-weakness")], "leaderToCompanions")?.lines).toEqual([
      "Your weapon hits can leave Weak: Dorn can follow up with Exploit Weakness.",
    ]);
  });

  it("says what the companions wait for when the player leaves none of it", () => {
    const party = [you("crushing-blow"), dorn("exploit-weakness")];
    expect(group(party, "leaderToCompanions")).toMatchObject({
      lines: [],
      note: "Nothing in your loadout or on your weapon leaves what your companions follow up on: Weak, Exposed or Stunned.",
    });
  });

  it("the player's own combos have a group only when there are some", () => {
    expect(group([you("charge", "crushing-blow")], "leaderAlone")?.lines).toEqual([
      "Your Charge leaves Weak: your Crushing Blow (70% more damage) pays off on it.",
    ]);
    expect(group([you("charge")], "leaderAlone")).toBeUndefined();
  });

  it("the two main directions are always there, with a sentence when empty", () => {
    const parties = [[], [you("charge")], [dorn("sunder")], [you(), dorn()]];
    for (const party of parties) {
      const groups = comboGroups(content, party);
      expect(groups.map((g) => g.id)).toEqual(["companionsToLeader", "leaderToCompanions"]);
      for (const { lines, note } of groups) {
        expect(lines).toEqual([]);
        expect(note).toMatch(/^[A-Z].*\.$/);
      }
    }
  });

  it("every party in the data has combos both ways, told only of skills that make them", () => {
    const skill = (name: string) => content.skills.find((s) => s.name === name);
    for (const party of content.parties) {
      const members = comboParty(content, partyBuilds(content, party.id));
      const opened = group(members, "companionsToLeader")?.lines ?? [];
      const followed = group(members, "leaderToCompanions")?.lines ?? [];
      expect(opened.length, party.id).toBeGreaterThan(0);
      expect(followed.length, party.id).toBeGreaterThan(0);
      for (const line of opened) {
        const [, opener = "", payoff = ""] = /^\S+ (.+) leaves .*: your (.+?) \(/.exec(line) ?? [];
        expect(skill(opener)?.use?.when, line).toBe("open");
        if (!payoff.startsWith("heavy attack"))
          expect(payoffStatuses(skill(payoff) ?? content.skills[0]!).length, line).toBeGreaterThan(
            0,
          );
      }
      for (const line of followed) {
        const [, answer = ""] = /follow up with (.+?)(?:,| and \S+ can|\.)/.exec(line) ?? [];
        expect(answeredStatuses(skill(answer) ?? content.skills[0]!).length, line).toBeGreaterThan(
          0,
        );
      }
    }
  });
});
