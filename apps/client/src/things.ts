/**
 * Small drawings of what one carries: an item, a supply, a material. The data says which one stands for a
 * thing (`symbol`), its rarity gives the frame. Simple shapes until there are painted ones.
 */
import {
  indexContent,
  type CharacterBuild,
  type Content,
  type ItemInstance,
  type ThingSymbol,
} from "@dungeonsurge/content";
import { wearing } from "@dungeonsurge/core";
import { itemFacts } from "./describe.ts";
import { h, type Child } from "./dom.ts";
import { drawShapes, type Shapes } from "./fight/symbols.ts";
import { itemLabel, itemsText } from "./run/text.ts";
import { buildResult } from "./setup/editor.ts";
import { weaponMoveText } from "./skillText.ts";
import { andList, count, signed } from "./text.ts";

const upright = (...paths: string[]): Shapes => ({ paths });
/** Long things are drawn standing and laid across the square. */
const across = (...paths: string[]): Shapes => ({ paths, turn: 45 });
const disc = (x: number, y: number, r: number): string =>
  `M${x - r} ${y}A${r} ${r} 0 1 0 ${x + r} ${y}A${r} ${r} 0 1 0 ${x - r} ${y}Z`;

/** On a square of 48, like the symbols of moves. What lies within a shape is cut out of it. */
const DRAWINGS: Record<ThingSymbol, Shapes> = {
  sword: across(
    "M24 -6L28.5 0V31H19.5V0ZM23.2 3V28H24.8V3Z",
    "M12 31L24 33L36 31V36L24 38L12 36Z",
    "M22 38H26V48H22Z",
    disc(24, 50.5, 3.6),
  ),
  dagger: across(
    "M24 3L29 12L28 28H20L19 12ZM23.3 11V26H24.7V11Z",
    "M14 28L24 30L34 28V32.5L24 34.5L14 32.5Z",
    "M21.8 35H26.2V44H21.8Z",
    disc(24, 46.5, 3.4),
  ),
  greatsword: across(
    "M24 -8L31 1L30 28H18L17 1ZM22.8 3V24H25.2V3Z",
    "M7 27L24 30.5L41 27L39 32.5L24 36L9 32.5Z",
    "M21.8 36H26.2V51H21.8Z",
    disc(24, 53, 3.6),
  ),
  mace: across(
    "M22 -6H26L28 -2L34 -1L33 4L37 8L33 12L34 17L28 18L26 21H22L20 18L14 17L15 12L11 8L15 4L14 -1L20 -2ZM20 3V13H22V3ZM26 3V13H28V3Z",
    "M21.8 22H26.2V52H21.8Z",
  ),
  hammer: across(
    "M8 0L12 -2H35L41 3V13L35 17H12L8 15ZM13 1.5V13.5H15.5V1.5Z",
    "M21.5 18H26.5V54H21.5Z",
    "M21.5 -6H26.5V-3H21.5Z",
  ),
  wand: across(
    "M24 -8C25 1 28 4 36 5C28 6 25 9 24 18C23 9 20 6 12 5C20 4 23 1 24 -8Z",
    "M22.4 19H25.6L26.8 52H21.2Z",
  ),
  staff: across(
    "M24 -7C32 -7 36 -1 36 5C36 12 31 16 26 17V55H22V17C17 16 12 12 12 5C12 1 14 -3 17 -5C15 5 18 11 24 11C29 11 31 7 31 4C31 0 28 -3 24 -3Z",
    disc(23.5, 3.5, 3.6),
  ),
  spear: across(
    "M24 -10L30.5 5L26.5 13H21.5L17.5 5ZM23.4 -1V9H24.6V-1Z",
    "M20.5 14.5H27.5V18H20.5Z",
    "M22.5 19.5H25.5V57H22.5Z",
  ),
  bow: {
    paths: [
      "M12 -5C38 6 38 42 12 53L14 48.5C31 38 31 10 14 -0.5Z",
      "M12.6 0H14.2V48H12.6Z",
      "M3 22.6H42V25.4H3ZM41 18.5L51 24L41 29.5Z",
    ],
    turn: -45,
  },
  shield: upright(
    `${disc(24, 24, 20)}${disc(24, 24, 16.6)}`,
    `${disc(24, 24, 15)}${disc(24, 24, 7.6)}M16.6 9V15.5H18V9ZM30 9V15.5H31.4V9ZM16.6 32.5V39H18V32.5ZM30 32.5V39H31.4V32.5Z`,
    disc(24, 24, 5.8),
  ),
  "tower-shield": upright(
    "M9 6C18 1.5 30 1.5 39 6V36C35 42 29 45 24 47C19 45 13 42 9 36ZM12.5 8.5V34.5C15.5 39 20 41.5 24 43C28 41.5 32.5 39 35.5 34.5V8.5C28 5.5 20 5.5 12.5 8.5Z",
    "M14.5 10C17 9 20 8.4 22.6 8.3V21H14.5ZM25.4 8.3C28 8.4 31 9 33.5 10V21H25.4ZM14.5 23.8H22.6V40C19.5 38.8 16.5 37 14.5 34ZM25.4 23.8H33.5V34C31.5 37 28.5 38.8 25.4 40Z",
  ),
  orb: upright(
    `${disc(24, 19, 15)}M14 18C14.5 12 18.5 9 23 8.500C19 11 17 14 16.5 18.500Z`,
    "M11 34C18 38.5 30 38.5 37 34L35 39L39 45H9L13 39Z",
  ),
  cap: upright(
    "M7 30C6 15 14 7 24 7C34 7 42 15 41 30ZM23.3 10V29H24.700V10Z",
    "M4 32C16 30.5 32 30.5 44 32V38C32 36 16 36 4 38Z",
  ),
  helm: upright(
    "M8 25C8 11 15 4 24 4C33 4 40 11 40 25V38L29 45V31H37V24H11V31H19V45L8 38ZM23.2 6.500V21H24.800V6.500Z",
  ),
  vest: upright(
    "M14 5L19 8C21 13 27 13 29 8L34 5L39 10C37 15 37 19 39 23L37 44H11L9 23C11 19 11 15 9 10ZM23.3 15V42H24.700V15ZM19 20V21.500H22V20ZM26 20V21.500H29V20ZM19 27V28.500H22V27ZM26 27V28.500H29V27ZM19 34V35.500H22V34ZM26 34V35.500H29V34Z",
  ),
  mail: upright(
    "M15 5L20 8C22 11 26 11 28 8L33 5L45 13L40 23L36 21V41L31 45L27.5 41L24 45L20.5 41L17 45L12 41V21L8 23L3 13ZM15 16H18V18H15ZM21 16H24V18H21ZM27 16H30V18H27ZM18 21H21V23H18ZM24 21H27V23H24ZM30 21H33V23H30ZM15 26H18V28H15ZM21 26H24V28H21ZM27 26H30V28H27ZM18 31H21V33H18ZM24 31H27V33H24ZM30 31H33V33H30ZM15 36H18V38H15ZM21 36H24V38H21ZM27 36H30V38H27Z",
  ),
  robe: upright(
    "M18 3L24 8L30 3L36 7L45 26L38 30L34 22L39 45H9L14 22L10 30L3 26L12 7ZM23.2 12V23H24.800V12ZM14.5 24.500L14 27H34L33.5 24.500ZM23.2 29V44H24.800V29Z",
  ),
  plate: upright(
    "M13 6L20 9C22 11 26 11 28 9L35 6C41 6 45 11 45 17L38 20L36 31H12L10 20L3 17C3 11 7 6 13 6ZM23.3 13V29H24.700V13ZM13 20.500C16 24.5 20 24.5 22 22V20C19.5 22 16 22 13 18.500ZM35 20.500C32 24.5 28 24.5 26 22V20C28.5 22 32 22 35 18.500Z",
    "M12 33H36L38 38H10ZM10 40H23V46H12ZM25 40H38L36 46H25Z",
  ),
  gloves: upright(
    "M15 33V26L7 19C6 14.5 11 13 13.5 16L16.5 19V8C16.5 4.5 21 4.5 21 8V17H22.500V5.500C22.5 2 27 2 27 5.500V17H28.500V7.500C28.5 4 33 4 33 7.500V19H34.300V12C34.3 9 38 9 38 12V25L34 33Z",
    "M13 35H36L39 45H10ZM13.5 39.300H35.500V40.700H13.500Z",
  ),
  leggings: upright(
    "M12 4H36L40 45H28.500L24.5 19H23.500L19.5 45H8ZM13 9V11H35V9ZM14 27V28.500H20V27ZM28 27V28.500H34V27Z",
  ),
  boots: upright(
    "M14 3H31V26C32 31 43 31 43 39H14ZM14 9V11H31V9ZM24 17V18.500H30V17ZM24 22V23.500H30V22Z",
    "M13 41H44V46H29L27 44L25 46H13Z",
  ),
  amulet: upright(
    "M7 3C7 18 14 27 24 28C34 27 41 18 41 3H38C38 15 32.5 23.5 24 25C15.5 23.5 10 15 10 3Z",
    "M24 26L33 35L24 47L15 35ZM24 30L19.5 35H28.500Z",
  ),
  ring: upright(
    `${disc(24, 31, 15)}${disc(24, 31, 10.5)}`,
    "M17 2H31L36 9L24 20L12 9ZM18 5L16 9H32L30 5Z",
  ),
  flask: upright(
    "M18 3H30V8H28V17C36 20 40 25 40 32C40 40 33 46 24 46C15 46 8 40 8 32C8 25 12 20 20 17V8H18ZM22 25V30H17V34H22V39H26V34H31V30H26V25Z",
  ),
  bread: upright(
    "M4 29C4 17 13 11 24 11C35 11 44 17 44 29C44 35 41 38 36 38H12C7 38 4 35 4 29ZM13 17L16.5 27L18.5 26L15.5 16ZM22.5 14L24 25H26L24.8 14ZM32 15.500L32.5 26L34.5 25.500L34.2 16.500Z",
  ),
  map: upright(
    "M5 8L17 12L31 8L43 12V42L31 38L17 42L5 38ZM16.3 15V38.500H17.700V15ZM30.3 11.500V35H31.700V11.500ZM21 29L23 31L25.5 28.500L28 31L30 29L27.5 26.500L30 24L28 22L25.5 24.500L23 22L21 24L23.5 26.500ZM8 18L13 20V22L8 20ZM34 17L40 19V21L34 19Z",
  ),
  route: upright(
    "M5 6H43V42H5ZM9 33V38H14V33ZM16 28V33H21V28ZM23 30V35H28V30ZM29 24V29H34V24ZM30 10V21H32V17H39L36.5 13.500L39 10Z",
  ),
  chest: upright(
    "M9 9H39C43 9 45 13 45 20H28V17H20V20H3C3 13 5 9 9 9ZM3 22H20V29H28V22H45V41H3Z",
    "M22 19H26V27H22Z",
  ),
  metal: upright(
    "M9 27L16 17H36L43 27L41 38H7ZM17.5 19.5L13 26H38L34.5 19.5Z",
    "M20 5L30 8L27 14L17 12Z",
  ),
  hide: upright(
    "M12 4L18 9H30L36 4L43 10L38 17V31L43 39L35 44L30 39H18L13 44L5 39L10 31V17L5 10ZM15 14V34H16.5V14ZM31.5 14V34H33V14Z",
  ),
  cloth: upright(
    "M6 14L30 6L42 12L18 21ZM6 17L17 23.5V29L6 22.5ZM19.5 23.5L42 15V20.5L19.5 29ZM6 26L17 32.5V38L6 31.5ZM19.5 32.5L42 24V29.5L19.5 38Z",
  ),
  timber: upright(
    `M12 6L42 16V28L12 18Z${disc(9, 12, 6)}${disc(9, 12, 2.5)}`,
    `M12 24L42 34V46L12 36Z${disc(9, 30, 6)}${disc(9, 30, 2.5)}`,
  ),
  bone: across(
    "M20.5 12V36C15 34 11 39 14.5 43C16.5 45.5 20 45 24 41.5C28 45 31.5 45.5 33.5 43C37 39 33 34 27.5 36V12C33 14 37 9 33.5 5C31.5 2.5 28 3 24 6.5C20 3 16.5 2.5 14.5 5C11 9 15 14 20.5 12Z",
  ),
  thread: upright(
    "M11 4H37V10H33V38H37V44H11V38H15V10H11ZM17 13V15.5L31 18V15.5ZM17 20V22.5L31 25V22.5ZM17 27V29.5L31 32V29.5Z",
    "M34.5 30C41 30 39 38 45 36V38.5C37 40.5 40 32.5 34.5 32.5Z",
  ),
  leaf: upright(
    "M42 5C44 24 35 37 17 34C13 25 20 8 42 5ZM36 11L20 30L21.5 31.5L37.5 12Z",
    "M16 32L18.5 34.5L8 45L5 43Z",
  ),
  gem: upright(
    "M14 8H34L44 20L24 44L4 20ZM14.5 11L8.5 18.5H16L21 11ZM27 11L32 18.5H39.5L33.5 11ZM17.5 21.5L24 38.5L30.5 21.5Z",
  ),
  scroll: upright(
    "M12 4H38C43 4 44 12 39 12H36V36H40C44 36 43 44 38 44H12C5 44 5 36 10 36H12V12H10C5 12 6 4 12 4ZM17 16V18H31V16ZM17 22V24H31V22ZM17 28V30H26V28Z",
  ),
  ink: upright(
    "M17 17H31V22C38 25 41 31 40 44H8C7 31 10 25 17 22ZM12 34V41H36V34C28 31 20 37 12 34Z",
    "M44 2C33 3 27 8 25 15H28C31 11 38 12 44 2Z",
  ),
  essence: upright(
    "M24 2C26 16 32 22 46 24C32 26 26 32 24 46C22 32 16 26 2 24C16 22 22 16 24 2ZM24 15C23 20 20 23 15 24C20 25 23 28 24 33C25 28 28 25 33 24C28 23 25 20 24 15Z",
  ),
};

