import { describe, expect, it } from "vitest";
import {
  readyBuilds,
  buildHolder,
  companionJobs,
  indexContent,
  isCompanionJob,
  loadContent,
  type CharacterBuild,
  type Content,
  type Job,
  type Skill,
} from "@dungeonsurge/content";
import {
  affixOptions,
  buildUnitSpec,
  createCombat,
  encounterSetup,
  fightLoadout,
  itemOptions,
  loadoutOptions,
  skillOptions,
  validateBuild,
  withItem,
  withLevel,
  withLoadoutSkill,
  withSkillPoint,
} from "@dungeonsurge/core";
import {
  blankBuild,
  blankFor,
  buildResult,
  draftFor,
  fitDraft,
  skillOrder,
  sameBuild,
  slotForBuild,
  withDraftAffix,
  withLoadoutMove,
} from "../src/setup/editor.ts";
import {
  createLibrary,
  freshBuildId,
  LIBRARY_KEY,
  type StorageLike,
} from "../src/setup/library.ts";

const content = loadContent();
/** The first preset in the data of each kind. */
function presetOf(kind: "player" | "companion"): CharacterBuild {
  const preset = readyBuilds(content).find((p) => buildHolder(content, p) === kind);
  if (!preset) throw new Error(`the data has no ${kind} preset`);
  return preset;
}
const playerPreset = () => presetOf("player");
const companionPreset = () => presetOf("companion");

/** A copy of the game data with a change applied. */
function contentWith(change: (c: Content) => void): Content {
  const copy = structuredClone(content);
  change(copy);
  return copy;
}

function companionJob(): Job {
  const job = companionJobs(content)[0];
  if (!job) throw new Error("the data has no companion job");
  return job;
}

/** An active skill of a job that needs no other first. */
function activeSkillOf(job: Job): Skill {
  const skill = content.skills.find(
    (s) => s.job === job.id && s.kind === "active" && s.prerequisites.length === 0,
  );
  if (!skill) throw new Error(`${job.name} has no active skill to start with`);
  return skill;
}

const index = indexContent(content);

function preset(id: string): CharacterBuild {
  const build = index.builds.get(id);
  if (!build) throw new Error(`no preset "${id}" in the data`);
  return build;
}

/** A `localStorage` that lives in a Map. */
function memoryStorage(initial: Record<string, string> = {}): StorageLike & {
  data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
}

/** Storage that refuses everything, as in a sandboxed frame. */
const brokenStorage: StorageLike = {
  getItem() {
    throw new Error("SecurityError");
  },
  setItem() {
    throw new Error("SecurityError");
  },
};

describe("what a build is worth, as the editor shows it", () => {
  it("every preset: the health, speed and stats of the unit that actually enters the fight", () => {
    const encounter = content.encounters[0];
    if (!encounter) throw new Error("the data has no encounter");
    for (const build of readyBuilds(content)) {
      const result = buildResult(content, build);
      const state = createCombat(
        content,
        encounterSetup(content, { encounter: encounter.id, party: [build], seed: 1 }),
      );
      const unit = Object.values(state.units).find((u) => u.team === "players");
      if (!unit) throw new Error("the character is not in the fight");

      expect(result.problems, build.id).toEqual([]);
      expect(result.spec, build.id).toEqual(buildUnitSpec(content, build));
      expect(result.spec, build.id).toMatchObject({
        maxHp: unit.maxHp,
        speed: unit.speed,
        armor: unit.armor,
        attack: unit.attack,
      });
    }
  });

  it("a passive that adds max health counts: more Toughness, more health", () => {
    const base = withLevel(content, preset("warrior-glass-cannon"), 30);
    if (!base.ok) throw new Error(base.error);
    const tougher = withSkillPoint(content, base.build, "toughness", 1);
    if (!tougher.ok) throw new Error(tougher.error);
    expect(buildResult(content, tougher.build).spec?.maxHp).toBeGreaterThan(
      buildResult(content, base.build).spec?.maxHp ?? Infinity,
    );
  });

  it("an illegal build still shows its numbers, with the rules core's problems", () => {
    const build = preset("mage-fire");
    const overspent: CharacterBuild = { ...build, level: 1 };
    const result = buildResult(content, overspent);
    expect(result.problems).toEqual(validateBuild(content, overspent));
    expect(result.problems.length).toBeGreaterThan(0);
    expect(result.spec).not.toBeNull();
    expect(result.spec?.maxHp).toBeGreaterThan(0);
  });

  it("a build too broken to derive a unit from shows its problems and no numbers", () => {
    // What a damaged save can hold: gear that is not even a list.
    const broken = { ...preset("mage-fire"), equipment: null } as unknown as CharacterBuild;
    const result = buildResult(content, broken);
    expect(result.problems.length).toBeGreaterThan(0);
    expect(result.spec).toBeNull();
  });

  it("a new character has the starting job, its level's points to spend, and is legal", () => {
    const build = blankBuild(content, 12);
    expect(build).toMatchObject({ level: 12, skills: {}, loadout: [], equipment: [] });
    expect(build.jobs).toHaveLength(1);
    expect(buildResult(content, build).problems).toEqual([]);
    expect(blankBuild(content, 0).level).toBe(1);
    // It can take its first skill point at once.
    const first = skillOptions(content, build).find((option) => option.canAdd);
    expect(first).toBeDefined();
  });
});

