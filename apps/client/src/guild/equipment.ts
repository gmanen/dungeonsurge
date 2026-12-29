/**
 * The equipment page of the adventurer card: what somebody wears, place by place, what they have on
 * hand, and changing it. In the dungeon it can only be looked at.
 */
import type { CharacterBuild, Content, ItemInstance } from "@dungeonsurge/content";
import { indexContent } from "@dungeonsurge/content";
import { itemFacts } from "../describe.ts";
import { h, replace, type Child } from "../dom.ts";
import { itemLabel } from "../run/text.ts";
import { buildResult } from "../setup/editor.ts";
import { weaponMoveText } from "../skillText.ts";
import { andList, count, possessive } from "../text.ts";
import { itemFace } from "../things.ts";
import { cardFacts, guildStar } from "./card.ts";
import { gearPlaces, handRows, makesRoom } from "./gear.ts";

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
  const index = indexContent(content);
  /** The place that was tapped: what is on hand is what fits there. */
  let chosen: string | null = null;

  const facts = h("dl", { class: "pass-facts" });
  const said = h("p", { class: "gear-said", attrs: { role: "status" } }, gear.closed);
  const places = h("div", { class: "gear-places" });
  const hand = h("section", { class: "gear-hand" });

  function act(change: GearChange, done: string): void {
    const result = gear.change?.(change);
    if (!result) return;
    if (result.ok) onBuild((build = result.build));
    draw();
    said.classList.toggle("is-refused", !result.ok);
    replace(said, result.ok ? done : result.error);
    said.scrollIntoView({ block: "nearest" });
    // What was tapped is gone, or somewhere else now.
    const place = chosen && places.querySelector<HTMLElement>(`[data-place="${chosen}"]`);
    (place || page.querySelector<HTMLElement>("[data-gear]"))?.focus({ preventScroll: true });
  }

  const button = (name: string, label: string, about: string, click: () => void) =>
    h(
      "button",
      {
        class: "gear-do",
        attrs: { type: "button", "data-gear": name, "aria-label": about },
        on: { click },
      },
      label,
    );

  /** The attacks of a weapon, folded until somebody wants to read them; null for what is no weapon. */
  function attacks(item: ItemInstance): Child {
    const type = index.weapons.get(index.items.get(item.item)?.attack?.type ?? "");
    if (!type) return null;
    const user = { skills: buildResult(content, build).spec?.skills ?? build.skills };
    const told = (id: string) => weaponMoveText(content, user, id);
    const line = (kind: string, name: string, facts: readonly string[]): HTMLElement =>
      h("p", null, h("strong", null, `${kind}: ${name}. `), facts.join(" "));
    const combo = type.basic.map((id) => told(id)[0]!);
    const one = (kind: string, id: string | undefined): Child => {
      if (!id) return null;
      const [name = "", ...facts] = told(id);
      return line(kind, name, facts);
    };
    return h(
      "details",
      { class: "gear-attacks" },
      h("summary", null, "Its attacks"),
      line("Basic", andList(combo), [
        `${count(combo.length, "blow")} in a row, then from the start.`,
      ]),
      one("Heavy", type.heavy),
      one("Special", type.special),
    );
  }

  /** The name in the colour of its rarity, as far as that can be read on paper, and what it does. */
  function about(item: ItemInstance, many = 1): Child {
    const label = itemLabel(content, item);
    const base = index.items.get(item.item);
    const type = index.weapons.get(base?.attack?.type ?? "");
    const plain = (index.rarities.get(item.rarity)?.affixCount ?? 0) === 0;
    return [
      h(
        "b",
        { class: plain ? "" : "is-fine", style: { "--rarity": label.color } },
        many > 1 ? `${label.name} × ${many}` : label.name,
      ),
      !plain && h("small", null, label.rarity),
      type && h("p", null, `${type.name}. ${type.about}`),
      base && h("p", null, itemFacts(content, base).join(" · ")),
      label.details.map((detail) => h("p", null, detail)),
      attacks(item),
    ];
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
    replace(
      places,
      all.map(({ id, name, worn, partOf }) => {
        const what = worn ? itemLabel(content, worn.item).name : "Empty";
        return h(
          "button",
          {
            class: `gear-place${worn && !partOf ? "" : " is-empty"}`,
            attrs: {
              type: "button",
              "data-place": id,
              "aria-pressed": String(id === chosen),
              "aria-label": `${name}: ${what}`,
            },
            on: {
              click: () => {
                chosen = id === chosen ? null : id;
                if (!gear.closed) replace(said);
                draw();
                places
                  .querySelector<HTMLElement>(`[data-place="${id}"]`)
                  ?.focus({ preventScroll: true });
              },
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
      }),
    );

    const items = gear.items();
    const rows = handRows(content, build, items, place);
    const worn = place?.worn;
    replace(
      hand,
      place &&
        worn && [
          h("h3", null, place.name),
          h(
            "ul",
            null,
            h(
              "li",
              { class: "is-worn" },
              itemFace(content, worn.item),
              h("div", null, about(worn.item)),
              gear.change &&
                button(
                  "take-off",
                  "Take off",
                  `Take off the ${itemLabel(content, worn.item).name}`,
                  () => {
                    const { name } = itemLabel(content, worn.item);
                    act({ type: "unequip", worn: worn.at }, `${name}: it is ${gear.place}.`);
                  },
                ),
            ),
          ),
        ],
      h("h3", null, place ? `On hand: ${place.name.toLowerCase()}` : "On hand"),
      rows.length === 0 &&
        h("p", { class: "gear-none" }, items.length === 0 ? gear.empty : "Nothing for this place."),
      h(
        "ul",
        null,
        rows.map(({ item, at, many, text, refused }) =>
          h(
            "li",
            { class: refused ? "is-refused" : "" },
            itemFace(content, item),
            h("div", null, about(item, many), h("p", { class: "gear-change" }, text)),
            gear.change &&
              !refused &&
              button(
                `put-on-${at}`,
                "Put on",
                `Put on the ${itemLabel(content, item).name}`,
                () => {
                  const room = makesRoom(content, place, item);
                  act(
                    { type: "equip", item: at, ...(room !== undefined && { replace: room }) },
                    `You wear the ${itemLabel(content, item).name} now.`,
                  );
                },
              ),
          ),
        ),
      ),
    );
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
