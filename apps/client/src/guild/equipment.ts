/**
 * The equipment page of the adventurer card: what somebody wears, place by place, what they have on
 * hand as small pictures, and changing it. In the dungeon it can only be looked at.
 */
import type { CharacterBuild, Content, ItemInstance } from "@dungeonsurge/content";
import { h, replace, type Child } from "../dom.ts";
import { itemLabel } from "../run/text.ts";
import { ALL_ITEMS, type ItemFilter } from "../itemFilter.ts";
import { focusFilter, itemShelf, itemTile } from "../itemShelf.ts";
import { closePopover, refreshPopover, tells } from "../popover.ts";
import { possessive } from "../text.ts";
import { aboutItem, itemFace } from "../things.ts";
import { cardFacts, guildStar } from "./card.ts";
import { gearPlaces, handRows, makesRoom, type GearPlace, type HandRow } from "./gear.ts";

/** What can be done with gear: `item` is its place on hand, `replace` and `worn` among what is worn. */
export type GearChange =
  { type: "equip"; item: number; replace?: number } | { type: "unequip"; worn: number };

export interface CardGear {
  /** What is on hand now. */
  items(): readonly ItemInstance[];
  /** What that is called: the store in town, or the pack. */
  place: string;
  /** Said when there is nothing. */
  empty: string;
  /** Why gear can't be changed here; without it, it can. */
  closed?: string;
  /** Makes the change: the build as it is then, or a sentence that says why not. */
  change?(change: GearChange): { ok: true; build: CharacterBuild } | { ok: false; error: string };
}

/** Draws the page for `build`; `onBuild` hears of every change. */
export function equipmentPage(
  content: Content,
  build: CharacterBuild,
  gear: CardGear,
  onBuild: (build: CharacterBuild) => void,
): HTMLElement {
  /** The place that was tapped: what is put on goes there. */
  let chosen: string | null = null;
  let filter = ALL_ITEMS;

  const facts = h("dl", { class: "pass-facts" });
  const said = h("p", { class: "gear-said", attrs: { role: "status" } }, gear.closed);
  const places = h("div", { class: "gear-places" });
  const hand = h("section", { class: "gear-hand" });

  function act(change: GearChange, done: string): void {
    const result = gear.change?.(change);
    if (!result) return;
    closePopover();
    if (result.ok) onBuild((build = result.build));
    draw();
    said.classList.toggle("is-refused", !result.ok);
    replace(said, result.ok ? done : result.error);
    said.scrollIntoView({ block: "nearest" });
    // What was tapped is gone, or somewhere else now.
    const place = chosen && places.querySelector<HTMLElement>(`[data-place="${chosen}"]`);
    (place || page.querySelector<HTMLElement>("[data-thing]"))?.focus({ preventScroll: true });
  }

  const button = (name: string, label: string, about: string, click: () => void) =>
    h(
      "button",
      {
        class: "primary",
        attrs: { type: "button", "data-gear": name, "aria-label": about },
        on: { click },
      },
      label,
    );

  /** `place`: tapped on the body; without it a slot was chosen over the shelf, or none. */
  function look(next: ItemFilter, place: string | null): void {
    filter = next;
    chosen = place;
    if (!gear.closed) replace(said);
    draw();
  }

  function takeOff(item: ItemInstance, worn: number): Child {
    const { name } = itemLabel(content, item);
    return button("take-off", "Take off", `Take off the ${name}`, () =>
      act({ type: "unequip", worn }, `${name}: it is ${gear.place}.`),
    );
  }

  /** A place on the body: tells what is worn there, and shows what else could be. */
  function placeButton({ id, slot, name, worn, partOf }: GearPlace): HTMLElement {
    const what = worn ? itemLabel(content, worn.item).name : "Empty";
    const element = h(
      "button",
      {
        class: `gear-place${worn && !partOf ? "" : " is-empty"}`,
        attrs: {
          type: "button",
          "data-place": id,
          "aria-pressed": String(id === chosen),
          "aria-label": `${name}: ${what}`,
        },
      },
      worn ? itemFace(content, worn.item) : h("span", { class: "slot-face" }),
      h(
        "span",
        null,
        h("small", null, name),
        h("b", null, partOf ? `With ${partOf.toLowerCase()}` : what),
      ),
    );
    if (worn)
      tells(element, {
        name: `place-${id}`,
        label: `${name}: ${what}`,
        about: () => aboutItem(content, worn.item, { wearer: build }),
        ...(gear.change && { acts: () => takeOff(worn.item, worn.at) }),
      });
    element.addEventListener("click", () => {
      // The shelf goes with the sheet: both open, both closed.
      const on = worn ? element.getAttribute("aria-expanded") === "true" : id !== chosen;
      look(on ? { slot, type: null } : ALL_ITEMS, on ? id : null);
      if (!page.parentElement?.querySelector(".thing-popover:focus-within"))
        places.querySelector<HTMLElement>(`[data-place="${id}"]`)?.focus({ preventScroll: true });
    });
    return element;
  }

  function handTile(row: HandRow, place: GearPlace | null): HTMLElement {
    const { item, at, text, refused } = row;
    const { name } = itemLabel(content, item);
    const putOn = (): Child =>
      button(`put-on-${at}`, "Put on", `Put on the ${name}`, () => {
        const room = makesRoom(content, place, item);
        act(
          { type: "equip", item: at, ...(room !== undefined && { replace: room }) },
          `You wear the ${name} now.`,
        );
      });
    return itemTile(content, row, {
      name: `hand-${at}`,
      dim: refused,
      wearer: build,
      note: h("p", { class: `gear-change${refused ? " is-refused" : ""}` }, text),
      ...(gear.change && !refused && { acts: putOn }),
    });
  }

  function draw(): void {
    const all = gearPlaces(content, build);
    const place = all.find(({ id }) => id === chosen) ?? null;
    replace(
      facts,
      cardFacts(content, build).facts.map(({ name, value }) =>
        h("div", null, h("dt", null, name), h("dd", null, value)),
      ),
    );
    replace(places, all.map(placeButton));
    const items = gear.items();
    replace(
      hand,
      h("h3", null, "On hand"),
      items.length === 0
        ? h("p", { class: "gear-none" }, gear.empty)
        : itemShelf(content, handRows(content, build, items, place), {
            filter,
            onFilter: (next) => {
              const before = filter;
              // The place that was tapped stays, as long as it is of the slot that is shown.
              look(next, place?.slot === next.slot ? chosen : null);
              focusFilter(hand, next, before);
            },
            tile: (row) => handTile(row, place),
            none: "Nothing for this place.",
          }),
    );
    refreshPopover(page);
  }

  const page = h(
    "article",
    {
      class: "guild-card gear-page",
      attrs: { "aria-label": `Equipment of ${build.name}` },
    },
    h(
      "header",
      { class: "pass-head" },
      h("span", { class: "pass-star" }, guildStar()),
      h("span", { class: "pass-guild" }, `${possessive(build.name)} equipment`),
    ),
    facts,
    said,
    h("div", { class: "gear-columns" }, places, hand),
  );
  draw();
  return page;
}