describe("a companion in the editor (D22, D24)", () => {
  /** Applies an edit of the rules core, or fails the test with its reason. */
  const done = (edit: ReturnType<typeof withSkillPoint>): CharacterBuild => {
    if (!edit.ok) throw new Error(edit.error);
    return edit.build;
  };

  /**
   * A companion that knows two active skills and takes both into a fight. The data may
   * give a companion job a single active skill: a second one is written for
   * the test, a copy of the job's own under another id.
   */
  function withTwoSkills(): { data: Content; build: CharacterBuild; known: [string, string] } {
    const job = companionJob();
    const first = activeSkillOf(job);
    const data = contentWith((d) => {
      d.skills.push({ ...structuredClone(first), id: "test-second-skill", name: "Second Skill" });
    });
    let build = blankBuild(data, 20, job.id);
    for (const id of [first.id, "test-second-skill"]) {
      // Whatever the first skill needs before it can be learned is learned on the way.
      for (let i = 0; i < 40 && (build.skills[id] ?? 0) === 0; i++) {
        const options = skillOptions(data, build);
        const wanted = options.find((o) => o.skill.id === id);
        const next = wanted?.canAdd ? wanted : options.find((o) => o.canAdd);
        if (!next) throw new Error(`${id} cannot be learned: ${wanted?.addBlocker}`);
        build = done(withSkillPoint(data, build, next.skill.id, 1));
      }
      build = done(withLoadoutSkill(data, build, id));
    }
    return { data, build, known: [first.id, "test-second-skill"] };
  }

  it("a new companion of each companion job is that job alone, with points to spend, and legal", () => {
    const jobs = companionJobs(content);
    expect(jobs.length).toBeGreaterThan(0);
    for (const job of jobs) {
      const build = blankBuild(content, 12, job.id);
      expect(build, job.id).toMatchObject({
        name: `New ${job.name}`,
        level: 12,
        jobs: [job.id],
        skills: {},
        loadout: [],
        equipment: [],
      });
      expect(buildHolder(content, build), job.id).toBe("companion");
      expect(buildResult(content, build).problems, job.id).toEqual([]);
      // Its small tree takes a first point at once (D24).
      expect(
        skillOptions(content, build).some((option) => option.canAdd),
        job.id,
      ).toBe(true);
    }
  });

  it("a slot's new build is of the slot's kind: the player's character, or a companion", () => {
    const own = blankFor(content, "player", 5);
    const companion = blankFor(content, "companion", 5);
    if (!own || !companion) throw new Error("the data has no job for one of the two kinds");
    expect(buildHolder(content, own)).toBe("player");
    expect(buildHolder(content, companion)).toBe("companion");
    expect(companion.jobs).toEqual([companionJobs(content)[0]?.id]);
    expect(companion.level).toBe(5);
    // Without a companion job in the data there is no companion to start.
    const noCompanions = { ...content, jobs: content.jobs.filter((job) => !isCompanionJob(job)) };
    expect(blankFor(noCompanions, "companion")).toBeNull();
    expect(blankFor(noCompanions, "player")).not.toBeNull();
  });

  it("an edited companion preset becomes a custom companion build, still a companion", () => {
    const library = createLibrary(memoryStorage());
    const base = companionPreset();
    const slot = slotForBuild(content, library, { ...base, name: `${base.name} II` });
    if (slot.kind !== "custom") throw new Error("expected a custom build");
    expect(buildHolder(content, slot.build)).toBe("companion");
    expect(validateBuild(content, slot.build)).toEqual([]);
  });

  it("moving a skill up or down changes which one a companion prefers, and nothing else", () => {
    const { data, build, known } = withTwoSkills();
    expect(build.loadout).toEqual(known);
    expect(validateBuild(data, build)).toEqual([]);

    const up = withLoadoutMove(data, build, known[1], -1);
    if (!up.ok) throw new Error(up.error);
    expect(up.build.loadout).toEqual([known[1], known[0]]);
    expect(up.build).toEqual({ ...build, loadout: [known[1], known[0]] });
    expect(validateBuild(data, up.build)).toEqual([]);
    // The fight gets the skills in that order.
    expect(buildUnitSpec(data, up.build).loadout).toEqual([known[1], known[0]]);

    const back = withLoadoutMove(data, up.build, known[1], 1);
    if (!back.ok) throw new Error(back.error);
    expect(back.build.loadout).toEqual(known);
    // The build it was given is not changed.
    expect(build.loadout).toEqual(known);
  });

  it("refuses a move that goes nowhere, in a sentence", () => {
    const { data, build, known } = withTwoSkills();
    const name = (id: string) => indexContent(data).skills.get(id)?.name;
    expect(withLoadoutMove(data, build, known[0], -1)).toEqual({
      ok: false,
      error: `${name(known[0])} is already first.`,
    });
    expect(withLoadoutMove(data, build, known[1], 1)).toEqual({
      ok: false,
      error: "Second Skill is already last.",
    });
    expect(withLoadoutMove(data, build, "not-a-skill", 1)).toEqual({
      ok: false,
      error: `"not-a-skill" is not one of ${build.name}'s skills.`,
    });
    // The player's character has a loadout to be in or out of.
    expect(withLoadoutMove(content, playerPreset(), "not-a-skill", 1)).toEqual({
      ok: false,
      error: '"not-a-skill" is not in the loadout.',
    });
  });

  it("a companion fights with every active skill it has learned, whatever its loadout lists (D30)", () => {
    const { data, build, known } = withTwoSkills();
    // Nothing to equip: an empty loadout still fights with both, in the order the data lists them.
    const unlisted = { ...build, loadout: [] };
    expect(validateBuild(data, unlisted)).toEqual([]);
    expect(skillOrder(data, unlisted)).toEqual(fightLoadout(data, unlisted));
    expect([...skillOrder(data, unlisted)].sort()).toEqual([...known].sort());
    expect(buildUnitSpec(data, unlisted).loadout).toEqual(skillOrder(data, unlisted));
    // What the loadout lists comes first; the rest follows.
    expect(skillOrder(data, { ...build, loadout: [known[1]] })).toEqual([known[1], known[0]]);
    expect(skillOrder(data, { ...build, loadout: [known[0]] })).toEqual([known[0], known[1]]);
    // The player's character fights with its loadout and nothing else.
    const mine = playerPreset();
    expect(skillOrder(content, mine)).toEqual(mine.loadout);
  });

  it("moving a skill the loadout never listed writes the whole order down", () => {
    const { data, build, known } = withTwoSkills();
    const partly = { ...build, loadout: [known[0]] };
    const moved = withLoadoutMove(data, partly, known[1], -1);
    if (!moved.ok) throw new Error(moved.error);
    expect(moved.build.loadout).toEqual([known[1], known[0]]);
    expect(buildUnitSpec(data, moved.build).loadout).toEqual([known[1], known[0]]);
    expect(validateBuild(data, moved.build)).toEqual([]);
  });

  it("a companion's skills have no limit: more than the player's loadout holds, all in order", () => {
    const job = companionJob();
    const first = activeSkillOf(job);
    const wanted = content.rules.loadoutLimit + 2;
    const extra = Array.from({ length: wanted }, (_, i) => `test-skill-${i + 1}`);
    const data = contentWith((d) => {
      for (const id of extra) {
        d.skills.push({ ...structuredClone(first), id, name: id, prerequisites: [], maxLevel: 1 });
      }
    });
    let build = blankBuild(data, 60, job.id);
    for (const id of extra) build = done(withSkillPoint(data, build, id, 1));

    const order = skillOrder(data, build);
    expect(order).toEqual(extra);
    expect(order.length).toBeGreaterThan(content.rules.loadoutLimit);
    expect(validateBuild(data, build)).toEqual([]);
    expect(buildUnitSpec(data, build).loadout).toEqual(extra);

    // The last skill, far past the limit, moves like any other.
    const last = extra[extra.length - 1] as string;
    const moved = withLoadoutMove(data, build, last, -1);
    if (!moved.ok) throw new Error(moved.error);
    expect(moved.build.loadout).toHaveLength(wanted);
    expect(moved.build.loadout.slice(-2)).toEqual([last, extra[extra.length - 2]]);
    expect(validateBuild(data, moved.build)).toEqual([]);
    // The player's character keeps its limit.
    const mine = playerPreset();
    expect(mine.loadout.length).toBeLessThanOrEqual(content.rules.loadoutLimit);
  });

  it("the player's own loadout is ordered the same way: the order is the keys its skills are on", () => {
    const build = readyBuilds(content).find(
      (p) => buildHolder(content, p) === "player" && p.loadout.length >= 2,
    );
    if (!build) throw new Error("no player preset with two skills in its loadout");
    const [first, second, ...rest] = build.loadout as [string, string, ...string[]];
    const moved = withLoadoutMove(content, build, first, 1);
    if (!moved.ok) throw new Error(moved.error);
    expect(moved.build.loadout).toEqual([second, first, ...rest]);
    expect(validateBuild(content, moved.build)).toEqual(validateBuild(content, build));
  });

  it("a build that was already illegal can still be put in order", () => {
    const { data, build, known } = withTwoSkills();
    const overLevel = { ...build, level: 1 };
    expect(validateBuild(data, overLevel).length).toBeGreaterThan(0);
    const moved = withLoadoutMove(data, overLevel, known[1], -1);
    expect(moved.ok).toBe(true);
  });

  it("every skill a companion can take is offered once, and a player's skills are not among them", () => {
    const build = blankBuild(content, 20, companionJob().id);
    const mine = playerPreset();
    const offered = skillOptions(content, build).map((option) => option.skill.id);
    expect(new Set(offered).size).toBe(offered.length);
    for (const id of Object.keys(mine.skills)) expect(offered).not.toContain(id);
    expect(loadoutOptions(content, build)).toEqual([]);
  });
});

