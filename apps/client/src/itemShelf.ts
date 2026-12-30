/** Gear as a shelf of small pictures, each telling about itself when asked, under filters by slot and type. */
import {
  indexContent,
  type CharacterBuild,
  type Content,
  type Supply,
} from "@dungeonsurge/content";
import { h, type Child } from "./dom.ts";
import { filterChoices, passes, type ItemFilter, type ItemStack } from "./itemFilter.ts";
import { thingTile, type Told } from "./popover.ts";
import { itemLabel } from "./run/text.ts";
import { aboutItem, aboutMaterial, itemFace, materialFace, thingFace } from "./things.ts";

/** A picture of gear that tells about itself, and with `acts` what can be done with it. */
export function itemTile(
  content: Content,
  stack: Pick<ItemStack, "item" | "many">,
  more: Pick<Told, "name" | "acts"> & {
    /** Said under what it is. */
    note?: Child;
    /** Of no use to who looks at it. */
    dim?: boolean;
    /** Whose blows a weapon tells of. */
    wearer?: CharacterBuild | undefined;
  },
): HTMLElement {
  const { item, many } = stack;
  const { text } = itemLabel(content, item);
  return thingTile(
    {
      name: more.name,
      label: many > 1 ? `${text}, ${many} of them` : text,
      about: () => [aboutItem(content, item, { many, wearer: more.wearer }), more.note],
      ...(more.acts && { acts: more.acts }),
    },
    [itemFace(content, item), many > 1 && h("b", { class: "thing-count" }, many)],
    more.dim ? "is-dim" : "",
  );
}

/** A picture of a supply with how many there are. */
export const supplyTile = (
  supply: Supply,
  many: number,
  more: Pick<Told, "acts"> & { dim?: boolean } = {},
): HTMLElement =>
  thingTile(
    {
      name: `supply:${supply.id}`,
      label: `${supply.name}: ${many}`,
      about: () => [
        h("b", { class: "item-name" }, supply.name),
        h("p", null, supply.description),
        h("p", { class: "muted" }, `You have ${many}`),
      ],
      ...(more.acts && { acts: more.acts }),
    },
    thingFace(supply.symbol, many),
    more.dim ? "is-dim" : "",
  );

/** A picture of a material with how many there are. */
export const materialTile = (content: Content, id: string, many: number): HTMLElement =>
  thingTile(
    {
      name: `material:${id}`,
      label: `${indexContent(content).materials.get(id)?.name ?? id}: ${many}`,
      about: () => [aboutMaterial(content, id), h("p", { class: "muted" }, `You have ${many}`)],
    },
    materialFace(content, id, many),
  );

/** The filters over `stacks` and those that pass. Draw it anew with what `onFilter` is told. */
export function itemShelf<S extends ItemStack>(
  content: Content,
  stacks: readonly S[],
  options: {
    filter: ItemFilter;
    onFilter(filter: ItemFilter): void;
    tile(stack: S): HTMLElement;
    /** Said when nothing passes. */
    none: string;
  },
): HTMLElement {
  const { filter, onFilter } = options;
  const { slots, types } = filterChoices(content, stacks, filter.slot);
  const all = stacks.reduce((sum, { many }) => sum + many, 0);
  const chip = (
    row: string,
    id: string | null,
    name: string,
    many: number | null,
    next: ItemFilter,
  ) =>
    h(
      "button",
      {
        class: "item-chip",
        attrs: {
          type: "button",
          "data-filter": `${row}-${id ?? "all"}`,
          "aria-pressed": String(filter[row as keyof ItemFilter] === id),
        },
        on: { click: () => onFilter(next) },
      },
      name,
      many !== null && h("small", null, many),
    );
  const shown = stacks.filter(({ item }) => passes(content, item, filter));
  return h(
    "div",
    { class: "item-shelf" },
    (slots.length > 1 || filter.slot !== null) &&
      h(
        "div",
        { class: "item-chips", attrs: { role: "group", "aria-label": "Show by slot" } },
        chip("slot", null, "All", all, { slot: null, type: null }),
        slots.map(({ id, name, many }) => chip("slot", id, name, many, { slot: id, type: null })),
      ),
    (types.length > 1 || filter.type !== null) &&
      h(
        "div",
        { class: "item-chips is-types", attrs: { role: "group", "aria-label": "Show by type" } },
        chip("type", null, "Every type", null, { ...filter, type: null }),
        types.map(({ id, name, many }) => chip("type", id, name, many, { ...filter, type: id })),
      ),
    shown.length === 0
      ? h("p", { class: "muted shelf-none" }, options.none)
      : h("div", { class: "thing-tiles" }, shown.map(options.tile)),
  );
}

/** After the shelf was drawn anew: the filter that was tapped has the focus again. */
export function focusFilter(page: HTMLElement, filter: ItemFilter, before: ItemFilter): void {
  const row = filter.slot !== before.slot || filter.type === before.type ? "slot" : "type";
  page
    .querySelector<HTMLElement>(`[data-filter="${row}-${filter[row] ?? "all"}"]`)
    ?.focus({ preventScroll: true });
}
