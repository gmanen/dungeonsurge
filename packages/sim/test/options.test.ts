import { partyBuilds } from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { DEFAULT_TARGET } from "../src/balance.ts";
import {
  CUSTOM_PARTY,
  customParty,
  parseOptions,
  partyChoice,
  selectPairings,
  USAGE,
} from "../src/options.ts";
import { content, contentWith, encounterIds, partyIds, presetIds } from "./helpers.ts";

const leaders = presetIds("player");
const companions = presetIds("companion");

describe("pnpm sim options", () => {
  it("default to twenty fights of everything, printed as one table", () => {
    expect(parseOptions([])).toEqual({
      mode: "turn",
      maxSeconds: null,
      seeds: 20,
      encounters: null,
      parties: null,
      level: null,
      custom: null,
      monsters: null,
      units: false,
      ap: false,
      combos: false,
      balance: false,
      target: { min: 55, max: 85 },
      json: false,
      maxRounds: null,
      run: false,
      help: false,
    });
    expect(parseOptions([]).target).toEqual(DEFAULT_TARGET);
  });

  it("read the seed count, the filters and the switches", () => {
    expect(
      parseOptions([
        "--seeds",
        "5",
        "--encounter",
        "rat-cellar, goblin-camp",
        "--party=starter",
        "--level",
        "12",
        "--max-rounds",
        "30",
        "--units",
        "--ap",
        "--combos",
        "--balance",
        "--json",
      ]),
    ).toEqual({
      mode: "turn",
      maxSeconds: null,
      seeds: 5,
      encounters: ["rat-cellar", "goblin-camp"],
      parties: ["starter"],
      level: 12,
      custom: null,
      monsters: null,
      units: true,
      ap: true,
      combos: true,
      balance: true,
      target: DEFAULT_TARGET,
      json: true,
      maxRounds: 30,
      run: false,
      help: false,
    });
  });

  it('accept the "--" pnpm passes along', () => {
    expect(parseOptions(["--", "--seeds", "3"]).seeds).toBe(3);
  });

  it("refuse a seed count that is not a whole number above zero, in words", () => {
    for (const value of ["0", "-2", "1.5", "many"]) {
      expect(() => parseOptions([`--seeds=${value}`])).toThrow(
        "--seeds wants a whole number above 0.",
      );
    }
  });

  it("refuse an option that does not exist", () => {
    expect(() => parseOptions(["--speed", "9"])).toThrow(/speed/);
  });

  it("describe every option in the usage text", () => {
    for (const option of [
      "seeds",
      "encounter",
      "party",
      "level",
      "leader",
      "companions",
      "monster-ap",
      "monster-hp",
      "monster-damage",
      "units",
      "ap",
      "combos",
      "balance",
      "target",
      "json",
      "max-rounds",
      "help",
    ]) {
      expect(USAGE).toContain(`--${option}`);
    }
    // The defaults it names are the ones in use.
    expect(USAGE).toContain(`default ${DEFAULT_TARGET.min}-${DEFAULT_TARGET.max}`);
    expect(USAGE.split("\n").every((line) => line.length <= 80)).toBe(true);
  });
});

describe("the details of --ap and --combos", () => {
  it("are asked for one by one: action points, setups and payoffs", () => {
    expect(parseOptions(["--ap"])).toMatchObject({ ap: true, combos: false, units: false });
    expect(parseOptions(["--combos"])).toMatchObject({ ap: false, combos: true, units: false });
  });
});

