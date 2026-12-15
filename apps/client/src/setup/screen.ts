/** The setup screen: pick an encounter, a build per party slot and a seed, then start. Plain HTML. */
import { indexContent, type Content, type Encounter } from "@dungeonsurge/content";
import { monsterUnitSpec } from "@dungeonsurge/core";
import { skillName } from "../describe.ts";
import { h, replace, type Child } from "../dom.ts";
import { count, titleCase } from "../text.ts";
import { buildSummary } from "./buildCard.ts";
import { customisePanel } from "./customise.ts";
import { slotForBuild } from "./editor.ts";
import type { BuildLibrary } from "./library.ts";
import { miniMap } from "./minimap.ts";
import {
  EMPTY,
  levelText,
  levelWarning,
  matchingParty,
  partyLevel,
  partyOf,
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
  /** The builds made in the editor, kept between visits when the browser allows it. */
  library: BuildLibrary;
  /** Things to tell the player on arrival (a deep link that could not be followed...). */
  notes: string[];
  onChange(model: SetupModel): void;
  onStart(model: SetupModel): void;
}

export function openSetupScreen(options: SetupScreenOptions): { close(): void } {
  const { content, library } = options;
  const index = indexContent(content);
  let model = options.model;
  /** Slot whose build editor is open. */
  let customising: number | null = null;

  const encounters = h("div", { class: "encounter-list" });
  const partyPicker = h("div", { class: "party-picker" });
  const slots = h("div", { class: "slots" });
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
      class: "primary start",
      attrs: { type: "button", id: "start" },
      on: { click: () => options.onStart(model) },
    },
    "Start fight",
  );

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
        const elites = encounter.monsters.flatMap((placed) => placed.elite?.name ?? []);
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
              ? h("ul", { class: "monster-list" }, monsterLines(encounter))
              : h("div", { class: "muted small" }, count(encounter.monsters.length, "monster")),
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
          : "Your own mix: pick or edit a build for each slot below.",
      ),
    );

    replace(
      slots,
      model.slots.map((slot, i) => {
        const build = slotBuild(content, slot);
        const problems = slotProblems(content, slot);
        const saved = library.list();
        // A custom build that is no longer in the library still shows as what the slot holds.
        const unsaved =
          slot.kind === "custom" && !saved.some((b) => b.id === slot.build.id) ? slot.build : null;
        const picker = h(
          "select",
          {
            attrs: { "aria-label": `Build for slot ${i + 1}`, "data-slot": i },
            on: {
              change: () => {
                const [kind, id] = picker.value.split(":");
                const own = kind === "custom" ? library.get(id ?? "") : undefined;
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
          h("option", { attrs: { value: "", selected: slot.kind === "empty" } }, "Empty slot"),
          unsaved &&
            h(
              "option",
              { attrs: { value: `custom:${unsaved.id}`, selected: true } },
              `${unsaved.name} · your build`,
            ),
          h(
            "optgroup",
            { attrs: { label: "Presets" } },
            content.presets.map((preset) =>
              h(
                "option",
                {
                  attrs: {
                    value: `preset:${preset.id}`,
                    selected: slot.kind === "preset" && slot.id === preset.id,
                  },
                },
                `${preset.name} · ${titleCase(preset.id)} · level ${preset.level}`,
              ),
            ),
          ),
          saved.length > 0 &&
            h(
              "optgroup",
              { attrs: { label: "Your builds" } },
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
            class: `slot-card${build ? "" : " is-empty"}${problems.length > 0 ? " has-problems" : ""}`,
          },
          h(
            "div",
            { class: "slot-head" },
            h(
              "span",
              { class: "slot-number" },
              `Slot ${i + 1}`,
              slot.kind === "custom" && h("span", { class: "custom-mark" }, " · your build"),
            ),
            h(
              "button",
              {
                class: "customise-button",
                attrs: { type: "button", "data-customise": i },
                title: "Level, jobs, skill points, loadout and gear",
                on: {
                  click: () => {
                    customising = i;
                    renderEditor();
                  },
                },
              },
              build ? "Edit build" : "New build",
            ),
          ),
          picker,
          build
            ? buildSummary(content, build)
            : h("p", { class: "muted" }, "Nobody here. The party fights without this slot."),
          problems.length > 0 &&
            h(
              "ul",
              { class: "problems" },
              problems.map((problem) => h("li", null, problem)),
            ),
        );
      }),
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
    const recommended = index.encounters.get(model.encounter)?.recommendedLevel;
    const panel = customisePanel({
      content,
      slotName: `slot ${i + 1}`,
      build: slotBuild(content, slot),
      library,
      ...(recommended !== undefined ? { startLevel: recommended } : {}),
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
    renderEncounters();
    renderParty();
    renderEditor();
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
      h(
        "div",
        { class: "setup-title" },
        h("h1", null, "Dungeon Surge"),
        h("span", { class: "muted" }, "Combat sandbox: a party of four against a monster group."),
      ),
      h(
        "div",
        { class: "launch" },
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
            title: "Let the AI play the party too",
          },
          autoBox,
          " Auto",
        ),
        startButton,
      ),
    ),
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
        h("h2", null, "1. Encounter"),
        encounters,
      ),
      h(
        "section",
        { class: "setup-section setup-party" },
        h("h2", null, "2. Party"),
        partyPicker,
        slots,
      ),
    ),
    overlay,
  );

  replace(options.root, element);
  render();

  return {
    close() {
      element.remove();
    },
  };
}
