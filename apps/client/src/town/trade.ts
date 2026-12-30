/**
 * The pages of what the player owns in town: the store, where the party dresses from it; a guild's
 * quartermaster, who sells and buys; and where the things of a craft are made, by its guild or by the player.
 * Every button sends a `TownCommand`: the rules are in the core, and so are the sentences when it refuses.
 */
import {
  indexContent,
  moneyText,
  type Content,
  type ItemInstance,
  type Opens,
  type Recipe,
  type Ware,
} from "@dungeonsurge/content";
import {
  applyTownCommand,
  missingCost,
  plainItem,
  salvageOf,
  type TownCommand,
  type TownState,
} from "@dungeonsurge/core";
import { itemFacts } from "../describe.ts";
import { h, replace, type Child } from "../dom.ts";
import { itemLabel, materialsText, surveysText } from "../run/text.ts";
import { andList } from "../text.ts";
import { aboutItem, itemFace, putOn, thingFace, whoWears } from "../things.ts";
import { openSheet } from "./sheet.ts";

export type TradePage = Exclude<Opens, { panel: "quests" }> | { panel: "store" };

export interface TradeOptions {
  content: Content;
  page: TradePage;
  state: TownState;
  /** Something was bought, sold, made or put on: it is so at once. */
  onChange(state: TownState): void;
  /** Somebody's portrait, when there is one. */
  face(member: number): Node | null;
  onClose(): void;
}

