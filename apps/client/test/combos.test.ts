import { describe, expect, it } from "vitest";
import { comboLinks, partyBuilds, ruleNeeds } from "@dungeonsurge/core";
import { comboGroups, comboParty, ruleStanding, type ComboMember } from "../src/comboText.ts";
import { skillName } from "../src/describe.ts";
import {
  companionPreset,
  content,
  contentWith,
  INVENTED,
  payoffData,
  payoffParty,
  playerPreset,
} from "./helpers.ts";

/** Every party the data proposes, as its combos are read. */
const parties = content.parties.map((party) => ({
  id: party.id,
  members: comboParty(content, partyBuilds(content, party.id)),
}));

function groupOf(data: typeof content, party: readonly ComboMember[], id: string) {
  return comboGroups(data, party).find((group) => group.id === id);
}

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
    const unfinished = { ...playerPreset(), name: "Half Done", loadout: ["no-such-skill"] };
    const members = comboParty(content, [unfinished, companionPreset()]);
    expect(members.map((m) => m.name)).toEqual(["Half Done", companionPreset().name]);
    expect(() => comboGroups(content, members)).not.toThrow();
  });
});

describe("whether a companion's rule is live or idle with the party (D30)", () => {
  const data = payoffData();

  it("a setup rule is live when the leader's loadout pays off on what it applies, and says with which skill", () => {
    const standing = ruleStanding(data, payoffParty(data), 1, INVENTED.mark);
    expect(standing.state).toBe("live");
    expect(standing.text).toBe("Live: your Telling Blow pays off on Marked.");
  });

  it("the same rule goes idle when the payoff leaves the leader's loadout, and says what is missing", () => {
    const standing = ruleStanding(data, payoffParty(data, { blow: false }), 1, INVENTED.mark);
    expect(standing.state).toBe("idle");
    expect(standing.text).toBe("Idle: no skill in your loadout pays off on Marked.");
  });

  it("a rule that waits for a status nobody brings is idle and names the status", () => {
    // A rule of its own, waiting for the invented status: nobody in the data applies it.
    const waiting = contentWith((draft) => {
      const mark = draft.skills.find((s) => s.id === INVENTED.mark);
      if (!mark) throw new Error("no Mark in the invented data");
      mark.trigger = [{ type: "targetHasStatus", statuses: [INVENTED.marked] }];
      mark.effects = [];
    }, data);
    const standing = ruleStanding(waiting, payoffParty(waiting), 1, INVENTED.mark);
    expect(standing.state).toBe("idle");
    expect(standing.text).toBe("Idle: nobody in the party makes an enemy Marked.");
  });

  it("a rule that waits for nothing from the party says so", () => {
    const free = contentWith((draft) => {
      const mark = draft.skills.find((s) => s.id === INVENTED.mark);
      if (!mark) throw new Error("no Mark in the invented data");
      mark.trigger = [{ type: "targetLacksStatus", statuses: [INVENTED.marked] }];
    }, data);
    expect(ruleStanding(free, payoffParty(free), 1, INVENTED.mark).text).toBe(
      "Live: waits for nothing from the party.",
    );
  });

  it("agrees with the core on every rule of every party in the data, in a sentence", () => {
    let rules = 0;
    for (const { members } of parties) {
      const specs = members.map((m) => m.spec);
      members.forEach((member, at) => {
        if (member.spec.role !== "companion") return;
        for (const id of member.spec.loadout) {
          const needs = ruleNeeds(content, specs, at, id);
          const standing = ruleStanding(content, members, at, id);
          const met = needs.every((need) => need.met);
          expect(standing.state, `${member.name}: ${id}`).toBe(met ? "live" : "idle");
          expect(standing.text).toMatch(met ? /^Live: .+\.$/ : /^Idle: .+\.$/);
          // One clause per need when live, one per missing need when idle.
          expect(standing.reasons).toHaveLength(
            met ? needs.length : needs.filter((need) => !need.met).length,
          );
          expect(standing.text).not.toMatch(/undefined|\[object/);
          rules++;
        }
      });
    }
    expect(rules).toBeGreaterThan(0);
  });

  it("a live rule names what the leader does for it", () => {
    // Any trigger link from the leader in the data: its rule is live and names the leader's skill.
    let checked = 0;
    for (const { members } of parties) {
      const specs = members.map((m) => m.spec);
      for (const link of comboLinks(content, specs)) {
        if (link.from.member !== 0 || link.from.skill === null || link.to.how !== "trigger") {
          continue;
        }
        const standing = ruleStanding(content, members, link.to.member, link.to.skill);
        if (standing.state !== "live" || /more\)/.test(standing.text)) continue;
        const sources = comboLinks(content, specs).filter(
          (other) => other.to.member === link.to.member && other.to.skill === link.to.skill,
        );
        // Only the first two sources are spelled out.
        if (sources.indexOf(link) > 1) continue;
        expect(standing.text).toContain(`your ${skillName(content, link.from.skill)}`);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe("the combos of a party, by direction (D28)", () => {
  const data = payoffData();

  it("a companion's setup and the leader's payoff read as one sentence, with what the payoff gives", () => {
    const party = payoffParty(data);
    const companion = party[1]?.name;
    expect(groupOf(data, party, "companionsToLeader")).toMatchObject({
      title: "Your companions set you up",
      lines: [
        `${companion}'s Mark applies Marked: your Telling Blow (+50% damage, 1 action point back) pays off on it.`,
      ],
    });
  });

  it("the two main directions are always there, in that order, each with a title", () => {
    for (const party of [payoffParty(data), payoffParty(data, { blow: false }), []]) {
      const groups = comboGroups(data, party);
      expect(groups.slice(0, 2).map((g) => g.id)).toEqual([
        "companionsToLeader",
        "leaderToCompanions",
      ]);
      expect(groups.slice(0, 2).map((g) => g.title)).toEqual([
        "Your companions set you up",
        "You set your companions up",
      ]);
    }
  });

  it("taking the payoff out of the loadout empties the direction and idles the companion's rule", () => {
    const party = payoffParty(data, { blow: false });
    const companion = party[1]?.name;
    const toLeader = groupOf(data, party, "companionsToLeader");
    expect(toLeader?.lines).toEqual([]);
    expect(toLeader?.note).toMatch(/^No skill in your loadout has a payoff\./);
    expect(groupOf(data, party, "idle")?.lines).toContain(
      `${companion}'s Mark is idle: no skill in your loadout pays off on Marked.`,
    );
    // With the payoff back, the rule is no longer listed as idle.
    const back = groupOf(data, payoffParty(data), "idle")?.lines ?? [];
    expect(back.some((line) => line.includes("Mark is idle"))).toBe(false);
  });

  it("a payoff no companion sets up says which setup is missing", () => {
    // The companion comes without Mark: the loadout pays off on Marked, nobody applies it.
    const [leader] = payoffParty(data);
    const plain = comboParty(data, [companionPreset()]);
    if (!leader) throw new Error("no leader");
    expect(groupOf(data, [leader, ...plain], "companionsToLeader")).toMatchObject({
      lines: [],
      note: "Your loadout pays off on Marked, but no companion here applies it.",
    });
  });

  it("an empty group says something useful: no character yet, or no companion", () => {
    for (const group of comboGroups(content, []).slice(0, 2)) {
      expect(group.lines).toEqual([]);
      expect(group.note).toBe("Choose your character to see what the party does for it.");
    }
    // Alone, a character can still set itself up: only the two directions with companions are empty.
    const alone = comboGroups(content, comboParty(content, [playerPreset()])).slice(0, 2);
    expect(alone.map((g) => g.id)).toEqual(["companionsToLeader", "leaderToCompanions"]);
    for (const group of alone) {
      expect(group.lines).toEqual([]);
      expect(group.note).toBe("No companion comes along: take one to see what it sets up.");
    }
  });

  it("a group never shows empty-handed: lines, or a note in a full sentence", () => {
    for (const { members } of parties) {
      for (const group of comboGroups(content, members)) {
        if (group.lines.length === 0) expect(group.note).toMatch(/^[A-Z].+\.$/);
        for (const line of group.lines) {
          expect(line).toMatch(/^[A-Z].+\.$/);
          expect(line).not.toMatch(/undefined|\[object/);
        }
      }
    }
  });

  it("every link the core finds is told, in the group of its direction", () => {
    for (const { id, members } of parties) {
      const specs = members.map((m) => m.spec);
      const groups = comboGroups(content, members);
      for (const link of comboLinks(content, specs)) {
        const from = link.from.member === 0;
        const to = link.to.member === 0;
        const group = groups.find(
          (g) =>
            g.id ===
            (from && to
              ? "leaderAlone"
              : to
                ? "companionsToLeader"
                : from
                  ? "leaderToCompanions"
                  : "betweenCompanions"),
        );
        const gainer = members[link.to.member];
        const told = group?.lines.some(
          (line) =>
            line.includes(skillName(content, link.to.skill)) &&
            (to || line.includes(gainer?.name ?? "?")),
        );
        expect(told, `${id}: ${JSON.stringify(link)}`).toBe(true);
      }
    }
  });

  it("the rules that sit idle are listed once each, with the reason", () => {
    for (const { members } of parties) {
      const idle = members.flatMap((member, at) =>
        member.spec.role === "companion"
          ? member.spec.loadout.filter(
              (id) => ruleStanding(content, members, at, id).state === "idle",
            )
          : [],
      );
      const lines = groupOf(content, members, "idle")?.lines ?? [];
      expect(lines).toHaveLength(idle.length);
      for (const line of lines) expect(line).toMatch(/ is idle: .+\.$/);
    }
  });

  it("what companions do for each other gets its own group, with the companions' names", () => {
    // A second companion that waits for the mark the first one lays.
    const chained = contentWith((draft) => {
      const mark = draft.skills.find((s) => s.id === INVENTED.mark);
      if (!mark) throw new Error("no Mark in the invented data");
      draft.skills.push({
        ...mark,
        id: "test-follow-up",
        name: "Follow Up",
        effects: [],
        trigger: [{ type: "targetHasStatus", statuses: [INVENTED.marked] }],
      });
    }, data);
    const [leader, first] = payoffParty(chained);
    if (!leader || !first) throw new Error("no party");
    const second: ComboMember = {
      name: "Second",
      spec: {
        ...first.spec,
        skills: { ...first.spec.skills, "test-follow-up": 1 },
        loadout: ["test-follow-up"],
      },
    };
    const group = groupOf(chained, [leader, first, second], "betweenCompanions");
    expect(group?.title).toBe("Companions set each other up");
    expect(group?.lines).toEqual([
      `${first.name}'s Mark applies Marked: Second can then use Follow Up.`,
    ]);

    // A companion that follows up on its own setup is "it", not its name twice.
    const both: ComboMember = {
      name: first.name,
      spec: {
        ...first.spec,
        skills: { ...first.spec.skills, "test-follow-up": 1 },
        loadout: [INVENTED.mark, "test-follow-up"],
      },
    };
    expect(groupOf(chained, [leader, both], "betweenCompanions")?.lines).toEqual([
      `${first.name}'s Mark applies Marked: it can then use Follow Up.`,
    ]);
  });
});