describe("the item picker", () => {
  const slotWithItems = content.slots.find((slot) => itemOptions(content, slot.id).length > 0);
  if (!slotWithItems) throw new Error("no slot has an item");
  const base = itemOptions(content, slotWithItems.id)[0];
  if (!base) throw new Error("no item");
  const options = affixOptions(content, base.id).map((affix) => affix.id);

  it("proposes the slot's first item at the lowest rarity, or the item already there", () => {
    const lowest = content.rarities[0];
    if (!lowest) throw new Error("the data has no rarity");
    expect(draftFor(content, slotWithItems.id)).toEqual({
      item: base.id,
      rarity: lowest.id,
      affixes: options.slice(0, lowest.affixCount),
    });
    const worn = { item: base.id, rarity: "rare", affixes: options.slice(0, 2) };
    expect(draftFor(content, slotWithItems.id, worn)).toEqual(worn);
    expect(draftFor(content, "not-a-slot")).toBeNull();
  });

  it("gives every rarity its number of affixes, each one allowed on the item and none twice", () => {
    for (const rarity of content.rarities) {
      const draft = fitDraft(content, { item: base.id, rarity: rarity.id, affixes: [] });
      expect(draft.affixes, rarity.id).toHaveLength(Math.min(rarity.affixCount, options.length));
      expect(new Set(draft.affixes).size).toBe(draft.affixes.length);
      expect(draft.affixes.every((id) => options.includes(id))).toBe(true);
      // What the picker proposes is what the rules core accepts.
      if (draft.affixes.length === rarity.affixCount) {
        expect(withItem(content, blankBuild(content, 20), draft).ok, rarity.id).toBe(true);
      }
    }
  });

  it("keeps the affixes already chosen when the rarity changes, and drops what does not fit", () => {
    const chosen = options.slice(1, 3);
    expect(chosen).toHaveLength(2);
    const up = fitDraft(content, { item: base.id, rarity: "epic", affixes: chosen });
    expect(up.affixes.slice(0, 2)).toEqual(chosen);
    const down = fitDraft(content, { item: base.id, rarity: "uncommon", affixes: chosen });
    expect(down.affixes).toEqual(chosen.slice(0, 1));
    const junk = fitDraft(content, { item: base.id, rarity: "uncommon", affixes: ["nope"] });
    expect(junk.affixes).toEqual(options.slice(0, 1));
  });

  it("picking an affix the item already has swaps the two, so none is ever twice", () => {
    const [a, b, c] = options;
    if (!a || !b || !c) throw new Error("the item needs three affix options");
    const draft = { item: base.id, rarity: "rare", affixes: [a, b] };
    expect(withDraftAffix(draft, 0, c).affixes).toEqual([c, b]);
    expect(withDraftAffix(draft, 0, b).affixes).toEqual([b, a]);
    expect(withDraftAffix(draft, 1, b).affixes).toEqual([a, b]);
    expect(draft.affixes).toEqual([a, b]);
  });
});

