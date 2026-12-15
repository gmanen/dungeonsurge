/** The setup screen: pick an encounter, a build per party slot and a seed, then start. Plain HTML. */
import { indexContent, type Content, type Encounter } from "@dungeonsurge/content";
import { monsterUnitSpec } from "@dungeonsurge/core";
import { skillName } from "../describe.ts";
import { h, replace, type Child } from "../dom.ts";
import { count, titleCase } from "../text.ts";
import { buildSummary } from "./buildCard.ts";
import { customisePanel } from "./customise.ts";
import { miniMap } from "./minimap.ts";
import {
  EMPTY,
  matchingParty,
  partySlots,
  randomSeed,
  setupProblems,
  slotBuild,
  slotProblems,
  type SetupModel,
  type SlotChoice,
} from "./model.ts";

export interface SetupScreenOptions {
  content: Content;
  root: HTMLElement;
  model: SetupModel;
  /** Things to tell the player on arrival (a deep link that could not be followed...). */
  notes: string[];
  onChange(model: SetupModel): void;
  onStart(model: SetupModel): void;
}

export function openSetupScreen(options: SetupScreenOptions): { close(): void } {
  const { content } = options;
  const index = indexContent(content);
  let model = options.model;
  /** Slot whose customise panel is open. */
  let customising: number | null = null;

  const encounters = h("div", { class: "encounter-list" });
  const partyPicker = h("div", { class: "party-picker" });
  const slots = h("div", { class: "slots" });
  const launch = h("div", { class: "launch" });
  const drawer = h("div", { class: "drawer", attrs: { hidden: true } });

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

  function monsterLines(encounter: Encounter): Child[] {
    const groups = new Map<string, { text: string; title: string; elite: boolean; n: number }>();
    for (const placed of encounter.monsters) {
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
            `Attack ${spec.attack.damage}, range ${spec.attack.range}`,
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
        return h(
          "label",
          { class: `encounter-card${selected ? " is-selected" : ""}` },
          h("input", {
            attrs: { type: "radio", name: "encounter", value: encounter.id, checked: selected },
            on: { change: () => change({ encounter: encounter.id }) },
          }),
          h(
            "div",
            { class: "encounter-body" },
            h("div", { class: "encounter-name" }, encounter.name),
            h("p", null, encounter.description),
            h("ul", { class: "monster-list" }, monsterLines(encounter)),
            h(
              "div",
              { class: "muted small" },
              `Arena radius ${encounter.arenaRadius} · ${count(encounter.blocked.length, "wall")} · room for ${encounter.playerStarts.length}`,
            ),
          ),
          miniMap(encounter),
        );
      }),
    );
  }

  // --- party ----------------------------------------------------------------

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
        h("option", { attrs: { value: party.id, selected: party.id === match } }, party.name),
      ),
    );
    replace(
      partyPicker,
      h("label", { attrs: { for: "party" } }, "Whole party "),
      select,
      h("span", { class: "muted small" }, " or pick a build for each slot below."),
    );

    replace(
      slots,
      model.slots.map((slot, i) => {
        const build = slotBuild(content, slot);
        const problems = slotProblems(content, slot);
        const picker = h(
          "select",
          {
            attrs: { "aria-label": `Build for slot ${i + 1}`, "data-slot": i },
            on: {
              change: () =>
                setSlot(i, picker.value === "" ? EMPTY : { kind: "preset", id: picker.value }),
            },
          },
          h("option", { attrs: { value: "", selected: slot.kind === "empty" } }, "Empty slot"),
          slot.kind === "custom" &&
            h(
              "option",
              { attrs: { value: "custom", selected: true, disabled: true } },
              `${slot.build.name} (custom)`,
            ),
          content.presets.map((preset) =>
            h(
              "option",
              {
                attrs: {
                  value: preset.id,
                  selected: slot.kind === "preset" && slot.id === preset.id,
                },
              },
              `${preset.name} · ${titleCase(preset.id)}`,
            ),
          ),
        );
        return h(
          "div",
          {
            class: `slot-card${build ? "" : " is-empty"}${problems.length > 0 ? " has-problems" : ""}`,
          },
          h(
            "div",
            { class: "slot-head" },
            h("span", { class: "slot-number" }, `Slot ${i + 1}`),
            picker,
          ),
          build
            ? buildSummary(content, build)
            : h("p", { class: "muted" }, "Nobody here. The party fights without this slot."),
          problems.length > 0 &&
            h(
              "ul",
              { class: "problems" },
              problems.map((problem) => h("li", null, problem)),
            ),
          build &&
            h(
              "button",
              {
                class: "customise-button",
                attrs: { type: "button", "data-customise": i },
                on: {
                  click: () => {
                    customising = i;
                    renderDrawer();
                  },
                },
              },
              "Customise",
            ),
        );
      }),
    );
  }

  function renderDrawer(): void {
    const slot = customising !== null ? model.slots[customising] : undefined;
    const build = slot ? slotBuild(content, slot) : null;
    const i = customising;
    drawer.hidden = !build;
    if (!build || i === null) {
      replace(drawer);
      return;
    }
    const close = (): void => {
      customising = null;
      renderDrawer();
    };
    replace(
      drawer,
      customisePanel({
        content,
        slotName: `slot ${i + 1}`,
        build,
        onClose: close,
        onApply: (next) => {
          customising = null;
          setSlot(i, { kind: "custom", build: next });
        },
      }),
    );
  }

  // --- seed and start -------------------------------------------------------

  function renderLaunch(): void {
    const problems = setupProblems(content, model);
    replace(
      launch,
      problems.length > 0 &&
        h(
          "ul",
          { class: "problems" },
          [...new Set(problems)].map((problem) => h("li", null, problem)),
        ),
      h(
        "button",
        {
          class: "primary start",
          attrs: { type: "button", id: "start", disabled: problems.length > 0 },
          on: { click: () => options.onStart(model) },
        },
        "Start fight",
      ),
    );
  }

  function render(): void {
    renderEncounters();
    renderParty();
    renderDrawer();
    renderLaunch();
    if (seedInput.value !== String(model.seed)) seedInput.value = String(model.seed);
  }

  const autoBox = h("input", {
    attrs: { type: "checkbox", id: "setup-auto", checked: model.auto },
    on: { change: () => change({ auto: autoBox.checked }, false) },
  });

  const element = h(
    "div",
    { class: "setup-screen" },
    h(
      "header",
      { class: "setup-head" },
      h("h1", null, "Dungeon Surge"),
      h(
        "span",
        { class: "muted" },
        "Combat sandbox (M1): four characters against a monster group, on hexes.",
      ),
    ),
    options.notes.length > 0 &&
      h(
        "ul",
        { class: "problems notes" },
        options.notes.map((note) => h("li", null, note)),
      ),
    h(
      "div",
      { class: "setup-columns" },
      h(
        "section",
        { class: "setup-section setup-encounter" },
        h("h2", null, "1. Encounter"),
        encounters,
        h("h2", null, "3. Seed"),
        h(
          "div",
          { class: "seed-row" },
          h("label", { attrs: { for: "seed" } }, "Seed "),
          seedInput,
          h(
            "button",
            {
              attrs: { type: "button", id: "random-seed" },
              on: { click: () => change({ seed: randomSeed() }) },
            },
            "Random",
          ),
        ),
        h(
          "p",
          { class: "muted small" },
          "The seed decides every roll: the same seed, party and choices replay the same fight.",
        ),
        h(
          "label",
          { class: "auto", attrs: { for: "setup-auto" } },
          autoBox,
          " Auto: let the AI play the party too",
        ),
        launch,
      ),
      h(
        "section",
        { class: "setup-section setup-party" },
        h("h2", null, "2. Party"),
        partyPicker,
        slots,
      ),
    ),
    drawer,
  );

  replace(options.root, element);
  render();

  return {
    close() {
      element.remove();
    },
  };
}