export function openTrade(host: HTMLElement, options: TradeOptions): { close(): void } {
  const { content, page } = options;
  const index = indexContent(content);
  let { state } = options;
  /** The thing in the store that tells about itself, by the name of its tile. */
  let shown: string | null = null;

  const purse = h("p", { class: "purse", attrs: { role: "status", "aria-label": "Your money" } });
  const said = h("p", { class: "trade-said", attrs: { role: "status" } });
  /** A guild sells on one page and makes the things of its craft on another; both are at hand wherever one opens one. */
  const guild =
    page.panel === "shop"
      ? index.guilds.get(page.guild)
      : page.panel === "craft"
        ? content.guilds.find((g) => g.craft === page.craft)
        : undefined;
  const craftId = page.panel === "craft" ? page.craft : guild?.craft;
  const craft = content.recipes.some((r) => r.craft === craftId)
    ? index.crafts.get(craftId!)
    : undefined;
  let making = page.panel === "craft";
  /** What was made last, while it can be put on from here: its place in the store. */
  let fresh: number | null = null;
  const { greetings = [] } = (!making && guild?.quartermaster) || {};
  const greeting = greetings[Math.floor(Math.random() * greetings.length)];
  const main = h("div", { class: "things-columns town-columns" });
  const sheet = openSheet(host, {
    title: guild?.name ?? craft?.page ?? "Your store in town",
    aside: purse,
    onClose: options.onClose,
  });
  // The words stay where they are while the page below them is scrolled.
  const pages = h("nav", { class: "trade-pages", attrs: { "aria-label": "Pages" } });
  if (guild && craft) sheet.body.append(pages);
  sheet.body.append(said, main);

  const turnTo = (title: string, on: boolean): HTMLElement =>
    h(
      "button",
      {
        class: "small-button",
        attrs: {
          type: "button",
          "data-page": on ? "craft" : "shop",
          "aria-pressed": String(making === on),
        },
        on: {
          click: () => {
            making = on;
            fresh = null;
            replace(said);
            draw();
            main.scrollTop = 0;
            pages.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
          },
        },
      },
      title,
    );

  /** `done`: what is said once it is done. */
  function act(command: TownCommand, done: string): void {
    const result = applyTownCommand(content, state, command);
    fresh = null;
    said.classList.toggle("is-refused", !result.ok);
    if (result.ok) {
      state = { store: result.store, party: result.party };
      options.onChange(state);
    }
    // What was tapped may be drawn anew: the same button has the focus afterwards.
    const at = document.activeElement?.getAttribute("data-do");
    draw();
    replace(said, result.ok ? done : result.error);
    if (at) main.querySelector<HTMLElement>(`[data-do="${at}"]:not(:disabled)`)?.focus();
  }

  const button = (
    label: Child,
    name: string,
    off: string | null,
    click: () => void,
    look = "small-button",
  ): HTMLElement =>
    h(
      "button",
      {
        class: look,
        title: off ?? "",
        attrs: { type: "button", "data-do": name, disabled: off !== null },
        on: { click },
      },
      label,
    );

  const row = (face: Node, name: string, about: Child, ...actions: Child[]): HTMLElement =>
    h(
      "li",
      null,
      face,
      h("div", null, h("b", { class: "item-name" }, name), about),
      h("div", { class: "trade-do" }, actions),
    );
  const small = (...text: Child[]): HTMLElement => h("p", { class: "muted" }, text);
  const section = (title: string, ...inside: Child[]): HTMLElement =>
    h("section", { class: "trade-part" }, h("h3", null, title), inside);
  const materialFace = (id: string, count?: number): HTMLElement => {
    const material = index.materials.get(id);
    const rarity = index.rarities.get(material?.rarity ?? "");
    const color = rarity && rarity.affixCount > 0 ? rarity.color : undefined;
    return thingFace(material!.symbol, count, color);
  };

  // --- the quartermaster ----------------------------------------------------------------

  function wareRow(ware: Ware, at: number): HTMLElement {
    const { store } = state;
    const cost = moneyText(content, ware.price);
    const { name, face, about, has } = wareWords(ware);
    const off =
      store.gold < ware.price ? `You have ${moneyText(content, store.gold)}, not ${cost}.` : null;
    return row(
      face,
      name,
      [h("p", null, about), has > 0 && small(`You have ${has}`)],
      button(
        cost,
        `buy-${at}`,
        off,
        () => act({ type: "buy", guild: guild!.id, ware: at }, `${name}: it is in your store.`),
        "small-button primary",
      ),
    );
  }

  function wareWords(ware: Ware): { name: string; face: Node; about: string; has: number } {
    const { store } = state;
    switch (ware.kind) {
      case "item": {
        const item = index.items.get(ware.item)!;
        return {
          name: item.name,
          face: itemFace(content, plainItem(content, ware.item)),
          about: itemFacts(content, item).join(" · "),
          has: store.items.filter((i) => i.item === ware.item).length,
        };
      }
      case "supply": {
        const supply = index.supplies.get(ware.supply)!;
        const has = store.supplies[supply.id] ?? 0;
        return {
          name: supply.name,
          face: thingFace(supply.symbol),
          about: supply.description,
          has,
        };
      }
      case "material": {
        const material = index.materials.get(ware.material)!;
        return {
          name: material.name,
          face: materialFace(material.id),
          about: material.description,
          has: store.materials[material.id] ?? 0,
        };
      }
    }
  }

  function drawShop(): void {
    const { sells, buys } = guild!.quartermaster;
    const wanted = buys.filter(({ material }) => (state.store.materials[material] ?? 0) > 0);
    const taken = andList(buys.map(({ material }) => index.materials.get(material)!.name));
    replace(
      main,
      section("For sale", h("ul", { class: "trade-rows" }, sells.map(wareRow))),
      section(
        "What they take",
        buys.length === 0
          ? small("Nothing: this guild has all it needs.")
          : wanted.length === 0
            ? small(`${taken}. You have none.`)
            : h(
                "ul",
                { class: "trade-rows" },
                wanted.map(({ material, price }) => {
                  const has = state.store.materials[material] ?? 0;
                  const { name } = index.materials.get(material)!;
                  const sell = (count: number) => () =>
                    act(
                      { type: "sell", guild: guild!.id, material, count },
                      `${count} ${name} for ${moneyText(content, price * count)}.`,
                    );
                  return row(
                    materialFace(material, has),
                    name,
                    small(`${moneyText(content, price)} each`),
                    button("Sell one", `sell-${material}`, null, sell(1)),
                    has > 1 && button("Sell all", `sell-all-${material}`, null, sell(has)),
                  );
                }),
              ),
      ),
    );
  }

  // --- making things ----------------------------------------------------------------------

  /** What a recipe makes, in words and as a picture. */
  function madeWords({ makes }: Recipe): ReturnType<typeof wareWords> {
    if (makes.kind === "item") return wareWords({ ...makes, price: 1 });
    const { count } = makes;
    const words = wareWords({ kind: "supply", supply: makes.supply, price: 1 });
    const { symbol } = index.supplies.get(makes.supply)!;
    return { ...words, face: thingFace(symbol, count > 1 ? count : undefined) };
  }

  /** What the player's character would say to a piece of gear that is not made yet: why it is of no use to them. */
  function noUse({ makes }: Recipe): string | null {
    const me = state.party[0];
    return me && makes.kind === "item"
      ? putOn(content, me, plainItem(content, makes.item)).refused
      : null;
  }

  function makeIt(recipe: Recipe, name: string, buy: boolean): void {
    act({ type: "make", recipe: recipe.id, ...(buy && { buy }) }, `${name}: it is in your store.`);
    // Whoever has just made a weapon wants to try it.
    if (recipe.makes.kind !== "item" || said.classList.contains("is-refused") || noUse(recipe))
      return;
    fresh = state.store.items.length - 1;
    const me = state.party[0]!;
    said.append(
      " ",
      button("Put it on", "wear-fresh", null, () => {
        if (fresh !== null)
          act({ type: "equip", item: fresh, member: 0 }, `${me.name} wears the ${name}.`);
      }),
    );
  }

  function recipeRow(recipe: Recipe): HTMLElement {
    const { store } = state;
    const { name, face, about, has } = madeWords(recipe);
    const need = (name: string, count: number, has: number): HTMLElement =>
      h(
        "li",
        { class: has < count ? "is-short" : "" },
        h("b", null, `${has}/${count}`),
        ` ${name}`,
      );
    const short =
      recipe.needs.some((n) => (store.materials[n.material] ?? 0) < n.count) ||
      store.surveys < (recipe.surveys ?? 0);
    const cost = missingCost(content, store, recipe);
    const refused = noUse(recipe);
    return row(
      face,
      name,
      [
        h("p", null, about),
        refused && small(refused),
        h(
          "ul",
          { class: "pack-materials trade-needs", attrs: { "aria-label": "What it takes" } },
          recipe.needs.map((n) =>
            need(index.materials.get(n.material)!.name, n.count, store.materials[n.material] ?? 0),
          ),
          recipe.surveys !== undefined && need("surveyed rooms", recipe.surveys, store.surveys),
        ),
        has > 0 && small(`You have ${has}`),
      ],
      short && cost !== null
        ? button(
            `Make it: ${moneyText(content, cost)}`,
            `make-${recipe.id}`,
            store.gold < cost ? `You have ${moneyText(content, store.gold)}.` : null,
            () => makeIt(recipe, name, true),
            "small-button primary",
          )
        : button(
            "Make it",
            `make-${recipe.id}`,
            short ? "Something is missing." : null,
            () => makeIt(recipe, name, false),
            "small-button primary",
          ),
    );
  }

  function drawCraft(): void {
    const recipes = content.recipes.filter((r) => r.craft === craft!.id);
    const kits = content.supplies.filter((s) => s.use.kind === "survey").map((s) => s.name);
    const used = new Set(recipes.flatMap((r) => r.needs.map((n) => n.material)));
    const sellers = content.guilds.filter((g) =>
      g.quartermaster.sells.some((w) => w.kind === "material" && used.has(w.material)),
    );
    const kinds = { weapon: "Weapons", armor: "Armor", accessory: "Accessories" };
    const kindOf = ({ makes }: Recipe) =>
      makes.kind === "item" ? index.items.get(makes.item)!.kind : null;
    const rows = (some: Recipe[]) => h("ul", { class: "trade-rows" }, some.map(recipeRow));
    const others = recipes.filter((r) => kindOf(r) === null);
    replace(
      main,
      h(
        "div",
        null,
        others.length > 0 && section("What you can make", rows(others)),
        Object.entries(kinds).map(([kind, title]) => {
          // What the player's character can use comes first.
          const some = recipes
            .filter((r) => kindOf(r) === kind)
            .toSorted((a, b) => Number(noUse(a) !== null) - Number(noUse(b) !== null));
          return some.length > 0 && section(title, rows(some));
        }),
      ),
      section(
        "Where it comes from",
        !craft!.player &&
          small(
            "Bring the materials, and the guild makes it while you wait. Whatever you lack can be bought with it, at the price on the button.",
          ),
        recipes.some((r) => r.surveys !== undefined) &&
          small(
            `A room counts as surveyed once you have used a ${andList(kits)} in it, and have brought the page home.`,
          ),
        !craft!.player &&
          small("You find materials in the dungeon, or break down gear in your store."),
        sellers.map((g) =>
          small(
            `The ${g.name}: ${andList(
              g.quartermaster.sells.flatMap((w) =>
                w.kind === "material" && used.has(w.material)
                  ? [`${index.materials.get(w.material)!.name} for ${moneyText(content, w.price)}`]
                  : [],
              ),
            )}.`,
          ),
        ),
      ),
    );
  }

  // --- the store --------------------------------------------------------------------------

  const portrait = (member: number): HTMLElement =>
    h("span", { class: "card-face", attrs: { "aria-hidden": "true" } }, options.face(member));

  const tile = (name: string, item: ItemInstance): HTMLElement =>
    h(
      "button",
      {
        class: "thing-tile",
        title: itemLabel(content, item).text,
        attrs: {
          type: "button",
          "data-do": name,
          "aria-label": itemLabel(content, item).text,
          "aria-expanded": String(shown === name),
        },
        on: {
          click: () => {
            shown = shown === name ? null : name;
            replace(said);
            draw();
            main.querySelector<HTMLElement>(`[data-do="${name}"]`)?.focus();
          },
        },
      },
      itemFace(content, item),
    );

  function wearLine(item: ItemInstance, at: number, member: number): HTMLElement {
    const build = state.party[member]!;
    const { text, refused } = putOn(content, build, item);
    return button(
      [
        portrait(member),
        h("span", null, h("b", null, build.name), h("span", { class: "muted" }, text)),
      ],
      `wear-${member}`,
      refused,
      () => {
        shown = null;
        act(
          { type: "equip", item: at, member },
          `${build.name} wears the ${itemLabel(content, item).name}.`,
        );
      },
      "whom-button",
    );
  }

  function gear(): HTMLElement {
    const { items } = state.store;
    const at = items.findIndex((_, i) => `item-${i}` === shown);
    const item = items[at];
    return section(
      "Gear",
      items.length === 0 &&
        small("What you bring out of the dungeon and do not wear is kept here."),
      h(
        "div",
        { class: "thing-tiles" },
        items.map((one, i) => tile(`item-${i}`, one)),
      ),
      item &&
        aboutItem(
          content,
          item,
          h("p", { class: "thing-question" }, whoWears(state.party.length)),
          h(
            "div",
            { class: "thing-whom" },
            state.party.map((_, member) => wearLine(item, at, member)),
          ),
          !index.items.get(item.item)?.unique &&
            button(
              `Break down for ${materialsText(content, salvageOf(content, item)) || "nothing"}`,
              "disassemble",
              null,
              () => {
                shown = null;
                act(
                  { type: "disassemble", item: at },
                  `${itemLabel(content, item).name}: only ${materialsText(content, salvageOf(content, item)) || "nothing"} is left of it.`,
                );
              },
            ),
        ),
    );
  }

  function worn(): HTMLElement {
    return section(
      "What the party wears",
      state.party.map((build, member) => {
        const at = build.equipment.findIndex((_, i) => `worn-${member}-${i}` === shown);
        const item = build.equipment[at];
        return h(
          "div",
          { class: "trade-member" },
          portrait(member),
          h(
            "div",
            null,
            h("b", null, build.name),
            build.equipment.length === 0 && small("Wears nothing: fights unarmed."),
            h(
              "div",
              { class: "thing-tiles" },
              build.equipment.map((one, i) => tile(`worn-${member}-${i}`, one)),
            ),
          ),
          item &&
            aboutItem(
              content,
              item,
              button("Take off", "take-off", null, () => {
                shown = null;
                act(
                  { type: "unequip", member, item: at },
                  `${itemLabel(content, item).name}: it is in your store.`,
                );
              }),
            ),
        );
      }),
    );
  }

  function drawStore(): void {
    const { supplies, materials, surveys } = state.store;
    const mine = content.supplies.filter((s) => (supplies[s.id] ?? 0) > 0);
    const sellers = content.guilds
      .filter((g) => g.quartermaster.sells.some((w) => w.kind === "supply"))
      .map((g) => `the ${g.name}`);
    const stuff = content.materials.filter((m) => (materials[m.id] ?? 0) > 0);
    replace(
      main,
      h("div", null, gear(), worn()),
      h(
        "div",
        null,
        section(
          "Supplies",
          small(
            `Up to ${content.rules.run.carry} of each come along into the dungeon. What is not used comes back, unless the pack is lost.`,
          ),
          mine.length === 0 && small("None yet."),
          sellers.length > 0 && small(`Sold by the quartermasters of ${andList(sellers)}.`),
          h(
            "ul",
            { class: "trade-rows" },
            mine.map((s) => row(thingFace(s.symbol, supplies[s.id]), s.name, small(s.description))),
          ),
        ),
        section(
          "Materials",
          stuff.length + surveys === 0 && small("None yet."),
          h(
            "ul",
            { class: "trade-rows" },
            stuff.map((m) =>
              row(
                materialFace(m.id, materials[m.id]),
                m.name,
                small(
                  `For the ${andList(m.crafts.map((id) => index.crafts.get(id)!.name.toLowerCase()))}`,
                ),
              ),
            ),
          ),
          surveys > 0 && small(`For maps: ${surveysText(surveys)}.`),
        ),
      ),
    );
  }

  function draw(): void {
    replace(purse, moneyText(content, state.store.gold));
    if (guild && craft)
      replace(pages, turnTo("For sale", false), turnTo(craft.page ?? craft.name, true));
    if (craft && making) drawCraft();
    else if (guild) drawShop();
    else drawStore();
  }
  draw();
  if (greeting) replace(said, `“${greeting}”`);
  return { close: sheet.close };
}