describe("a what-if on the monsters", () => {
  const whatIf = (...argv: string[]) => parseOptions(argv).monsters;

  it("--monster-ap adds action points to every monster, or takes some away", () => {
    expect(whatIf("--monster-ap", "+1")).toEqual({ actionPoints: 1 });
    expect(whatIf("--monster-ap", "2")).toEqual({ actionPoints: 2 });
    expect(whatIf("--monster-ap=-1")).toEqual({ actionPoints: -1 });
  });

  it("points to take away can be written after a space, as the usage text does", () => {
    expect(whatIf("--monster-ap", "-1")).toEqual({ actionPoints: -1 });
    expect(parseOptions(["--", "--seeds", "3", "--monster-ap", "-2", "--ap"])).toMatchObject({
      seeds: 3,
      monsters: { actionPoints: -2 },
      ap: true,
    });
  });

  it("--monster-hp and --monster-damage are percentages: 120 is a fifth more, 80 a fifth less", () => {
    expect(whatIf("--monster-hp", "120")).toEqual({ hp: 1.2 });
    expect(whatIf("--monster-damage", "80%")).toEqual({ damage: 0.8 });
    expect(whatIf("--monster-hp=150", "--monster-damage=50", "--monster-ap=1")).toEqual({
      actionPoints: 1,
      hp: 1.5,
      damage: 0.5,
    });
  });

  it("one that changes nothing is no what-if at all", () => {
    expect(
      whatIf("--monster-ap", "0", "--monster-hp", "100", "--monster-damage", "100%"),
    ).toBeNull();
    expect(whatIf("--monster-ap", "0", "--monster-hp", "110")).toMatchObject({ hp: 1.1 });
  });

  it("refuses points that are not a whole number, in words", () => {
    for (const value of ["1.5", "lots", "+", "--2", ""]) {
      expect(() => parseOptions([`--monster-ap=${value}`])).toThrow(
        "--monster-ap wants a whole number of action points to add or to take away, like +1 or -1.",
      );
    }
  });

  it("refuses a percentage that is not above zero, in words", () => {
    for (const value of ["0", "-20", "big", "1e3", "5000"]) {
      expect(() => parseOptions([`--monster-hp=${value}`])).toThrow(
        "--monster-hp wants a percentage above 0, like 120 for a fifth more or 80 for a fifth less.",
      );
    }
    expect(() => parseOptions(["--monster-damage", "none"])).toThrow(
      "--monster-damage wants a percentage above 0, like 120 for a fifth more or 80 for a fifth less.",
    );
  });
});

describe("the party of --leader and --companions", () => {
  it("is one character and the companions listed after it", () => {
    expect(parseOptions(["--leader", "brakk", "--companions", "dorn, hale"]).custom).toEqual({
      leader: "brakk",
      companions: ["dorn", "hale"],
    });
  });

  it("may be a leader going alone", () => {
    expect(parseOptions(["--leader=brakk"]).custom).toEqual({ leader: "brakk", companions: [] });
    expect(parseOptions(["--leader=brakk", "--companions="]).custom?.companions).toEqual([]);
  });

  it("needs a leader: companions alone are refused in words", () => {
    expect(() => parseOptions(["--companions", "dorn"])).toThrow(
      "--companions needs --leader: a party is one character of yours and the companions that follow it.",
    );
  });
});

describe("the target of --target", () => {
  it("is two percentages, the lower one first", () => {
    expect(parseOptions(["--target", "60-80"]).target).toEqual({ min: 60, max: 80 });
    expect(parseOptions(["--target= 62.5 - 90 "]).target).toEqual({ min: 62.5, max: 90 });
    expect(parseOptions(["--target", "0-100"]).target).toEqual({ min: 0, max: 100 });
    expect(parseOptions(["--target", "70-70"]).target).toEqual({ min: 70, max: 70 });
  });

  it("turns the balance view on", () => {
    expect(parseOptions(["--target", "60-80"]).balance).toBe(true);
    expect(parseOptions(["--balance"]).balance).toBe(true);
    expect(parseOptions(["--units"]).balance).toBe(false);
  });

  it("is refused in words when it is not a band of percentages", () => {
    for (const value of ["90-10", "abc", "50", "50-120", "-5-10", "55-", "55-85-95", "55%-85%"]) {
      expect(() => parseOptions([`--target=${value}`]), value).toThrow(
        "--target wants two percentages from 0 to 100, the lower one first, like 55-85.",
      );
    }
  });
});