describe("where an edited build goes", () => {
  it("an untouched preset stays that preset, and nothing is saved", () => {
    const library = createLibrary(memoryStorage());
    const build = preset("mage-fire");
    expect(slotForBuild(content, library, { ...build, skills: { ...build.skills } })).toEqual({
      kind: "preset",
      id: "mage-fire",
    });
    expect(library.list()).toEqual([]);
  });

  it("a changed preset becomes a custom build with its own id, kept in the library", () => {
    const library = createLibrary(memoryStorage());
    const edited = withLevel(content, preset("mage-fire"), 14);
    if (!edited.ok) throw new Error(edited.error);
    expect(sameBuild(edited.build, preset("mage-fire"))).toBe(false);

    const slot = slotForBuild(content, library, edited.build);
    if (slot.kind !== "custom") throw new Error("expected a custom build");
    expect(slot.build.id).toBe("custom-1");
    expect(slot.build.level).toBe(14);
    expect(slot.build.description).toBeUndefined();
    expect(index.builds.has(slot.build.id)).toBe(false);
    expect(library.list()).toEqual([slot.build]);

    // Editing it again keeps its id; another changed preset gets the next one.
    const again = slotForBuild(content, library, { ...slot.build, name: "Vexa the Second" });
    expect(again).toMatchObject({ kind: "custom", build: { id: "custom-1" } });
    expect(library.list()).toHaveLength(1);
    expect(library.get("custom-1")?.name).toBe("Vexa the Second");
    const other = slotForBuild(content, library, { ...preset("thief-daggers"), name: "Other" });
    expect(other).toMatchObject({ kind: "custom", build: { id: "custom-2" } });
  });

  it("two builds are the same character whatever the order their skills were bought in", () => {
    const build = preset("warrior-sword-and-board");
    const reordered = {
      ...build,
      skills: Object.fromEntries(Object.entries(build.skills).reverse()),
    };
    expect(sameBuild(build, reordered)).toBe(true);
    expect(sameBuild(build, { ...build, loadout: [...build.loadout].reverse() })).toBe(false);
    expect(sameBuild(build, { ...build, name: "Somebody else" })).toBe(false);
  });
});