export const drawThing = (symbol: ThingSymbol): SVGSVGElement => drawShapes(DRAWINGS[symbol]);

/** The face of an item for its tile: the drawing in the colour of its rarity. */
export function itemFace(content: Content, instance: ItemInstance): HTMLElement {
  const index = indexContent(content);
  const symbol = index.items.get(instance.item)?.symbol;
  // What is plain needs no colour to say so.
  const rarity = index.rarities.get(instance.rarity);
  const color = rarity && rarity.affixCount > 0 ? rarity.color : "transparent";
  return h(
    "span",
    { class: "slot-face", style: { "--rarity": color }, attrs: { "aria-hidden": "true" } },
    symbol && drawThing(symbol),
  );
}

/** The attacks of a weapon, folded until somebody wants to read them; null for what is no weapon. */
function attacksOf(content: Content, item: ItemInstance, wearer?: CharacterBuild): Child {
  const index = indexContent(content);
  const type = index.weapons.get(index.items.get(item.item)?.attack?.type ?? "");
  if (!type) return null;
  // What somebody has learned changes their blows.
  const skills = wearer ? (buildResult(content, wearer).spec?.skills ?? wearer.skills) : {};
  const told = (id: string) => weaponMoveText(content, { skills }, id);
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

/** What an item tells about itself: `many` when there are several alike, in the hands of `wearer`. */
export function aboutItem(
  content: Content,
  item: ItemInstance,
  { many = 1, wearer }: { many?: number; wearer?: CharacterBuild | undefined } = {},
): HTMLElement {
  const index = indexContent(content);
  const label = itemLabel(content, item);
  const base = index.items.get(item.item);
  const type = index.weapons.get(base?.attack?.type ?? "");
  const slots = (base?.occupies ?? []).map((id) => index.slots.get(id)?.name.toLowerCase() ?? id);
  return h(
    "div",
    { class: "thing-about" },
    h(
      "b",
      { class: "item-name", style: { color: label.color } },
      many > 1 ? `${label.name} × ${many}` : label.name,
    ),
    h("p", { class: "muted" }, `${label.rarity}, ${andList(slots)}`),
    type && h("p", null, `${type.name}. ${type.about}`),
    base && h("p", null, itemFacts(content, base).join(" · ")),
    label.details.map((detail) => h("p", { class: "affix-name" }, detail)),
    attacksOf(content, item, wearer),
  );
}

/** What a material tells about itself. */
export function aboutMaterial(content: Content, id: string): Child {
  const index = indexContent(content);
  const material = index.materials.get(id);
  if (!material) return null;
  const crafts = material.crafts.map((craft) => index.crafts.get(craft)!.name.toLowerCase());
  return [
    h("b", { class: "item-name" }, material.name),
    h("p", null, material.description),
    crafts.length > 0 && h("p", { class: "muted" }, `For the ${andList(crafts)}.`),
  ];
}

/** The face of a material in the colour of its rarity, with how many there are. */
export function materialFace(content: Content, id: string, many?: number): HTMLElement {
  const index = indexContent(content);
  const material = index.materials.get(id)!;
  const rarity = index.rarities.get(material.rarity);
  return thingFace(
    material.symbol,
    many,
    rarity && rarity.affixCount > 0 ? rarity.color : undefined,
  );
}

/** What other gear does to somebody, better and worse: "+2 armor, -1 attack". "" when nothing changes. */
export function gearChange(content: Content, now: CharacterBuild, then: CharacterBuild): string {
  const [a, b] = [buildResult(content, now).spec, buildResult(content, then).spec];
  if (!a || !b) return "";
  const changes: Array<[number, string]> = [
    [b.attack.damage - a.attack.damage, "attack"],
    [b.armor - a.armor, "armor"],
    [b.maxHp - a.maxHp, "health"],
    [b.speed - a.speed, "speed"],
  ];
  return changes
    .map(([by, what]) => [signed(by), what] as const)
    .filter(([much]) => !/^[+-]0$/.test(much))
    .map(([much, what]) => `${much} ${what}`)
    .join(", ");
}

/** What becomes of somebody who puts a thing on: what it takes the place of and what that changes, or why they can't. */
export function putOn(
  content: Content,
  build: CharacterBuild,
  item: ItemInstance,
  options: { replace?: number } = {},
): { text: string; refused: string | null } {
  const edit = wearing(content, build, item, options);
  if (!edit.ok) return { text: edit.error, refused: edit.error };
  const gone = build.equipment.filter((worn) => !edit.build.equipment.includes(worn));
  const place = gone.length > 0 ? `instead of ${itemsText(content, gone)}` : "has room for it";
  const change = gearChange(content, build, edit.build);
  return { text: change ? `${place}: ${change}` : place, refused: null };
}

/** Said in the dungeon wherever gear is looked at (D48). */
export const GEAR_WAITS = "Gear is changed in the city.";

/** The question over those who could wear a thing: each of them is a button. */
export const whoWears = (party: number): string =>
  party > 1 ? "Who puts it on?" : "Tap to put it on";

/** The face of a supply, a material or a plain thing to buy, with how many there are. */
export const thingFace = (symbol: ThingSymbol, count?: number, color = "transparent") =>
  h(
    "span",
    { class: "slot-face", style: { "--rarity": color }, attrs: { "aria-hidden": "true" } },
    drawThing(symbol),
    count !== undefined && h("b", { class: "thing-count" }, count),
  );

/** What was found, the rarest first; things of one rarity stay in the order they were found. */
export function bestFirst(content: Content, items: readonly ItemInstance[]): ItemInstance[] {
  const { rarities } = indexContent(content);
  const affixes = (item: ItemInstance): number => rarities.get(item.rarity)?.affixCount ?? 0;
  return items.toSorted((a, b) => affixes(b) - affixes(a));
}
