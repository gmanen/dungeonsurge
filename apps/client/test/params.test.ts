import { partyMembers } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { formatParams, parseParams } from "../src/params.ts";
import {
  defaultModel,
  EMPTY,
  fightChoice,
  LEVEL_GAP_WARNING,
  levelText,
  levelWarning,
  matchingParty,
  modelFromParams,
  paramsFromModel,
  partyLevel,
  partyOf,
  randomSeed,
  setupProblems,
  slotProblems,
  type SetupModel,
} from "../src/setup/model.ts";
import { content } from "./helpers.ts";

describe("deep link parameters", () => {
  it("reads a full link", () => {
    expect(parseParams("?encounter=goblin-camp&party=starter&seed=7&auto=1&speed=4")).toEqual({
      encounter: "goblin-camp",
      party: "starter",
      seed: 7,
      auto: true,
      speed: 4,
    });
  });

  it("reads a build per slot, with - for an empty slot", () => {
    expect(parseParams("?builds=mage-fire,-,thief-daggers").builds).toEqual([
      "mage-fire",
      "-",
      "thief-daggers",
    ]);
  });

  it("ignores what it cannot use", () => {
    expect(parseParams("")).toEqual({});
    expect(parseParams("?seed=abc&speed=fast&encounter=")).toEqual({});
    expect(parseParams("?speed=-3")).toEqual({});
    expect(parseParams("?speed=1000").speed).toBe(16);
    expect(parseParams("?seed=12.9").seed).toBe(12);
  });

  it("treats auto=0 as off and a bare auto as on", () => {
    expect(parseParams("?auto=0").auto).toBe(false);
    expect(parseParams("?auto=false").auto).toBe(false);
    expect(parseParams("?auto").auto).toBe(true);
    expect(parseParams("?auto=1").auto).toBe(true);
  });

  it("writes a link that reads back the same", () => {
    const params = { encounter: "goblin-camp", party: "starter", seed: 7, auto: true, speed: 4 };
    expect(formatParams(params)).toBe("?encounter=goblin-camp&party=starter&seed=7&auto=1&speed=4");
    expect(parseParams(formatParams(params))).toEqual(params);
    const builds = { encounter: "rat-cellar", builds: ["a", "-", "b"], seed: 1 };
    expect(parseParams(formatParams(builds))).toEqual(builds);
    expect(formatParams({})).toBe("");
  });
});

