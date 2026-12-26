/**
 * The setup screen: a dungeon run (a territory) or a single fight of the
 * sandbox (an encounter), your character, its companions and the seed,
 * then start. Plain HTML.
 */
import {
  buildHolder,
  companionJobs,
  indexContent,
  type CharacterBuild,
  type Content,
  type Encounter,
  type EncounterMonster,
  type Territory,
} from "@dungeonsurge/content";
import { monsterUnitSpec } from "@dungeonsurge/core";
import { comboParty } from "../comboText.ts";
import { attackFact, jobName, skillName } from "../describe.ts";
import { h, replace, type Child } from "../dom.ts";
import type { FightRenderer } from "../fight/renderer.ts";
import { count, titleCase } from "../text.ts";
import { buildSummary } from "./buildCard.ts";
import { comboPanel } from "./comboPanel.ts";
import { customisePanel } from "./customise.ts";
import { blankFor, slotForBuild } from "./editor.ts";
import { lightHearth } from "./hearth.ts";
import type { BuildLibrary } from "./library.ts";
import { miniMap } from "./minimap.ts";
import {
  companionSlots,
  EMPTY,
  KIND_NAMES,
  KIND_TITLES,
  kindProblem,
  LEADER_SLOT,
  levelText,
  levelWarning,
  matchingParty,
  partyLevel,
  partyOf,
  partySlots,
  presetsFor,
  randomSeed,
  SETUP_KINDS,
  setupProblems,
  slotBuild,
  slotHolder,
  slotProblems,
  slotTitle,
  tunedFor,
  type SetupModel,
  type SlotChoice,
} from "./model.ts";

export interface SetupScreenOptions {
  content: Content;
  root: HTMLElement;
  model: SetupModel;
  /** The builds made in the editor, kept between visits when the browser allows it. */
  library: BuildLibrary;
  /** Things to tell the player on arrival (a deep link that could not be followed...). */
  notes: string[];
  onChange(model: SetupModel): void;
  onStart(model: SetupModel): void;
  /** Begins the story with somebody new, at the guild's desk. */
  onNewStory(): void;
  /** Goes on with the story of an earlier visit; left out while there is none. */
  onContinue?: (() => void) | undefined;
  /** Opens the city, for the party chosen here. */
  onCity(): void;
  /** Opens the character test. */
  onWardrobe(): void;
  /** A companion from the data has been picked. */
  onCompanion(preset: string): void;
  /** The data editor. */
  onEditor(): void;
  /** How many entries of the game data the person has changed. */
  edits: number;
  /** The page's 3D scene, for the picture of the party. The screen works without it. */
  scene(): Promise<FightRenderer>;
}

/** "2 to 3 legs of 2 to 4 rooms, 2 to 3 side paths": the shape of a territory's runs. */
function territoryShape(territory: Territory): string {
  const range = (r: { min: number; max: number }, one: string, many = `${one}s`): string =>
    r.min === r.max ? count(r.min, one, many) : `${r.min} to ${r.max} ${many}`;
  const { path } = territory;
  const branches = territory.branches.count;
  const side = branches.max > 0 ? `, ${range(branches, "side path")}` : "";
  if ("rooms" in path) return `${count(path.rooms.length, "room")} in a set order${side}`;
  return `${range(path.legs, "leg")} of ${range(path.roomsPerLeg, "room")}${side}`;
}

