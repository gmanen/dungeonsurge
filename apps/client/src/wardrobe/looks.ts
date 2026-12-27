/**
 * What the character test offers, and characters put together by chance. Pure.
 * The colours are chosen by hand to suit one another: that, not luck, keeps
 * generated characters from looking wrong.
 */
import type { Rng } from "@dungeonsurge/core";
import { KIT_BUILDS } from "../scene/models/builds.ts";
import { KIT_ARMOR, KIT_CROWD, type KitLook } from "../scene/models/kit.ts";

export const SKINS = ["#f8dcc8", "#f0c4a2", "#d9a07a", "#b0744e", "#7c4a32"] as const;
export const HAIRS = [
  "#4a2f22",
  "#2b2830",
  "#a8552e",
  "#d9a94e",
  "#e4ddd4",
  "#8f93a6",
  "#6d3440",
  "#3f5f7c",
] as const;
export const EYES = ["#3f86d8", "#3f9a62", "#b07a2a", "#8a5ac8", "#c04a44", "#6a7486"] as const;

/** Main and trim, in pairs that go together. */
export const CLOTHS = [
  { name: "Blue and gold", main: "#35568f", trim: "#c9a24a" },
  { name: "Crimson and cream", main: "#93303a", trim: "#e2d3b2" },
  { name: "Forest and amber", main: "#3c6446", trim: "#d08a3a" },
  { name: "Slate and teal", main: "#4b5268", trim: "#3f9a98" },
  { name: "Plum and silver", main: "#6a3f78", trim: "#c4c6d8" },
  { name: "White and red", main: "#e6e0d8", trim: "#a83a3c" },
] as const;

/** Hair colours that suit each skin, by place in the lists above. */
const SUITS: ReadonlyArray<readonly number[]> = [
  [0, 1, 2, 3, 4, 5, 6, 7],
  [0, 1, 2, 3, 4, 6],
  [0, 1, 2, 3, 5],
  [0, 1, 4, 6],
  [0, 1, 4],
];

export const FIRST_LOOK: KitLook = {
  hair: "lad",
  face: "lad",
  ears: "round",
  armor: "leather",
  fine: true,
  colors: {
    skin: SKINS[1],
    hair: HAIRS[0],
    eyes: EYES[0],
    main: CLOTHS[0].main,
    trim: CLOTHS[0].trim,
  },
};

/** Somebody new, always the same for the same dice. */
export function chanceLook(rng: Rng): KitLook {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rng.next() * list.length)] as T;
  const skin = Math.floor(rng.next() * SKINS.length);
  const cloth = pick(CLOTHS);
  const head = pick(KIT_CROWD);
  return {
    hair: head,
    face: head,
    ears: "round",
    build: pick([undefined, ...KIT_BUILDS]),
    armor: pick(KIT_ARMOR),
    fine: rng.next() < 0.5,
    colors: {
      skin: SKINS[skin] as string,
      hair: HAIRS[pick(SUITS[skin] as readonly number[])] as string,
      eyes: pick(EYES),
      main: cloth.main,
      trim: cloth.trim,
    },
  };
}
