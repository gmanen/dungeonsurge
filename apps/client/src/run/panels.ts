/**
 * What the party carries: everybody with a portrait, health, injuries and what they wear, the
 * supplies and the pack. Things stand as small drawings; the one tapped tells about itself below
 * its row, with what can be done with it. Every button sends a `RunCommand`; during a fight they
 * are off, with a sentence.
 */
import { indexContent, type Content, type ItemInstance, type Supply } from "@dungeonsurge/content";
import {
  memberMaxHp,
  salvageOf,
  wearing,
  type RunCommand,
  type RunState,
} from "@dungeonsurge/core";
import { itemFacts } from "../describe.ts";
import { h, replace, type Child } from "../dom.ts";
import { drawThing, itemFace } from "../things.ts";
import { memberName } from "./log.ts";
import { hpText, injuryText, packLocked } from "./status.ts";
import { itemLabel, itemsText, materialLines, materialsText, surveysText } from "./text.ts";

export interface RunPanels {
  party: HTMLElement;
  supplies: HTMLElement;
  pack: HTMLElement;
  update(state: RunState): void;
  /** Somebody's portrait is new. */
  faces(): void;
}

/** `face`: a member's portrait to put in, null as long as there is none. */
export function createRunPanels(
  content: Content,
  send: (command: RunCommand) => void,
  face: (member: number) => Node | null,
): RunPanels {
  const index = indexContent(content);
  const party = h("section", { class: "panel run-party" });
  const supplies = h("section", { class: "panel run-supplies" });
  const pack = h("section", { class: "panel run-pack" });
  let last: RunState | null = null;
  /** What was drawn last: the panels are rebuilt only when it changes. */
  let shownKey = "";
  /** The thing that tells about itself, by the name of its tile. */
  let open: string | null = null;

  const portrait = (member: number): HTMLElement =>
    h("span", { class: "card-face", attrs: { "aria-hidden": "true" } }, face(member));

  /** Weapons first, boots after hats: the order of the slots in the data. */
  const slotOrder = (item: ItemInstance): number =>
    content.slots.findIndex((slot) => index.items.get(item.item)?.occupies.includes(slot.id));

  /** The mouse is told by the tile what a tap shows below it. */
  function tile(name: string, title: string, picture: Child, dim = false): HTMLElement {
    return h(
      "button",
      {
        class: `thing-tile${dim ? " is-dim" : ""}`,
        title,
        attrs: {
          type: "button",
          "data-thing": name,
          "aria-label": title,
          "aria-expanded": String(open === name),
        },
        on: {
          click: () => {
            open = open === name ? null : name;
            draw();
            for (const section of [party, supplies, pack])
              section.querySelector<HTMLElement>(`[data-thing="${name}"]`)?.focus();
          },
        },
      },
      picture,
    );
  }

  function action(
    label: Child,
    command: RunCommand,
    options: { off: string | null; title?: string; data: string; class?: string },
  ): HTMLElement {
    return h(
      "button",
      {
        class: options.class ?? "small-button",
        title: options.off ?? options.title,
        attrs: { type: "button", disabled: options.off !== null, "data-do": options.data },
        on: {
          click: () => {
            // What was tapped is somewhere else now; a supply may be used again.
            if (command.type !== "useSupply") open = null;
            send(command);
          },
        },
      },
      label,
    );
  }

  /** One line per member: a face, a name and what would come of it. */
  const forWhom = (state: RunState, line: (member: number) => HTMLElement): HTMLElement =>
    h(
      "div",
      { class: "thing-whom" },
      state.party.map((_, i) => line(i)),
    );
  const who = (state: RunState, member: number, what: string): Child => [
    portrait(member),
    h("span", null, h("b", null, memberName(state, member)), h("span", { class: "muted" }, what)),
  ];

  function aboutItem(item: ItemInstance, ...actions: Child[]): HTMLElement {
    const label = itemLabel(content, item);
    const base = index.items.get(item.item);
    return h(
      "div",
      { class: "thing-about" },
      h("b", { class: "item-name", style: { color: label.color } }, label.name),
      h("span", { class: "muted" }, ` ${label.rarity}`),
      base && h("p", null, itemFacts(content, base).join(" · ")),
      label.details.map((detail) => h("p", { class: "affix-name" }, detail)),
      actions,
    );
  }

  function renderParty(state: RunState, locked: string | null): void {
    replace(
      party,
      h("h3", null, "Party"),
      state.party.map((member, i) => {
        const max = Math.max(1, memberMaxHp(content, member.build));
        const share = Math.max(0, Math.min(1, member.hp / max));
        const { equipment } = member.build;
        const shown = equipment.findIndex((_, at) => `${i}:${at}` === open);
        const worn = equipment[shown];
        return h(
          "div",
          { class: `run-member${member.downed ? " is-downed" : ""}`, attrs: { "data-member": i } },
          portrait(i),
          h(
            "div",
            { class: "member-body" },
            h(
              "div",
              { class: "member-head" },
              h("b", null, memberName(state, i)),
              h("span", { class: "muted small" }, ` level ${member.build.level}`),
              member.xp > 0 &&
                h("span", { class: "member-xp small" }, ` · ${member.xp} XP this run`),
            ),
            h(
              "div",
              { class: "hp-bar", attrs: { "data-hp": member.hp, "data-max-hp": max } },
              h("div", { class: "hp-fill", style: { width: `${Math.round(share * 100)}%` } }),
              h("span", { class: "hp-text" }, hpText(content, member)),
            ),
          ),
          member.injuries.length > 0 &&
            h(
              "ul",
              { class: "injuries" },
              member.injuries.map((injury) => h("li", null, injuryText(injury))),
            ),
          h(
            "div",
            { class: "thing-tiles" },
            equipment.length === 0 && h("p", { class: "muted" }, "Wears nothing: fights unarmed."),
            equipment
              .map((item, at) => ({ item, at }))
              .sort((a, b) => slotOrder(a.item) - slotOrder(b.item))
              .map(({ item, at }) =>
                tile(`${i}:${at}`, itemLabel(content, item).text, itemFace(content, item)),
              ),
          ),
          worn &&
            aboutItem(
              worn,
              action(
                "Take off",
                { type: "unequip", member: i, item: shown },
                { off: locked, title: "Take it off and put it in the pack", data: "take-off" },
              ),
            ),
        );
      }),
    );
  }

  function aboutSupply(state: RunState, supply: Supply, locked: string | null): HTMLElement {
    const left = state.supplies[supply.id] ?? 0;
    const off = locked ?? (left > 0 ? null : "There is none left.");
    const { kind } = supply.use;
    return h(
      "div",
      { class: "thing-about" },
      h("b", { class: "item-name" }, supply.name),
      h("p", null, supply.description),
      kind === "heal"
        ? forWhom(state, (member) =>
            action(
              who(state, member, hpText(content, state.party[member]!)),
              { type: "useSupply", supply: supply.id, member },
              { off, data: "drink", class: "whom-button" },
            ),
          )
        : action(
            kind === "rest" ? "Rest (everyone)" : "Survey this room",
            { type: "useSupply", supply: supply.id },
            { off, data: "use" },
          ),
    );
  }

  function renderSupplies(state: RunState, locked: string | null): void {
    const shown = content.supplies.find((supply) => `supply:${supply.id}` === open);
    replace(
      supplies,
      h("h3", null, "Supplies"),
      locked && h("p", { class: "muted small run-locked" }, locked),
      h(
        "div",
        { class: "thing-tiles" },
        content.supplies.map((supply) => {
          const left = state.supplies[supply.id] ?? 0;
          return tile(
            `supply:${supply.id}`,
            `${supply.name}: ${left}`,
            h(
              "span",
              { class: "slot-face", attrs: { "aria-hidden": "true" } },
              drawThing(supply.symbol),
              h("b", { class: "thing-count" }, left),
            ),
            left === 0,
          );
        }),
      ),
      shown && aboutSupply(state, shown, locked),
    );
  }

  /** What becomes of a member who puts it on: what it takes the place of, or why it can't. */
  function wearLine(state: RunState, item: number, member: number, off: string | null) {
    const { build } = state.party[member]!;
    const edit = wearing(content, build, state.pack.items[item]!);
    const gone = edit.ok
      ? build.equipment.filter((worn) => !edit.build.equipment.includes(worn))
      : [];
    const what = !edit.ok
      ? edit.error
      : gone.length > 0
        ? `instead of ${itemsText(content, gone)}`
        : "has room for it";
    return action(
      who(state, member, what),
      { type: "equip", item, member },
      { off: off ?? (edit.ok ? null : edit.error), data: "wear", class: "whom-button" },
    );
  }

  function renderPack(state: RunState, locked: string | null): void {
    const { items, surveys } = state.pack;
    const shown = items.findIndex((_, i) => `pack:${i}` === open);
    const materials = materialLines(content, state.pack.materials);
    const item = items[shown];
    replace(
      pack,
      h("h3", null, "Pack"),
      h("p", { class: "muted small" }, "Lost if your character goes down, kept if you leave."),
      items.length > 0 &&
        h(
          "div",
          { class: "thing-tiles" },
          items.map((one, i) =>
            tile(`pack:${i}`, itemLabel(content, one).text, itemFace(content, one)),
          ),
        ),
      item &&
        aboutItem(
          item,
          forWhom(state, (member) => wearLine(state, shown, member, locked)),
          !index.items.get(item.item)?.unique &&
            action(
              `Break down for ${materialsText(content, salvageOf(content, item)) || "nothing"}`,
              { type: "disassemble", item: shown },
              { off: locked, title: "It is gone for good.", data: "disassemble" },
            ),
        ),
      materials.length > 0 &&
        h(
          "ul",
          { class: "pack-materials" },
          materials.map((m) =>
            h(
              "li",
              { title: index.materials.get(m.id)?.description ?? "" },
              h("b", null, m.count),
              ` ${m.name}`,
            ),
          ),
        ),
      surveys > 0 && h("p", { class: "pack-surveys" }, `Survey data: ${surveysText(surveys)}`),
      items.length + materials.length + surveys === 0 && h("p", { class: "muted" }, "Empty yet."),
    );
  }

  function draw(): void {
    if (!last) return;
    const locked = packLocked(last);
    renderParty(last, locked);
    renderSupplies(last, locked);
    renderPack(last, locked);
  }

  return {
    party,
    supplies,
    pack,
    faces: draw,
    update(state) {
      last = state;
      // Rebuilt only when what they show changed: not twenty times a second while walking.
      const key = JSON.stringify([
        packLocked(state),
        state.party.map((m) => [m.hp, m.downed, m.xp, m.injuries, m.build]),
        state.supplies,
        state.pack,
      ]);
      if (key === shownKey) return;
      shownKey = key;
      draw();
    },
  };
}
