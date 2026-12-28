/** How the people of the game data look, for the editor's picture of them, and what its settings change. Pure: no page here. */
import {
  companionBuild,
  type Body,
  type BodyBase,
  type CharacterBuild,
  type Companion,
  type Content,
  type RawContent,
  type Receptionist,
} from "@dungeonsurge/content";
import { characterFigure, type FigureSpec } from "../scene/appearance.ts";
import { setAt } from "./data.ts";

export type Appearance = NonNullable<CharacterBuild["appearance"]>;
export type Value = Record<string, unknown>;
/** Which end of its limits a base is shown at. */
export type End = "min" | "usual" | "max";

const bare = (name: string, appearance: Appearance): CharacterBuild => ({
  id: "shown",
  name,
  appearance,
  level: 1,
  jobs: [],
  skills: {},
  loadout: [],
  equipment: [],
});

/** Parts and colours of somebody new, with the first of each choice a player has. */
function plain(content: Content, sex: string): Appearance {
  const { sexes } = content.registration;
  const of = sexes.find((s) => s.id === sex) ?? sexes[0]!;
  const face = of.faces[0]!;
  return {
    hair: "short",
    hairColor: "#5f4030",
    skin: "#e8bb96",
    eyes: "#3f86d8",
    parts: {
      hair: of.hair[0]!.part,
      face: face.part,
      ears: "round",
      eyes: (of.gazes.find((g) => g.id === face.gaze) ?? of.gazes[0]!).part,
    },
  };
}

/** The figure of an entry, or null for one that is nobody. The data may be half written: then this may throw. */
export function figureOf(
  raw: RawContent,
  collection: string,
  value: Value,
  end: End = "usual",
): FigureSpec | null {
  const content = raw as unknown as Content;
  if (collection === "bodies") {
    const { id, height, limits } = value as unknown as BodyBase;
    const look = plain(content, id);
    const ends =
      end === "usual"
        ? {}
        : {
            height: height[end],
            ...Object.fromEntries(Object.entries(limits).map(([key, range]) => [key, range[end]])),
          };
    look.parts!.body = { base: id, ...ends };
    return characterFigure(content, bare("", look));
  }
  if (!("appearance" in value) || !value.appearance) return null;
  if (collection === "companions") return characterFigure(content, companionBuild(value as unknown as Companion)); // prettier-ignore
  if ("wears" in value) {
    const { name, appearance, colors, wears } = value as unknown as Receptionist;
    const spec = characterFigure(content, bare(name, appearance));
    if (!spec.parts) return spec;
    const { main, trim } = colors;
    return {
      ...spec,
      colors,
      parts: {
        ...spec.parts,
        armor: wears,
        fine: true,
        colors: { ...spec.parts.colors, main, trim },
      },
    };
  }
  return characterFigure(content, value as unknown as CharacterBuild);
}

/** The body of somebody, where they have one of their own. */
export const bodyIn = (value: Value): Body | undefined =>
  (value.appearance as Appearance | undefined)?.parts?.body;

/** One setting of a body changed. What is as usual isn't written down. */
export function withSetting(value: Value, key: string, to: number, usual: number): Value {
  return setAt(value, ["appearance", "parts", "body", key], to === usual ? undefined : to) as Value;
}

/** Somebody with a body of their own, of this base. A head made of the player's choices goes to one of that sex. */
export function withBody(raw: RawContent, value: Value, base: string): Value {
  const look = value.appearance as Appearance;
  const made = plain(raw as unknown as Content, base);
  const { parts } = look;
  const kept = parts && (parts.who !== undefined || parts.body?.base === base);
  return {
    ...value,
    appearance: {
      ...look,
      parts: { ...(kept ? parts : { ...parts, ...made.parts }), body: { base } },
    },
  };
}
