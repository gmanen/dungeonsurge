import { buildHolder, companionJobs, partyMembers, type Content } from "@dungeonsurge/content";
import { buildUnitSpec } from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { COMBAT_MODES, formatParams, parseParams } from "../src/params.ts";
import {
  companionSlots,
  defaultModel,
  EMPTY,
  fightChoice,
  kindProblem,
  LEADER_SLOT,
  LEVEL_GAP_WARNING,
  levelText,
  levelWarning,
  matchingParty,
  MODE_NAMES,
  modelFromParams,
  paramsFromModel,
  partyLevel,
  partyOf,
  presetsFor,
  randomSeed,
  runChoice,
  setupProblems,
  slotHolder,
  slotProblems,
  slotTitle,
  type SetupModel,
} from "../src/setup/model.ts";
import { companionPreset, content, playerPreset } from "./helpers.ts";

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

  it("reads a build per place in the party, with - for an empty one", () => {
    expect(parseParams("?builds=mage-fire,-,thief-daggers").builds).toEqual([
      "mage-fire",
      "-",
      "thief-daggers",
    ]);
  });

  it("control=all hands the companions to the player; anything else leaves them to the AI", () => {
    expect(parseParams("?control=all").controlCompanions).toBe(true);
    expect(parseParams("?control=ALL").controlCompanions).toBe(true);
    expect(parseParams("?control=leader").controlCompanions).toBe(false);
    expect(parseParams("?control").controlCompanions).toBe(false);
    expect(parseParams("?seed=3").controlCompanions).toBeUndefined();
    expect(formatParams({ encounter: "x", controlCompanions: true })).toBe(
      "?encounter=x&control=all",
    );
    expect(formatParams({ encounter: "x", controlCompanions: false })).toBe("?encounter=x");
    const params = { encounter: "x", party: "y", seed: 2, controlCompanions: true };
    expect(parseParams(formatParams(params))).toEqual(params);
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

  it("takes builds place by place: your character first, then the companions, the rest empty", () => {
    const mine = playerPreset();
    const companion = companionPreset();
    const { model, start, notes } = modelFromParams(content, {
      encounter,
      builds: [mine.id, "-", companion.id],
    });
    expect(notes).toEqual([]);
    expect(model.slots).toHaveLength(content.rules.party.size);
    expect(model.slots[LEADER_SLOT]).toEqual({ kind: "preset", id: mine.id });
    expect(model.slots[1]).toEqual(EMPTY);
    expect(model.slots[2]).toEqual({ kind: "preset", id: companion.id });
    expect(model.slots.slice(3).every((slot) => slot.kind === "empty")).toBe(true);
    // The fight gets the character first: the rules core makes it the leader.
    expect(partyOf(content, model)).toEqual([mine, companion]);
    expect(fightChoice(content, model).party.map((b) => buildUnitSpec(content, b).role)).toEqual([
      "leader",
      "companion",
    ]);
    expect(start).toBe(true);
    expect(paramsFromModel(content, model)?.builds?.slice(0, 3)).toEqual([
      mine.id,
      "-",
      companion.id,
    ]);
  });

  it("a party from the data fills both parts: its leader, then its companions", () => {
    for (const party of content.parties) {
      const { model } = modelFromParams(content, { encounter, party: party.id });
      expect(model.slots[LEADER_SLOT], party.id).toEqual({ kind: "preset", id: party.leader });
      const room = companionSlots(content);
      expect(model.slots.slice(1), party.id).toEqual(
        Array.from({ length: room }, (_, i) => {
          const id = party.companions[i];
          return id === undefined ? EMPTY : { kind: "preset", id };
        }),
      );
      // Every member sits in a slot of its own kind.
      model.slots.forEach((slot, i) => expect(kindProblem(content, i, slot), party.id).toBeNull());
    }
  });

  it("the first slot is the player's character, the others are companions", () => {
    expect(slotHolder(LEADER_SLOT)).toBe("player");
    expect(slotHolder(1)).toBe("companion");
    expect(slotHolder(content.rules.party.size - 1)).toBe("companion");
    expect(companionSlots(content)).toBe(content.rules.party.size - 1);
    expect(slotTitle(LEADER_SLOT)).toBe("Your character");
    expect(slotTitle(2)).toBe("Companion 2");
  });

  it("offers each part the presets of its kind, and every preset to one of them", () => {
    const mine = presetsFor(content, "player");
    const companions = presetsFor(content, "companion");
    expect(mine.length).toBeGreaterThan(0);
    expect(companions.length).toBeGreaterThan(0);
    expect(mine.every((p) => buildHolder(content, p) === "player")).toBe(true);
    expect(companions.every((p) => buildHolder(content, p) === "companion")).toBe(true);
    expect([...mine, ...companions].map((p) => p.id).sort()).toEqual(
      content.presets.map((p) => p.id).sort(),
    );
  });

  it("refuses a fight without the player's character, even with companions chosen", () => {
    const nobody: SetupModel = {
      ...defaultModel(content),
      slots: defaultModel(content).slots.map(() => EMPTY),
    };
    const sentence = "Choose your character: companions do not fight without the one you play.";
    expect(setupProblems(content, nobody)).toEqual([sentence]);

    const alone = modelFromParams(content, { encounter, builds: ["-", companionPreset().id] });
    expect(setupProblems(content, alone.model)).toEqual([sentence]);
    expect(alone.start).toBe(false);
  });

  it("says so when a companion sits where the player's character goes", () => {
    const companion = companionPreset();
    const { model, start } = modelFromParams(content, { encounter, builds: [companion.id] });
    const job = companionJobs(content).find((j) => j.id === companion.jobs[0]);
    expect(setupProblems(content, model)).toEqual([
      `${companion.name} is a companion (${job?.name}), played by the AI: your character needs a build of its own.`,
    ]);
    expect(start).toBe(false);
    expect(kindProblem(content, 1, { kind: "preset", id: companion.id })).toBeNull();
  });

  it("says so when a build of the player's kind sits in a companion slot", () => {
    const mine = playerPreset();
    const { model, start } = modelFromParams(content, { encounter, builds: [mine.id, mine.id] });
    const [problem, ...rest] = setupProblems(content, model);
    expect(rest).toEqual([]);
    expect(problem).toMatch(
      new RegExp(
        `^${mine.name} is not a companion: a companion slot takes a build with a companion job`,
      ),
    );
    // The companion jobs are named from the data.
    for (const job of companionJobs(content)) expect(problem).toContain(job.name);
    expect(start).toBe(false);
    expect(kindProblem(content, LEADER_SLOT, { kind: "preset", id: mine.id })).toBeNull();
    expect(kindProblem(content, 1, EMPTY)).toBeNull();
  });

  it("says how many companions an encounter has room for when there are too many", () => {
    const first = content.encounters[0];
    if (!first) throw new Error("the data has no encounter");
    // The same encounter with room for the player's character and one companion only.
    const tight: Content = {
      ...content,
      encounters: [{ ...first, playerStarts: first.playerStarts.slice(0, 2) }],
    };
    const companion = companionPreset();
    const builds = [playerPreset().id, companion.id, companion.id];
    const { model, start } = modelFromParams(tight, { encounter: first.id, builds });
    expect(setupProblems(tight, model)).toEqual([
      `${first.name} has room for your character and 1 companion; you chose 2 companions.`,
    ]);
    expect(start).toBe(false);
    expect(
      setupProblems(tight, modelFromParams(tight, { builds: builds.slice(0, 2) }).model),
    ).toEqual([]);
  });

  it("drops the builds a link gives beyond the party's size, and says so", () => {
    const companion = companionPreset();
    const builds = [
      playerPreset().id,
      ...Array.from({ length: content.rules.party.size }, () => companion.id),
    ];
    const { model, notes, start } = modelFromParams(content, { encounter, builds });
    expect(model.slots).toHaveLength(content.rules.party.size);
    expect(notes).toEqual([
      `A party is your character and up to ${companionSlots(content)} companions; the extra builds were dropped.`,
    ]);
    expect(start).toBe(false);
  });

  it("a link can hand the companions to the player, and the link of a model says so", () => {
    const { model, start } = modelFromParams(content, { encounter, controlCompanions: true });
    expect(model.controlCompanions).toBe(true);
    expect(start).toBe(true);
    expect(paramsFromModel(content, model)?.controlCompanions).toBe(true);
    expect(defaultModel(content).controlCompanions).toBe(false);
    expect(paramsFromModel(content, defaultModel(content))?.controlCompanions).toBeUndefined();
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
      mode: "action",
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
    const preset = playerPreset();
    if (!tuned || tuned.recommendedLevel === undefined) {
      throw new Error("the data has no encounter with a recommended level");
    }
    const level = tuned.recommendedLevel;
    const partyAt = (partyLevel: number): SetupModel => ({
      ...defaultModel(content),
      kind: "fight",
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

describe("combat mode (action A/B prototype)", () => {
  it("mode=turn asks for turn-based combat; real time with pause is the default (D32)", () => {
    expect(parseParams("?mode=action").mode).toBe("action");
    expect(parseParams("?mode=ACTION").mode).toBe("action");
    expect(parseParams("?mode=turn").mode).toBe("turn");
    expect(parseParams("?mode=chess").mode).toBeUndefined();
    expect(parseParams("?seed=3").mode).toBeUndefined();
    expect(formatParams({ encounter: "x", mode: "action" })).toBe("?encounter=x&mode=action");
    expect(formatParams({ encounter: "x", mode: "turn" })).toBe("?encounter=x&mode=turn");
    expect(formatParams({ encounter: "x" })).toBe("?encounter=x");
  });

  it("survives a round trip through the link", () => {
    const params = { encounter: "x", party: "y", seed: 2, mode: "action" as const };
    expect(parseParams(formatParams(params))).toEqual(params);
  });

  it("the setup starts on real time with pause (D32), and a link switches it to turns", () => {
    expect(defaultModel(content).mode).toBe("action");
    expect(COMBAT_MODES[0]).toBe("action");
    expect(MODE_NAMES.action).toBe("Real time with pause");
    const encounter = content.encounters[0]?.id ?? "";
    // A link without a mode plays in real time with pause.
    expect(modelFromParams(content, { encounter }).model.mode).toBe("action");
    const { model, start } = modelFromParams(content, { encounter, mode: "turn" });
    expect(model.mode).toBe("turn");
    expect(start).toBe(true);
    expect(paramsFromModel(content, model)?.mode).toBe("turn");
    expect(paramsFromModel(content, { ...model, mode: "action" })?.mode).toBe("action");
  });

  it("a link without a mode keeps the one already chosen", () => {
    const base: SetupModel = { ...defaultModel(content), mode: "action" };
    expect(modelFromParams(content, { seed: 4 }, base).model.mode).toBe("action");
  });
});

describe("dungeon run or single fight (M2)", () => {
  const territory = content.territories[0];

  it("the setup screen starts on a dungeon run in the first territory of the data", () => {
    const model = defaultModel(content);
    expect(model.kind).toBe("run");
    expect(model.territory).toBe(territory?.id);
    expect(setupProblems(content, model)).toEqual([]);
    expect(runChoice(content, { ...model, seed: 5 })).toEqual({
      territory: territory?.id,
      party: partyOf(content, model),
      seed: 5,
    });
  });

  it("a link to an encounter is a single fight of the sandbox", () => {
    const encounter = content.encounters[0]?.id ?? "";
    const { model, start } = modelFromParams(content, { encounter });
    expect(model.kind).toBe("fight");
    expect(start).toBe(true);
    expect(modelFromParams(content, { seed: 3 }).model.kind).toBe("run");
  });

  it("a run needs a territory, not an encounter", () => {
    const model: SetupModel = { ...defaultModel(content), encounter: "nowhere" };
    expect(setupProblems(content, model)).toEqual([]);
    expect(setupProblems(content, { ...model, territory: "nowhere" })).toEqual([
      "Pick a territory.",
    ]);
    expect(setupProblems(content, { ...model, kind: "fight" })).toEqual(["Pick an encounter."]);
  });

  it("warns when the party is far from the territory's level, as for a fight", () => {
    if (!territory) throw new Error("the data has no territory");
    const preset = playerPreset();
    const at = (level: number): SetupModel => ({
      ...defaultModel(content),
      slots: [{ kind: "custom", build: { ...preset, level } }],
    });
    expect(levelWarning(content, at(territory.level))).toBeNull();
    expect(levelWarning(content, at(territory.level + LEVEL_GAP_WARNING))).toBe(
      `The party is level ${territory.level + LEVEL_GAP_WARNING}; ${territory.name} is tuned for level ${territory.level}. Expect an easy run.`,
    );
  });
});
