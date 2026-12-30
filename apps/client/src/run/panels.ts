/**
 * What the party carries: everybody with a portrait, health, injuries and what they wear, the
 * supplies and the pack. Things stand as small drawings that tell about themselves, with what can
 * be done with them (`popover.ts`). Every button sends a `RunCommand`; during a fight they
 * are off, with a sentence.
 */
import { indexContent, type Content, type ItemInstance, type Supply } from "@dungeonsurge/content";
import { memberMaxHp, salvageOf, type RunCommand, type RunState } from "@dungeonsurge/core";
import { h, replace, type Child } from "../dom.ts";
import { ALL_ITEMS, itemStacks, type ItemStack } from "../itemFilter.ts";
import { focusFilter, itemShelf, itemTile, materialTile, supplyTile } from "../itemShelf.ts";
import { closePopover, refreshPopover } from "../popover.ts";
import { GEAR_WAITS, putOn } from "../things.ts";
import { memberName } from "./log.ts";
import { hpText, packLocked } from "./status.ts";
import { materialLines, materialsText, surveysText } from "./text.ts";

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
  /** Where newcomers go in, falling costs nothing. */
  const gentle = (state: RunState): boolean =>
    index.territories.get(state.territory)?.newcomers === true;
  let last: RunState | null = null;
  /** What was drawn last: the panels are rebuilt only when it changes. */
  let shownKey = "";
  /** What of the pack somebody wants to see. */
  let filter = ALL_ITEMS;

  const portrait = (member: number): HTMLElement =>
    h("span", { class: "card-face", attrs: { "aria-hidden": "true" } }, face(member));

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
            if (command.type !== "useSupply") closePopover();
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

  function renderParty(state: RunState, locked: string | null): void {
    replace(
      party,
      h("h3", null, "Party"),
      state.party.map((member, i) => {
        const max = Math.max(1, memberMaxHp(content, member.build));
        const share = Math.max(0, Math.min(1, member.hp / max));
        const { equipment } = member.build;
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
              member.injuries.map((injury) => h("li", null, injury.cause)),
            ),
          h(
            "div",
            { class: "thing-tiles" },
            equipment.length === 0 && h("p", { class: "muted" }, "Wears nothing: fights unarmed."),
            itemStacks(content, equipment).map((stack) =>
              itemTile(content, stack, {
                name: `${i}:${stack.at}`,
                wearer: member.build,
                note: h("p", { class: "muted" }, GEAR_WAITS),
              }),
            ),
          ),
        );
      }),
    );
  }

  function supplyActs(state: RunState, supply: Supply, locked: string | null): Child {
    const left = state.supplies[supply.id] ?? 0;
    const off = locked ?? (left > 0 ? null : "There is none left.");
    const { kind } = supply.use;
    return [
      off && h("p", { class: "muted" }, off),
      kind === "heal"
        ? forWhom(state, (member) =>
            action(
              who(state, member, hpText(content, state.party[member]!)),
              { type: "useSupply", supply: supply.id, member },
              { off, data: "drink", class: "whom-button" },
            ),
          )
        : action(
            kind === "rest"
              ? "Rest (everyone)"
              : kind === "chart"
                ? "Lay it out"
                : "Survey this room",
            { type: "useSupply", supply: supply.id },
            { off, data: "use" },
          ),
    ];
  }

  function renderSupplies(state: RunState, locked: string | null): void {
    replace(
      supplies,
      h("h3", null, "Supplies"),
      locked && h("p", { class: "muted small run-locked" }, locked),
      h(
        "div",
        { class: "thing-tiles" },
        content.supplies.map((supply) => {
          const left = state.supplies[supply.id] ?? 0;
          return supplyTile(supply, left, {
            dim: left === 0,
            acts: () => supplyActs(state, supply, locked),
          });
        }),
      ),
    );
  }

  /** What would become of a member who wore it: what it would take the place of, or why it can't. */
  function wouldWear(state: RunState, item: ItemInstance, member: number): HTMLElement {
    const { text, refused } = putOn(content, state.party[member]!.build, item);
    return h(
      "div",
      { class: `whom-line${refused ? " is-dim" : ""}`, attrs: { "data-would-wear": member } },
      who(state, member, text),
    );
  }

  function renderPack(state: RunState, locked: string | null): void {
    const { items, surveys } = state.pack;
    const materials = materialLines(content, state.pack.materials);
    const acts = (stack: ItemStack): Child =>
      !index.items.get(stack.item.item)?.unique &&
      action(
        `Break down for ${materialsText(content, salvageOf(content, stack.item)) || "nothing"}`,
        { type: "disassemble", item: stack.at },
        { off: locked, title: "It is gone for good.", data: "disassemble" },
      );
    replace(
      pack,
      h("h3", null, "Pack"),
      h(
        "p",
        { class: "muted small" },
        gentle(state)
          ? "Yours whatever happens: nothing is lost on a first run."
          : "Lost if your character goes down, kept if you leave.",
      ),
      items.length > 0 &&
        itemShelf(content, itemStacks(content, items), {
          filter,
          onFilter: (next) => {
            const before = filter;
            filter = next;
            renderPack(state, locked);
            focusFilter(pack, next, before);
          },
          tile: (stack) =>
            itemTile(content, stack, {
              name: `pack:${stack.at}`,
              wearer: state.party[0]?.build,
              note: [
                h("p", { class: "thing-question" }, GEAR_WAITS),
                forWhom(state, (member) => wouldWear(state, stack.item, member)),
              ],
              acts: () => acts(stack),
            }),
          none: "Nothing of this kind.",
        }),
      materials.length > 0 &&
        h(
          "div",
          { class: "thing-tiles" },
          materials.map((m) => materialTile(content, m.id, m.count)),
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
    refreshPopover(party, supplies, pack);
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
