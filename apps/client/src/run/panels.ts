/**
 * The world screen's side panels: the party (health, injuries, XP, heals,
 * gear), the supplies and the pack (items to equip or break down,
 * materials, survey data). Plain HTML, rebuilt when the run changes. Every
 * button sends a `RunCommand`; during a fight they are off, with a sentence.
 */
import { indexContent, type Content, type ItemInstance } from "@dungeonsurge/content";
import { memberMaxHp, type RunCommand, type RunState } from "@dungeonsurge/core";
import { h, replace, type Child } from "../dom.ts";
import { memberName } from "./log.ts";
import { hpText, injuryText, packLocked } from "./status.ts";
import { itemLabel, materialLines, surveysText } from "./text.ts";

export interface RunPanels {
  party: HTMLElement;
  supplies: HTMLElement;
  pack: HTMLElement;
  update(state: RunState): void;
}

export function createRunPanels(content: Content, send: (command: RunCommand) => void): RunPanels {
  const index = indexContent(content);
  const party = h("section", { class: "panel run-party" });
  const supplies = h("section", { class: "panel run-supplies" });
  const pack = h("section", { class: "panel run-pack" });
  /** The last state drawn: the panels are rebuilt only when it changes in what they show. */
  let shownKey = "";

  function itemName(label: ReturnType<typeof itemLabel>): Child {
    return h(
      "span",
      { class: "item-label", title: [label.rarity, ...label.details].join("\n") },
      h("span", { class: "item-name", style: { color: label.color } }, label.name),
      h("span", { class: "muted small" }, ` ${label.rarity}`),
      label.affixes.length > 0 &&
        h("span", { class: "affix-name small" }, ` · ${label.affixes.join(", ")}`),
    );
  }

  function lockedLine(locked: string | null): Child {
    return locked && h("p", { class: "muted small run-locked" }, locked);
  }

  function equipmentLine(
    member: number,
    item: ItemInstance,
    slot: number,
    locked: string | null,
  ): HTMLElement {
    return h(
      "li",
      { class: "gear-line" },
      itemName(itemLabel(content, item)),
      h(
        "button",
        {
          class: "small-button",
          attrs: { type: "button", "data-unequip": `${member}:${slot}`, disabled: locked !== null },
          title: locked ?? "Take it off and put it in the pack",
          on: { click: () => send({ type: "unequip", member, item: slot }) },
        },
        "Take off",
      ),
    );
  }

  function renderParty(state: RunState, locked: string | null): void {
    const heals = content.supplies
      .filter((supply) => supply.use.kind === "heal")
      .map((supply) => ({ supply, left: state.supplies[supply.id] ?? 0 }))
      .filter(({ left }) => left > 0);
    replace(
      party,
      h("h3", null, "Party"),
      state.party.map((member, i) => {
        const max = Math.max(1, memberMaxHp(content, member.build));
        const share = Math.max(0, Math.min(1, member.hp / max));
        return h(
          "div",
          { class: `run-member${member.downed ? " is-downed" : ""}`, attrs: { "data-member": i } },
          h(
            "div",
            { class: "member-head" },
            h("b", null, memberName(state, i)),
            i === 0 && h("span", { class: "muted small" }, " · you"),
            h("span", { class: "muted small" }, ` · level ${member.build.level}`),
            h("span", { class: "member-xp small" }, ` · ${member.xp} XP this run`),
          ),
          h(
            "div",
            {
              class: "hp-bar",
              title: `${member.hp} / ${max} HP`,
              attrs: { "data-hp": member.hp, "data-max-hp": max },
            },
            h("div", { class: "hp-fill", style: { width: `${Math.round(share * 100)}%` } }),
            h("span", { class: "hp-text" }, hpText(content, member)),
          ),
          member.injuries.length > 0 &&
            h(
              "ul",
              { class: "injuries" },
              member.injuries.map((injury) => h("li", null, injuryText(injury))),
            ),
          heals.map(({ supply, left }) =>
            h(
              "button",
              {
                class: "small-button",
                attrs: { type: "button", "data-heal": `${i}:${supply.id}`, disabled: !!locked },
                title: locked ?? supply.description,
                on: { click: () => send({ type: "useSupply", supply: supply.id, member: i }) },
              },
              `${supply.name} (${left})`,
            ),
          ),
          member.build.equipment.length > 0 &&
            h(
              "ul",
              { class: "member-gear" },
              member.build.equipment.map((item, slot) => equipmentLine(i, item, slot, locked)),
            ),
        );
      }),
    );
  }

  function renderSupplies(state: RunState, locked: string | null): void {
    replace(
      supplies,
      h("h3", null, "Supplies"),
      lockedLine(locked),
      h(
        "ul",
        { class: "supply-list" },
        content.supplies.map((supply) => {
          const left = state.supplies[supply.id] ?? 0;
          const off = left <= 0 || locked !== null;
          let use: Child;
          if (supply.use.kind === "heal") {
            const picker = h(
              "select",
              {
                attrs: {
                  "aria-label": `${supply.name}: who drinks it`,
                  "data-supply": supply.id,
                  disabled: off,
                },
                on: {
                  change: () => {
                    const member = Number(picker.value);
                    picker.value = "";
                    if (Number.isInteger(member)) {
                      send({ type: "useSupply", supply: supply.id, member });
                    }
                  },
                },
              },
              h("option", { attrs: { value: "", selected: true } }, "Use on..."),
              state.party.map((_, i) => h("option", { attrs: { value: i } }, memberName(state, i))),
            );
            use = picker;
          } else {
            use = h(
              "button",
              {
                class: "small-button",
                attrs: { type: "button", "data-supply": supply.id, disabled: off },
                title: locked ?? supply.description,
                on: { click: () => send({ type: "useSupply", supply: supply.id }) },
              },
              supply.use.kind === "rest"
                ? "Rest (everyone)"
                : supply.use.kind === "survey"
                  ? "Survey this room"
                  : "Use",
            );
          }
          return h(
            "li",
            { class: left > 0 ? "" : "is-empty", title: supply.description },
            h("span", { class: "supply-name" }, supply.name),
            h("b", { class: "supply-count" }, ` × ${left}`),
            use,
          );
        }),
      ),
    );
  }

  function renderPack(state: RunState, locked: string | null): void {
    const materials = materialLines(content, state.pack.materials);
    replace(
      pack,
      h(
        "h3",
        null,
        "Pack",
        h(
          "span",
          { class: "muted small" },
          " · lost if your character goes down, kept if you leave",
        ),
      ),
      lockedLine(locked),
      state.pack.items.length === 0
        ? h("p", { class: "muted" }, "No gear yet.")
        : h(
            "ul",
            { class: "pack-items" },
            state.pack.items.map((item, i) => {
              const picker = h(
                "select",
                {
                  attrs: { "aria-label": "Equip on", "data-equip": i, disabled: locked !== null },
                  on: {
                    change: () => {
                      const member = Number(picker.value);
                      picker.value = "";
                      if (Number.isInteger(member)) send({ type: "equip", item: i, member });
                    },
                  },
                },
                h("option", { attrs: { value: "", selected: true } }, "Equip on..."),
                state.party.map((_, m) =>
                  h("option", { attrs: { value: m } }, memberName(state, m)),
                ),
              );
              return h(
                "li",
                { class: "pack-item" },
                itemName(itemLabel(content, item)),
                picker,
                h(
                  "button",
                  {
                    class: "small-button",
                    attrs: { type: "button", "data-disassemble": i, disabled: locked !== null },
                    title: locked ?? "Break it down into crafting materials. It is gone for good.",
                    on: { click: () => send({ type: "disassemble", item: i }) },
                  },
                  "Disassemble",
                ),
              );
            }),
          ),
      h(
        "div",
        { class: "pack-materials" },
        h("b", null, "Materials: "),
        materials.length > 0
          ? materials.map((m, i) =>
              h(
                "span",
                { title: index.materials.get(m.id)?.description ?? "" },
                `${i > 0 ? ", " : ""}${m.count} ${m.name}`,
              ),
            )
          : h("span", { class: "muted" }, "none"),
      ),
      h(
        "div",
        { class: "pack-surveys" },
        h("b", null, "Survey data: "),
        state.pack.surveys > 0
          ? surveysText(state.pack.surveys)
          : h("span", { class: "muted" }, "none"),
      ),
    );
  }

  return {
    party,
    supplies,
    pack,
    update(state) {
      const locked = packLocked(state);
      // Rebuilt only when what they show changed: not twenty times a second while walking.
      const key = JSON.stringify([
        locked,
        state.party.map((m) => [m.hp, m.downed, m.xp, m.injuries, m.build]),
        state.supplies,
        state.pack,
      ]);
      if (key === shownKey) return;
      shownKey = key;
      renderParty(state, locked);
      renderSupplies(state, locked);
      renderPack(state, locked);
    },
  };
}