describe("setup choices", () => {
  const encounter = content.encounters[0]?.id ?? "";
  const party = content.parties[0];

  it("defaults to the first encounter and the first party, ready to start", () => {
    const model = defaultModel(content);
    expect(model.encounter).toBe(encounter);
    expect(model.slots).toHaveLength(content.rules.party.size);
    expect(partyOf(content, model).map((b) => b.id)).toEqual(
      party && partyMembers(party).slice(0, content.rules.party.size),
    );
    expect(setupProblems(content, model)).toEqual([]);
    expect(matchingParty(content, model)).toBe(party?.id);
  });

  it("a link with a valid encounter starts the fight; one without opens the setup screen", () => {
    const linked = modelFromParams(content, { encounter, seed: 42, auto: true, speed: 4 });
    expect(linked.start).toBe(true);
    expect(linked.notes).toEqual([]);
    expect(linked.model).toMatchObject({ encounter, seed: 42, auto: true, speed: 4 });
    expect(fightChoice(content, linked.model)).toMatchObject({ encounter, seed: 42 });

    expect(modelFromParams(content, { seed: 42 }).start).toBe(false);
    expect(modelFromParams(content, { seed: 42 }).model.seed).toBe(42);
  });

  it("says what is wrong with a link instead of starting a broken fight", () => {
    const unknown = modelFromParams(content, { encounter: "no-such-place", party: "nobody" });
    expect(unknown.start).toBe(false);
    expect(unknown.notes).toEqual([
      'Unknown encounter "no-such-place".',
      'Unknown party "nobody".',
    ]);
    const build = modelFromParams(content, { encounter, builds: ["no-such-build"] });
    expect(build.start).toBe(false);
    expect(build.notes).toEqual(['Unknown preset "no-such-build".']);
  });

  it("takes builds slot by slot and leaves the rest empty", () => {
    const preset = content.presets[0];
    if (!preset) throw new Error("the data has no preset");
    const { model, start } = modelFromParams(content, { encounter, builds: ["-", preset.id] });
    expect(model.slots[0]).toEqual(EMPTY);
    expect(model.slots[1]).toEqual({ kind: "preset", id: preset.id });
    expect(partyOf(content, model)).toEqual([preset]);
    expect(start).toBe(true);
    expect(paramsFromModel(content, model)?.builds?.slice(0, 2)).toEqual(["-", preset.id]);
  });

  it("refuses an empty party", () => {
    const model: SetupModel = {
      ...defaultModel(content),
      slots: defaultModel(content).slots.map(() => EMPTY),
    };
    expect(setupProblems(content, model)).toContain("Pick at least one character.");
  });

  it("shows the rules core's problems with a build", () => {
    const preset = content.presets[0];
    if (!preset) throw new Error("the data has no preset");
    const loadout = Array.from({ length: content.rules.loadoutLimit + 1 }, () => "x");
    const problems = slotProblems(content, { kind: "custom", build: { ...preset, loadout } });
    expect(problems.length).toBeGreaterThan(0);
    expect(slotProblems(content, { kind: "preset", id: preset.id })).toEqual([]);
    expect(slotProblems(content, { kind: "preset", id: "gone" })).toEqual([
      'Unknown preset "gone".',
    ]);
  });

  it("links a party by its id, and cannot link a custom build", () => {
    const model = defaultModel(content);
    expect(paramsFromModel(content, { ...model, seed: 9 })).toEqual({
      encounter,
      party: party?.id,
      seed: 9,
    });
    const preset = content.presets[0];
    if (!preset) throw new Error("the data has no preset");
    const custom: SetupModel = {
      ...model,
      slots: [{ kind: "custom", build: { ...preset, name: "Edited" } }, ...model.slots.slice(1)],
    };
    expect(paramsFromModel(content, custom)).toBeNull();
    expect(matchingParty(content, custom)).toBeNull();
  });

  it("gives a party's level as one number, or as a range when its members differ", () => {
    const preset = content.presets[0];
    if (!preset) throw new Error("the data has no preset");
    const at = (level: number) => ({ ...preset, level });
    expect(partyLevel([])).toBeNull();
    expect(partyLevel([at(12), at(12)])).toEqual({ min: 12, max: 12, average: 12 });
    expect(partyLevel([at(10), at(20), at(12)])).toEqual({ min: 10, max: 20, average: 14 });
    expect(levelText({ min: 12, max: 12 })).toBe("level 12");
    expect(levelText({ min: 10, max: 20 })).toBe("levels 10 to 20");
  });

  it("warns when the party is far from the level the encounter is tuned for, without blocking", () => {
    const tuned = content.encounters.find((e) => e.recommendedLevel !== undefined);
    const preset = content.presets[0];
    if (!tuned || tuned.recommendedLevel === undefined || !preset) {
      throw new Error("the data has no encounter with a recommended level");
    }
    const level = tuned.recommendedLevel;
    const partyAt = (partyLevel: number): SetupModel => ({
      ...defaultModel(content),
      encounter: tuned.id,
      slots: [{ kind: "custom", build: { ...preset, level: partyLevel } }],
    });

    expect(levelWarning(content, partyAt(level))).toBeNull();
    expect(levelWarning(content, partyAt(level + LEVEL_GAP_WARNING - 1))).toBeNull();
    expect(levelWarning(content, partyAt(level + LEVEL_GAP_WARNING))).toBe(
      `The party is level ${level + LEVEL_GAP_WARNING}; ${tuned.name} is tuned for level ${level}. Expect an easy fight.`,
    );
    const low = Math.max(1, level - LEVEL_GAP_WARNING);
    expect(levelWarning(content, partyAt(low))).toBe(
      `The party is level ${low}; ${tuned.name} is tuned for level ${level}. Expect a very hard fight.`,
    );
    // Nobody picked, or no such encounter: nothing to compare.
    expect(levelWarning(content, { ...partyAt(low), slots: [EMPTY] })).toBeNull();
    expect(levelWarning(content, { ...partyAt(low), encounter: "nowhere" })).toBeNull();
  });

  it("every party in the data is at its level, and warned about only where it is out of its depth", () => {
    for (const party of content.parties) {
      for (const encounter of content.encounters) {
        const { model } = modelFromParams(content, { encounter: encounter.id, party: party.id });
        const levels = partyLevel(partyOf(content, model));
        if (!levels || encounter.recommendedLevel === undefined) continue;
        const far = Math.abs(levels.average - encounter.recommendedLevel) >= LEVEL_GAP_WARNING;
        expect(levelWarning(content, model) !== null, `${party.id} in ${encounter.id}`).toBe(far);
        // A warning never stops the fight from starting.
        expect(setupProblems(content, model)).toEqual([]);
      }
    }
  });

  it("draws seeds as positive whole numbers", () => {
    expect(randomSeed(() => 0)).toBe(1);
    expect(randomSeed(() => 0.999999999)).toBe(999_999);
  });
});