describe("pairings to play", () => {
  const all = { encounters: null, parties: null, level: null, custom: null };
  const ids = (options: Parameters<typeof selectPairings>[1]) => {
    const { encounters, parties } = selectPairings(content, options);
    return { encounters, parties: parties.map((p) => p.id) };
  };

  it("are every encounter with every party by default, in data order", () => {
    expect(ids(all)).toEqual({ encounters: encounterIds, parties: partyIds });
  });

  it("come with who is in each party: its leader, then its companions", () => {
    expect(selectPairings(content, all).parties).toEqual(
      content.parties.map((p) => ({ id: p.id, leader: p.leader, companions: p.companions })),
    );
  });

  it("keep data order whatever the order asked for", () => {
    const wanted = [encounterIds[1]!, encounterIds[0]!];
    expect(ids({ ...all, encounters: wanted }).encounters).toEqual([
      encounterIds[0],
      encounterIds[1],
    ]);
  });

  it("can be narrowed to the encounters recommended for a party level", () => {
    const level = content.encounters.find((e) => e.recommendedLevel !== undefined)!
      .recommendedLevel as number;
    const { encounters } = ids({ ...all, level });
    expect(encounters.length).toBeGreaterThan(0);
    expect(encounters).toEqual(
      content.encounters.filter((e) => e.recommendedLevel === level).map((e) => e.id),
    );
  });

  it("refuse an id the data does not have and list the ones it has", () => {
    expect(() => ids({ ...all, encounters: ["moon"] })).toThrow(
      `There is no encounter "moon". Known: ${encounterIds.join(", ")}.`,
    );
    expect(() => ids({ ...all, parties: ["nobody"] })).toThrow(
      `There is no party "nobody". Known: ${partyIds.join(", ")}.`,
    );
  });

  it("refuse filters that leave nothing to play", () => {
    expect(() => ids({ ...all, level: 99 })).toThrow("No encounter matches these options.");
    expect(() => ids({ ...all, parties: [] })).toThrow("No party matches these options.");
  });

  const custom = { leader: leaders[0]!, companions: [companions[0]!] };

  it("with --leader, the party made on the command line is played alone", () => {
    const { encounters, parties } = selectPairings(content, { ...all, custom });
    expect(encounters).toEqual(encounterIds);
    expect(parties).toEqual([{ id: CUSTOM_PARTY, ...custom }]);
  });

  it("with --leader and --party, the parties named are played too, the custom one last", () => {
    const wanted = [partyIds[1]!, partyIds[0]!];
    expect(ids({ ...all, parties: wanted, custom }).parties).toEqual([
      partyIds[0],
      partyIds[1],
      CUSTOM_PARTY,
    ]);
    expect(() => ids({ ...all, parties: ["nobody"], custom })).toThrow(/no party "nobody"/);
  });
});

describe("a party made on the command line", () => {
  const leader = leaders[0]!;
  const [first, second] = companions as [string, string];

  it("is checked against the data: the test needs two companions to choose from", () => {
    expect(leaders.length).toBeGreaterThan(0);
    expect(companions.length).toBeGreaterThanOrEqual(2);
  });

  it("is a character of the player's with companions, as many as a party has room for", () => {
    const room = content.rules.party.size - 1;
    const followers = companions.slice(0, room);
    expect(customParty(content, { leader, companions: followers })).toEqual({
      id: "custom",
      leader,
      companions: followers,
    });
    expect(customParty(content, { leader, companions: [] }).companions).toEqual([]);
  });

  it("cannot be led by a companion", () => {
    expect(() => customParty(content, { leader: first, companions: [] })).toThrow(
      `"${first}" is a companion: it follows a leader, it cannot be one. ` +
        `Characters that can lead a party: ${leaders.join(", ")}.`,
    );
  });

  it("cannot take one of the player's characters as a companion", () => {
    const other = leaders.at(-1)!;
    expect(() => customParty(content, { leader, companions: [first, other] })).toThrow(
      `"${other}" is not a companion: the player plays one character, the leader. ` +
        `Companions: ${companions.join(", ")}.`,
    );
  });

  it("cannot take more companions than a party has room for", () => {
    // A party of two: the leader and one companion.
    const small = contentWith((c) => {
      c.rules.party.size = 2;
    });
    expect(() => customParty(small, { leader, companions: [first, second] })).toThrow(
      "A party holds 2 characters, so its leader takes 1 companion at most: --companions lists 2.",
    );
    expect(customParty(small, { leader, companions: [second] }).companions).toEqual([second]);
  });

  it("cannot take the same companion twice", () => {
    expect(() => customParty(content, { leader, companions: [first, first] })).toThrow(
      `"${first}" is listed twice: a companion joins a party once.`,
    );
  });

  it("names the presets it could have meant when an id is unknown", () => {
    expect(() => customParty(content, { leader: "nobody", companions: [] })).toThrow(
      `There is no preset "nobody". Characters that can lead a party: ${leaders.join(", ")}.`,
    );
    expect(() => customParty(content, { leader, companions: ["ghost"] })).toThrow(
      `There is no preset "ghost". Companions: ${companions.join(", ")}.`,
    );
  });

  it("takes another name when the data already has a party called custom", () => {
    const taken = contentWith((c) => {
      c.parties.push({ ...c.parties[0]!, id: "custom" });
    });
    expect(customParty(taken, { leader, companions: [] }).id).toBe("custom-2");
  });

  it("is handed to the simulation as builds, leader first, like a party from the data", () => {
    const party = content.parties[0]!;
    expect(partyChoice(content, party)).toEqual({
      id: party.id,
      builds: partyBuilds(content, party.id),
    });
    const mine = partyChoice(content, customParty(content, { leader, companions: [first] }));
    expect(mine.id).toBe("custom");
    expect(mine.builds.map((b) => b.id)).toEqual([leader, first]);
  });
});
