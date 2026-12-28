import {
  readyBuilds,
  buildHolder,
  companionJobs,
  loadContent,
  partyMembers,
  type CharacterBuild,
  type Content,
} from "@dungeonsurge/content";
import { buildUnitSpec } from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { formatParams, parseParams } from "../src/params.ts";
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

const content = loadContent();
/** The first preset in the data of each kind. */
function presetOf(kind: "player" | "companion"): CharacterBuild {
  const preset = readyBuilds(content).find((p) => buildHolder(content, p) === kind);
  if (!preset) throw new Error(`the data has no ${kind} preset`);
  return preset;
}
const playerPreset = () => presetOf("player");
const companionPreset = () => presetOf("companion");

describe("deep link parameters", () => {
  it("reads a full link", () => {
    expect(parseParams("?encounter=goblin-camp&party=starter&seed=7&auto=1")).toEqual({
      encounter: "goblin-camp",
      party: "starter",
      seed: 7,
      auto: true,
    });
  });

  it("reads a build per place in the party, with - for an empty one", () => {
    expect(parseParams("?builds=mage-fire,-,thief-daggers").builds).toEqual([
      "mage-fire",
      "-",
      "thief-daggers",
    ]);
  });

  it("ignores what it cannot use", () => {
    expect(parseParams("")).toEqual({});
    expect(parseParams("?seed=abc&encounter=")).toEqual({});
    // Links from when there were other ways to fight still open; those parts say nothing now.
    expect(parseParams("?encounter=x&mode=turn&speed=4&control=all")).toEqual({ encounter: "x" });
    expect(parseParams("?seed=12.9").seed).toBe(12);
  });

  it("reads and writes a link to the guild's desk, with or without who is at it", () => {
    expect(parseParams("?guild")).toEqual({ guild: "" });
    expect(parseParams("?guild=mirelle")).toEqual({ guild: "mirelle" });
    expect(formatParams({ guild: "" })).toBe("?guild");
    expect(formatParams({ guild: "mirelle" })).toBe("?guild=mirelle");
  });
  it("reads and writes a link to the city, with or without its light", () => {
    expect(parseParams("?city")).toEqual({ city: "" });
    expect(parseParams("?city=evening")).toEqual({ city: "evening" });
    expect(formatParams({ city: "" })).toBe("?city");
    expect(formatParams({ city: "evening" })).toBe("?city=evening");
    // As links had it before.
    expect(parseParams("?town=evening")).toEqual({ city: "evening" });
  });

  it("treats auto=0 as off and a bare auto as on", () => {
    expect(parseParams("?auto=0").auto).toBe(false);
    expect(parseParams("?auto=false").auto).toBe(false);
    expect(parseParams("?auto").auto).toBe(true);
    expect(parseParams("?auto=1").auto).toBe(true);
  });

  it("writes a link that reads back the same", () => {
    const params = { encounter: "goblin-camp", party: "starter", seed: 7, auto: true };
    expect(formatParams(params)).toBe("?encounter=goblin-camp&party=starter&seed=7&auto=1");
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
    const linked = modelFromParams(content, { encounter, seed: 42, auto: true });
    expect(linked.start).toBe(true);
    expect(linked.notes).toEqual([]);
    expect(linked.model).toMatchObject({ encounter, seed: 42, auto: true });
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
      readyBuilds(content)
        .map((p) => p.id)
        .sort(),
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

describe("dungeon run or single fight", () => {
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
      difficulty: content.difficulties.find((d) => d.usual)?.id,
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

  it("warns when the party is far from the newcomers' level; every other run fits itself to it", () => {
    const newcomers = content.territories.find((t) => t.newcomers);
    if (!territory || !newcomers) throw new Error("the data lacks a territory");
    const preset = playerPreset();
    const at = (where: typeof territory, level: number): SetupModel => ({
      ...defaultModel(content),
      territory: where.id,
      slots: [{ kind: "custom", build: { ...preset, level } }],
    });
    const far = newcomers.level + LEVEL_GAP_WARNING;
    expect(levelWarning(content, at(newcomers, newcomers.level))).toBeNull();
    expect(levelWarning(content, at(newcomers, far))).toBe(
      `The party is level ${far}; ${newcomers.name} is tuned for level ${newcomers.level}. Expect an easy run.`,
    );
    expect(levelWarning(content, at(territory, territory.level + LEVEL_GAP_WARNING))).toBeNull();
  });
});