export function openSetupScreen(options: SetupScreenOptions): { close(): void } {
  const { content, library } = options;
  const index = indexContent(content);
  let model = options.model;
  /** Slot whose build editor is open. */
  let customising: number | null = null;

  /** A frame for each one's portrait, filled by the picture of the party. */
  const faces = model.slots.map(() =>
    h("span", { class: "card-face", attrs: { "aria-hidden": "true" } }),
  );
  /** Slots whose numbers are unfolded. */
  const unfolded = new Set<number>();

  const encounters = h("div", { class: "encounter-list" });
  const territories = h("div", { class: "encounter-list territory-list" });
  const firstHeading = h("h2", null, "Encounter");
  const partyPicker = h("div", { class: "party-picker" });
  const leaderSlot = h("div", { class: "slots slots-leader" });
  const companionList = h("div", { class: "slots slots-companions" });
  const combos = h("div", { class: "party-part part-combos" });
  const launchNotes = h("div", { class: "launch-notes" });
  const overlay = h("div", { class: "editor-overlay", attrs: { hidden: true } });

  const seedInput = h("input", {
    class: "seed",
    attrs: { type: "number", id: "seed", step: 1, value: model.seed },
    on: {
      input: () => {
        const seed = Math.trunc(Number(seedInput.value));
        if (seedInput.value.trim() !== "" && Number.isSafeInteger(seed)) change({ seed }, false);
      },
    },
  });
  const startButton = h(
    "button",
    {
      attrs: { type: "button", id: "start" },
      on: { click: () => options.onStart(model) },
    },
    startText(),
  );
  /** With the party below, for trying things out: the story is begun and gone on with elsewhere. */
  function startText(): string {
    return model.kind === "run" ? "Start a practice run" : "Start a practice fight";
  }

  function change(patch: Partial<SetupModel>, rerender = true): void {
    model = { ...model, ...patch };
    options.onChange(model);
    if (rerender) render();
    else renderLaunch();
  }

  function setSlot(i: number, slot: SlotChoice): void {
    change({ slots: model.slots.map((s, j) => (j === i ? slot : s)) });
  }

  // --- encounters -----------------------------------------------------------

  /** Every monster of a fight, those of its later waves included. */
  const everyMonster = (encounter: Encounter): EncounterMonster[] => [
    ...encounter.monsters,
    ...(encounter.waves ?? []).flatMap((wave) => wave.monsters),
  ];

  function monsterLines(monsters: readonly EncounterMonster[]): Child[] {
    const groups = new Map<string, { text: string; title: string; elite: boolean; n: number }>();
    for (const placed of monsters) {
      let line: { text: string; title: string; elite: boolean };
      try {
        const spec = monsterUnitSpec(content, placed.monster, placed.elite);
        const base = index.monsters.get(placed.monster)?.name ?? titleCase(placed.monster);
        const skills = spec.loadout.map((id) => skillName(content, id));
        line = {
          text:
            `${spec.name} · level ${spec.level}` +
            (placed.elite ? ` · elite ${base}` : "") +
            (skills.length > 0 ? ` · ${skills.join(", ")}` : ""),
          title: [
            content.stats.map((s) => `${s.id.toUpperCase()} ${spec.stats[s.id] ?? 0}`).join("  "),
            `Attack ${attackFact(content, spec.attack)}`,
            `${spec.maxHp} health`,
            spec.tags.map(titleCase).join(", "),
          ].join("\n"),
          elite: placed.elite !== undefined,
        };
      } catch {
        line = { text: titleCase(placed.monster), title: "Not in the game data.", elite: false };
      }
      const known = groups.get(line.text);
      if (known) known.n++;
      else groups.set(line.text, { ...line, n: 1 });
    }
    return [...groups.values()].map((g) =>
      h(
        "li",
        { title: g.title, class: g.elite ? "is-elite" : "" },
        g.elite && h("span", { class: "elite-star" }, "★ "),
        g.n > 1 && h("b", null, `${g.n} × `),
        g.text,
      ),
    );
  }

  function renderEncounters(): void {
    replace(
      encounters,
      content.encounters.map((encounter) => {
        const selected = encounter.id === model.encounter;
        const elites = everyMonster(encounter).flatMap((placed) => placed.elite?.name ?? []);
        return h(
          "label",
          {
            class: `encounter-card${selected ? " is-selected" : ""}`,
            attrs: { "data-encounter": encounter.id },
          },
          h("input", {
            attrs: { type: "radio", name: "encounter", value: encounter.id, checked: selected },
            on: { change: () => change({ encounter: encounter.id }) },
          }),
          h(
            "div",
            { class: "encounter-body" },
            h(
              "div",
              { class: "encounter-name" },
              h("span", null, encounter.name),
              encounter.recommendedLevel !== undefined &&
                h(
                  "span",
                  { class: "level-badge", title: "The party level this fight is tuned for" },
                  `Level ${encounter.recommendedLevel}`,
                ),
            ),
            h("p", null, encounter.description),
            elites.length > 0 &&
              h(
                "div",
                { class: "encounter-elites" },
                h("span", { class: "elite-star" }, "★ "),
                `${elites.length === 1 ? "Elite" : "Elites"}: ${elites.join(", ")}`,
              ),
            // The full list for the chosen encounter; a count for the others keeps the column short.
            selected
              ? [
                  h("ul", { class: "monster-list" }, monsterLines(encounter.monsters)),
                  (encounter.waves ?? []).map((wave) => [
                    h(
                      "div",
                      { class: "muted small" },
                      "hurt" in wave
                        ? "Once the first of them is badly hurt, more come:"
                        : wave.standing > 0
                          ? `Once ${wave.standing} or fewer are left, more come:`
                          : "Once they are all down, more come:",
                    ),
                    h("ul", { class: "monster-list" }, monsterLines(wave.monsters)),
                  ]),
                ]
              : h(
                  "div",
                  { class: "muted small" },
                  `${count(everyMonster(encounter).length, "monster")}${encounter.waves ? `, in ${count(encounter.waves.length + 1, "wave")}` : ""}`,
                ),
            selected &&
              h(
                "div",
                { class: "muted small" },
                `Arena radius ${encounter.arenaRadius} · ${count(encounter.blocked.length, "wall")} · room for ${encounter.playerStarts.length}`,
              ),
          ),
          selected ? miniMap(encounter, 6.5, 128) : miniMap(encounter, 4.5, 90),
        );
      }),
    );
  }

  function renderTerritories(): void {
    replace(
      territories,
      content.territories.map((territory: Territory) => {
        const selected = territory.id === model.territory;
        return h(
          "label",
          {
            class: `encounter-card territory-card${selected ? " is-selected" : ""}`,
            attrs: { "data-territory": territory.id },
          },
          h("input", {
            attrs: { type: "radio", name: "territory", value: territory.id, checked: selected },
            on: { change: () => change({ territory: territory.id }) },
          }),
          h(
            "div",
            { class: "encounter-body" },
            h(
              "div",
              { class: "encounter-name" },
              h("span", null, territory.name),
              h(
                "span",
                { class: "level-badge", title: "The party level this territory is made for" },
                `Level ${territory.level}`,
              ),
            ),
            h("p", null, territory.description),
            h("div", { class: "muted small" }, territoryShape(territory)),
          ),
        );
      }),
    );
  }

  /** The first column: the territories for a run, the encounters for a single fight. */
  function renderFirst(): void {
    const run = model.kind === "run";
    firstHeading.textContent = run ? "Territory" : "Encounter";
    encounters.hidden = run;
    territories.hidden = !run;
    if (run) renderTerritories();
    else renderEncounters();
  }

  // --- party ----------------------------------------------------------------

  /** "level 12" for a party in the data, from its members' presets. */
  function partyLevelText(partyId: string): string {
    const filled = partySlots(content, partyId) ?? [];
    const levels = partyLevel(filled.flatMap((slot) => slotBuild(content, slot) ?? []));
    return levels ? levelText(levels) : "";
  }

  function renderParty(): void {
    const match = matchingParty(content, model);
    const select = h(
      "select",
      {
        attrs: { id: "party" },
        on: {
          change: () => {
            const filled = partySlots(content, select.value);
            if (filled) change({ slots: filled });
          },
        },
      },
      match === null && h("option", { attrs: { value: "", selected: true } }, "Custom mix"),
      content.parties.map((party) =>
        h(
          "option",
          { attrs: { value: party.id, selected: party.id === match } },
          `${party.name} · ${partyLevelText(party.id)}`,
        ),
      ),
    );
    const chosen = match === null ? undefined : index.parties.get(match);
    const levels = partyLevel(partyOf(content, model));
    replace(
      partyPicker,
      h("label", { attrs: { for: "party" } }, "Whole party "),
      select,
      h(
        "span",
        { class: "party-about" },
        levels && h("b", null, `${titleCase(levelText(levels))}. `),
        chosen
          ? (chosen.description ?? "")
          : "Your own mix: pick or edit your character and each companion below.",
      ),
    );

    replace(combos, comboPanel(content, comboParty(content, partyOf(content, model))));

    replace(leaderSlot, slotCard(LEADER_SLOT));
    const companions = model.slots.map((_, i) => i).filter((i) => i !== LEADER_SLOT);
    replace(
      companionList,
      companions.length > 0
        ? companions.map(slotCard)
        : h(
            "p",
            { class: "muted" },
            "A party is your character alone in this version of the rules.",
          ),
    );
  }

  /** "Brakk · Warrior sword and board · level 12" for a character; a companion is named by its job. */
  function presetLabel(preset: CharacterBuild): string {
    const what =
      buildHolder(content, preset) === "companion"
        ? jobName(content, preset.jobs[0] ?? "")
        : titleCase(preset.id);
    return `${preset.name} · ${what} · level ${preset.level}`;
  }

  /** One place in the party: the player's character, or a companion. */
  function slotCard(i: number): HTMLElement {
    const slot = model.slots[i] ?? EMPTY;
    const holder = slotHolder(i);
    const companion = holder === "companion";
    const build = slotBuild(content, slot);
    const wrongKind = kindProblem(content, i, slot);
    const problems = [...(wrongKind ? [wrongKind] : []), ...slotProblems(content, slot)];
    // Only builds of the slot's kind are offered: a character for you, companions for the rest.
    const presets = presetsFor(content, holder);
    const saved = library.list().filter((b) => buildHolder(content, b) === holder);
    // What the slot holds without being on offer: a custom build that left the library,
    // or a build of the other kind that a link put here.
    const offered =
      slot.kind === "preset"
        ? presets.some((p) => p.id === slot.id)
        : slot.kind === "custom"
          ? saved.some((b) => b.id === slot.build.id)
          : true;
    const stray = !offered && build ? build : null;
    const canCreate = build !== null || blankFor(content, holder) !== null;
    const title = slotTitle(i);

    const picker = h(
      "select",
      {
        attrs: { "aria-label": `Build for ${title.toLowerCase()}`, "data-slot": i },
        on: {
          change: () => {
            const [kind, id] = picker.value.split(":");
            const own = kind === "custom" ? library.get(id ?? "") : undefined;
            if (companion && kind === "preset" && id) options.onCompanion(id);
            setSlot(
              i,
              kind === "preset" && id
                ? { kind: "preset", id }
                : own
                  ? { kind: "custom", build: own }
                  : EMPTY,
            );
          },
        },
      },
      h(
        "option",
        { attrs: { value: "", selected: slot.kind === "empty" } },
        companion ? "Nobody" : "Choose your character...",
      ),
      stray &&
        h(
          "option",
          { attrs: { value: `stray:${stray.id}`, selected: true } },
          wrongKind
            ? `${stray.name} · ${companion ? "not a companion" : "a companion"}`
            : `${stray.name} · your build`,
        ),
      presets.length > 0 &&
        h(
          "optgroup",
          { attrs: { label: companion ? "Companion presets" : "Presets" } },
          presets.map((preset) =>
            h(
              "option",
              {
                attrs: {
                  value: `preset:${preset.id}`,
                  selected: slot.kind === "preset" && slot.id === preset.id,
                },
              },
              presetLabel(preset),
            ),
          ),
        ),
      saved.length > 0 &&
        h(
          "optgroup",
          { attrs: { label: companion ? "Your companions" : "Your builds" } },
          saved.map((own) =>
            h(
              "option",
              {
                attrs: {
                  value: `custom:${own.id}`,
                  selected: slot.kind === "custom" && slot.build.id === own.id,
                },
              },
              `${own.name} · level ${own.level}`,
            ),
          ),
        ),
    );

    return h(
      "div",
      {
        class: [
          "slot-card",
          companion ? "slot-companion" : "slot-leader",
          !build && "is-empty",
          problems.length > 0 && "has-problems",
        ]
          .filter(Boolean)
          .join(" "),
        attrs: { "data-holder": holder },
      },
      h(
        "div",
        { class: "slot-head" },
        // The part's heading already says "Your character": only companions are numbered.
        (companion || slot.kind === "custom") &&
          h(
            "span",
            { class: "slot-number" },
            companion && title,
            slot.kind === "custom" &&
              h("span", { class: "custom-mark" }, companion ? " · your build" : "Your build"),
          ),
        picker,
        canCreate &&
          h(
            "button",
            {
              class: "customise-button",
              attrs: { type: "button", "data-customise": i },
              title: companion
                ? "Level, skill points, which skills it prefers and gear"
                : "Level, jobs, skill points, loadout and gear",
              on: {
                click: () => {
                  customising = i;
                  renderEditor();
                },
              },
            },
            build ? "Edit build" : companion ? "New companion" : "New build",
          ),
      ),
      build
        ? buildSummary(content, build, {
            wide: !companion,
            face: faces[i],
            open: unfolded.has(i),
            onOpen: (open) => void (open ? unfolded.add(i) : unfolded.delete(i)),
          })
        : h(
            "p",
            { class: "muted" },
            companion
              ? "Nobody here. The party fights without this companion."
              : "Nobody here yet. Pick a preset, or make a build of your own.",
          ),
      problems.length > 0 &&
        h(
          "ul",
          { class: "problems" },
          problems.map((problem) => h("li", null, problem)),
        ),
    );
  }

  // --- the build editor -----------------------------------------------------

  function renderEditor(): void {
    const i = customising;
    const slot = i !== null ? model.slots[i] : undefined;
    overlay.hidden = !slot;
    if (!slot || i === null) {
      replace(overlay);
      return;
    }
    const close = (): void => {
      customising = null;
      renderEditor();
    };
    const recommended = tunedFor(content, model)?.level;
    const panel = customisePanel({
      content,
      slotName: slotTitle(i),
      holder: slotHolder(i),
      build: slotBuild(content, slot),
      library,
      ...(recommended !== undefined ? { startLevel: recommended } : {}),
      // The party as it would be with the edited build in this slot.
      partyWith: (edited) =>
        model.slots.flatMap((other, j) => (j === i ? [edited] : (slotBuild(content, other) ?? []))),
      onClose: close,
      onApply: (edited) => {
        customising = null;
        const next = slotForBuild(content, library, edited);
        // The same saved build in other slots follows the edit.
        change({
          slots: model.slots.map((other, j) =>
            j === i ||
            (next.kind === "custom" && other.kind === "custom" && other.build.id === next.build.id)
              ? next
              : other,
          ),
        });
      },
      onDelete: (id) => {
        customising = null;
        change({
          slots: model.slots.map((other) =>
            other.kind === "custom" && other.build.id === id ? EMPTY : other,
          ),
        });
      },
    });
    replace(overlay, panel);
    panel.focus();
  }

  // --- seed and start -------------------------------------------------------

  function renderLaunch(): void {
    const problems = setupProblems(content, model);
    const warning = levelWarning(content, model);
    startButton.disabled = problems.length > 0;
    startButton.textContent = startText();
    replace(
      launchNotes,
      problems.length > 0 &&
        h(
          "ul",
          { class: "problems" },
          [...new Set(problems)].map((problem) => h("li", null, problem)),
        ),
      // Said, not enforced: an uneven fight is still a fight worth trying.
      warning && h("p", { class: "level-warning", attrs: { role: "note" } }, warning),
    );
  }

  function render(): void {
    renderFirst();
    renderParty();
    renderEditor();
    renderLaunch();
    if (seedInput.value !== String(model.seed)) seedInput.value = String(model.seed);
    for (const input of kindInputs) input.checked = input.value === model.kind;
    showHearth();
  }

  // --- the party by the fire ------------------------------------------------

  const hearthView = h("div", { class: "hearth-view", attrs: { "aria-hidden": "true" } });

  function showHearth(): void {
    hearth.show(model.slots.map((slot) => slotBuild(content, slot)));
  }

  /** A dungeon run or a single fight of the sandbox (M2). */
  const kindInputs = SETUP_KINDS.map((kind) =>
    h("input", {
      attrs: {
        type: "radio",
        name: "setup-kind",
        id: `kind-${kind}`,
        value: kind,
        checked: model.kind === kind,
      },
      on: { change: () => change({ kind }) },
    }),
  );
  const kindChoice = h(
    "div",
    { class: "kind-choice", attrs: { role: "radiogroup", "aria-label": "What to play" } },
    SETUP_KINDS.map((kind, i) =>
      h(
        "label",
        { class: "kind-option", attrs: { for: `kind-${kind}` }, title: KIND_TITLES[kind] },
        kindInputs[i],
        h("b", null, KIND_NAMES[kind]),
        h("span", { class: "muted small" }, KIND_TITLES[kind]),
      ),
    ),
  );

  const autoBox = h("input", {
    attrs: { type: "checkbox", id: "setup-auto", checked: model.auto },
    on: { change: () => change({ auto: autoBox.checked }, false) },
  });
  const companionCount = companionSlots(content);
  const jobs = companionJobs(content);

  /** Opens another place, which takes a moment to come: one press is enough. */
  const place = (id: string, text: string, title: string, open: () => void, look = "") =>
    h(
      "button",
      {
        class: look,
        title,
        attrs: { type: "button", id },
        on: {
          click: (e) => {
            (e.currentTarget as HTMLButtonElement).disabled = true;
            open();
          },
        },
      },
      text,
    );
  const beginButton = (look?: string) =>
    place(
      "new-story",
      "New adventurer",
      options.onContinue
        ? "Sign up at the adventurers' guild with somebody new, whose story takes the place of this one"
        : "Sign up at the adventurers' guild with somebody new",
      options.onNewStory,
      look,
    );
  /** What to press first: the story, from where it stands. */
  const storyButton = options.onContinue
    ? place(
        "continue-story",
        "Continue the story",
        "Back to the city, with your adventurer and whoever came along",
        options.onContinue,
        "primary start",
      )
    : beginButton("primary start");

  const head = h(
    "header",
    { class: "setup-head" },
    h(
      "div",
      { class: "setup-title" },
      h("h1", null, "Dungeon Surge"),
      h(
        "span",
        { class: "muted" },
        companionCount > 0
          ? `Your character and up to ${count(companionCount, "companion")}: into a dungeon, or against one monster group.`
          : "Your character: into a dungeon, or against one monster group.",
      ),
    ),
    h("nav", { class: "setup-places" }, options.onContinue && beginButton()),
  );
  /** For trying things out, not part of the game. */
  const tools = h(
    "div",
    { class: "setup-tools" },
    h("span", { class: "tools-name" }, "Workshop"),
    h(
      "button",
      {
        title: "Try the swappable hair, faces and armour on one character",
        attrs: { type: "button", id: "wardrobe" },
        on: { click: () => options.onWardrobe() },
      },
      "Character test",
    ),
    h(
      "button",
      {
        title: "Change jobs, skills, items and the rest of the game's data",
        attrs: { type: "button", id: "editor" },
        on: { click: () => options.onEditor() },
      },
      options.edits > 0 ? `Edit game data (${count(options.edits, "edit")})` : "Edit game data",
    ),
    h(
      "label",
      {
        attrs: { for: "seed" },
        title:
          "The seed decides every roll: the same seed, party and choices replay the same fight.",
      },
      "Seed ",
    ),
    seedInput,
    h(
      "button",
      {
        attrs: { type: "button", id: "random-seed" },
        on: { click: () => change({ seed: randomSeed() }) },
      },
      "Random",
    ),
    h(
      "label",
      {
        class: "auto",
        attrs: { for: "setup-auto" },
        title: "Let the AI play your character too",
      },
      autoBox,
      " Auto",
    ),
  );
  const launch = h("div", { class: "launch" }, tools, storyButton);
  const element = h(
    "div",
    { class: "play setup-screen" },
    h("div", { class: "setup-hearth" }, hearthView, head, launch),
    h(
      "div",
      { class: "setup-choices" },
      h(
        "div",
        { class: "practice" },
        h("h2", null, "Practice"),
        h("p", { class: "muted" }, "With any party you like. It changes nothing in the story."),
        h(
          "div",
          { class: "practice-ways" },
          startButton,
          place(
            "city",
            "Visit the city",
            "Walk about the city, with the party below, and into the dungeon",
            options.onCity,
          ),
        ),
      ),
      kindChoice,
      options.notes.length > 0 &&
        h(
          "ul",
          { class: "problems notes" },
          options.notes.map((note) => h("li", null, note)),
        ),
      launchNotes,
      h(
        "div",
        { class: "setup-columns" },
        h(
          "section",
          { class: "setup-section setup-encounter" },
          firstHeading,
          territories,
          encounters,
        ),
        h(
          "section",
          { class: "setup-section setup-party" },
          h("h2", null, "Your party"),
          partyPicker,
          h(
            "div",
            { class: "party-part part-leader" },
            h(
              "h3",
              null,
              "Your character",
              h(
                "span",
                { class: "part-about" },
                "The leader: the one you play. If it goes down, the fight is lost.",
              ),
            ),
            leaderSlot,
          ),
          h(
            "div",
            { class: "party-part part-companions" },
            h(
              "h3",
              null,
              "Companions",
              h(
                "span",
                { class: "part-about" },
                jobs.length > 0
                  ? `Up to ${companionCount}, who fight by themselves. You choose their points and their gear; they take no orders in a fight.`
                  : "The game data has no companion job yet.",
              ),
            ),
            companionList,
          ),
          combos,
        ),
      ),
    ),
    overlay,
  );

  const hearth = lightHearth({
    content,
    territory: model.territory,
    scene: options.scene,
    host: hearthView,
    covered: () => ({ top: head.offsetHeight, bottom: launch.offsetHeight }),
    onFace: (i, face) => faces[i]?.replaceChildren(...(face ? [face] : [])),
  });

  replace(options.root, element);
  render();

  return {
    close() {
      hearth.close();
      element.remove();
    },
  };
}