describe("the library of custom builds", () => {
  const build: CharacterBuild = { ...blankBuild(content, 5), id: "custom-1", name: "Mine" };

  it("keeps builds between visits", () => {
    const storage = memoryStorage();
    const library = createLibrary(storage);
    expect(library.persistent).toBe(true);
    library.save(build);
    library.save({ ...build, id: "custom-2" });
    library.save({ ...build, name: "Mine, renamed" });

    const next = createLibrary(storage);
    expect(next.list().map((b) => [b.id, b.name])).toEqual([
      ["custom-1", "Mine, renamed"],
      ["custom-2", "Mine"],
    ]);
    next.remove("custom-1");
    expect(
      createLibrary(storage)
        .list()
        .map((b) => b.id),
    ).toEqual(["custom-2"]);
    expect(next.get("custom-1")).toBeUndefined();
  });

  it("works in memory when storage is missing or refuses, and says it will not last", () => {
    for (const storage of [null, brokenStorage]) {
      const library = createLibrary(storage);
      expect(library.list()).toEqual([]);
      library.save(build);
      expect(library.get("custom-1")).toEqual(build);
      expect(library.persistent).toBe(false);
      library.remove("custom-1");
      expect(library.list()).toEqual([]);
    }
  });

  it("drops what a previous visit left that is not a build", () => {
    const saved = JSON.stringify([build, { id: "half" }, "junk", null, { ...build, name: "twin" }]);
    expect(createLibrary(memoryStorage({ [LIBRARY_KEY]: saved })).list()).toEqual([build]);
    expect(createLibrary(memoryStorage({ [LIBRARY_KEY]: "{not json" })).list()).toEqual([]);
    expect(createLibrary(memoryStorage({ [LIBRARY_KEY]: '{"a":1}' })).list()).toEqual([]);
  });

  it("numbers new builds past the ones it has, never with a preset's id", () => {
    const library = createLibrary(null);
    expect(freshBuildId(content, library)).toBe("custom-1");
    library.save(build);
    library.save({ ...build, id: "custom-3" });
    expect(freshBuildId(content, library)).toBe("custom-2");
    const crowded = { ...content, presets: [{ ...build, id: "custom-2" }] };
    expect(freshBuildId(crowded, library)).toBe("custom-4");
  });
});
