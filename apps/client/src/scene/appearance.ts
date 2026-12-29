/**
 * What somebody looks like, from the data: a monster's `figure`; a
 * character's face, its last job's colours and the models of the gear it
 * wears. Pure: no three.js, no names of jobs, items or monsters.
 */
import {
  indexContent,
  type Body,
  type CharacterBuild,
  type Content,
  type EliteSpec,
  type FigureColors,
  type Look,
} from "@dungeonsurge/content";
import { bodyOf, headOf } from "./models/bodies.ts";
import type { CreatureLook, KitArmor, KitLook } from "./models/kit.ts";

export interface FigureSpec {
  /** Which body is built: "human", or the data's (`monsters[].figure.body`). */
  body: string;
  scale: number;
  skin: string;
  colors: FigureColors;
  /** Model names of what it wears and holds. */
  gear: readonly string[];
  /** Characters only. */
  face?: { hair: string; hairColor: string; eyes: string };
  /** A model file of its own (`public/characters`), clothes and all. */
  model?: string;
  /** Put together from the parts all swappable characters share. */
  parts?: KitLook | CreatureLook;
}

/** Somebody of the party: never a creature. */
export interface PersonSpec extends FigureSpec {
  parts?: KitLook;
}

/** Which of the kit's outfits a worn model shows. None of these worn: plain clothes. */
const KIT_ARMOR: Readonly<Record<string, KitArmor>> = {
  robe: "cloth",
  vestments: "cloth",
  leather: "leather",
  "light-leather": "leather",
  chain: "plate",
  plate: "plate",
};

const PLAIN: FigureColors = { main: "#6f7f5c", trim: "#c9b27a" };

/** Faces for characters whose build names none: picked by their name, always the same. */
const HAIR_COLORS = ["#5c3a22", "#2c2a33", "#d8b45c", "#a8442c", "#8a8c94", "#3f6a8a", "#7a4a8c"];
const SKINS = ["#f4d2b8", "#e8b48c", "#c98e64", "#8c5a3c"];
const EYES = ["#3f78c8", "#3f7a4a", "#8a5a2a", "#8a4ac0", "#b04a3a"];
const STYLES = ["short", "swept", "spiky", "bob", "long", "ponytail", "bun"];

function hash(name: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return h >>> 7;
}

const pick = <T>(list: readonly T[], name: string, salt: number): T =>
  list[hash(name, salt) % list.length] as T;

/** Trousers and boots of characters whose build names none. */
const LEGS = ["#4b3a30", "#3f3d42", "#4f4e38", "#484d55"];
const BOOTS = ["#46332a", "#302824"];

/** The colours of the job taken last, or of the nearest job above it that has some. */
export function jobColors(content: Content, jobs: readonly string[]): FigureColors {
  const index = indexContent(content);
  for (const id of [...jobs].reverse()) {
    let job = index.jobs.get(id);
    for (let hops = 0; job && hops < content.jobs.length; hops++) {
      if (job.colors) return job.colors;
      const parent: string | undefined = job.parents[0];
      job = parent === undefined ? undefined : index.jobs.get(parent);
    }
  }
  return PLAIN;
}

/** Drawn anew since: a kept character or run may still name the model they had before. */
const REDRAWN = new Set([
  "brakk",
  "dorn",
  "finch",
  "odo",
  "isolde",
  "elin",
  "orwen",
  "pim",
  "wren",
  "ilse",
  "rurik",
  "tomas",
  "aldric",
  "ysolt",
  "veska",
  "anselma",
  "shade",
]);

/** What the body in somebody's appearance comes to, or null for the usual one. */
export function ownBody(
  { bodies }: Pick<Content, "bodies">,
  parts: { who?: string | undefined; body?: Body | undefined } | undefined,
): { scale: number; look: Pick<KitLook, "shape" | "head" | "shared"> } | null {
  const body = parts?.body ? bodyOf(bodies, parts.body) : null;
  if (!body) return null;
  const { shape, scale } = body;
  return { scale, look: { shape, head: headOf(shape, scale), shared: true } };
}

export function characterFigure(content: Content, build: CharacterBuild): PersonSpec {
  const { items, rarities } = indexContent(content);
  const look = build.appearance;
  const redrawn = look?.model !== undefined && !look.parts && REDRAWN.has(look.model);
  const parts = redrawn
    ? { who: look.model, hair: "spiky" as const, face: "calm" as const, ears: "round" as const }
    : look?.parts;
  /** Somebody the player made: they all stand alike. */
  const made = parts && "eyes" in parts && parts.eyes !== undefined;
  const cut = made
    ? content.registration.sexes.find((s) => s.gazes.some((g) => g.part === parts.eyes))?.build
    : undefined;
  const body = parts && "body" in parts ? ownBody(content, parts) : null;
  const colors = jobColors(content, build.jobs);
  const armor = build.equipment.find((worn) => KIT_ARMOR[items.get(worn.item)?.model ?? ""]);
  return {
    body: "human",
    scale: body?.scale ?? 1,
    skin: look?.skin ?? pick(SKINS, build.name, 1),
    colors,
    gear: build.equipment.flatMap((worn) => items.get(worn.item)?.model ?? []),
    face: {
      hair: look?.hair ?? pick(STYLES, build.name, 2),
      hairColor: look?.hairColor ?? pick(HAIR_COLORS, build.name, 3),
      eyes: look?.eyes ?? pick(EYES, build.name, 4),
    },
    ...(look?.model && !redrawn ? { model: look.model } : {}),
    ...(look && parts
      ? {
          parts: {
            who: parts.who,
            stance:
              ("stance" in parts ? parts.stance : undefined) ??
              (made || body ? "ready" : undefined),
            gait: "gait" in parts ? parts.gait : undefined,
            hair: parts.hair,
            face: parts.face,
            eyes: "eyes" in parts ? parts.eyes : undefined,
            ears: parts.ears,
            ...(body ? body.look : cut ? { build: cut } : {}),
            armor: KIT_ARMOR[items.get(armor?.item ?? "")?.model ?? ""] ?? "plain",
            fine: rarities.get(armor?.rarity ?? "")?.fine ?? false,
            colors: {
              skin: look.skin,
              hair: look.hairColor,
              eyes: look.eyes,
              main: colors.main,
              trim: colors.trim,
              legs: parts.legs ?? pick(LEGS, build.name, 5),
              boots: parts.boots ?? pick(BOOTS, build.name, 6),
            },
          },
        }
      : {}),
  };
}

/** An elite is the same monster, bigger, and coloured by what only it can do. */
const ELITE_SCALE = 1.25;
/** How far its clothes and its skin turn to that colour. */
const ELITE_TINT = { cloth: 0.6, skin: 0.35 };

/** The kind of magic or blow an elite is known by: that of the first skill it has and its kind has not. */
export function eliteLook(
  content: Content,
  monster: string,
  skills: readonly string[],
): Look | undefined {
  const index = indexContent(content);
  const usual = index.monsters.get(monster)?.skills ?? [];
  const look = skills
    .filter((id) => !usual.includes(id))
    .flatMap((id) => index.skills.get(id)?.move?.look ?? [])[0];
  return content.looks.find((l) => l.id === look);
}

/** The same for a monster who waits in a dungeon: false if it is no elite. */
export const eliteIn = (
  content: Content,
  { monster, elite }: { monster: string; elite?: EliteSpec },
): boolean | Look => !!elite && (eliteLook(content, monster, elite.extraSkills) ?? true);

/** `share` of the way from one colour ("#rrggbb") to another. */
const towards = (from: string, to: string, share: number): string =>
  "#" +
  [1, 3, 5]
    .map((at) => {
      const [a, b] = [from, to].map((c) => parseInt(c.slice(at, at + 2), 16)) as [number, number];
      return Math.round(a + (b - a) * share)
        .toString(16)
        .padStart(2, "0");
    })
    .join("");

/**
 * Which look of its kind each monster of a pack has: they take turns, so that
 * neighbours differ, and `pack` says who begins. Always the same for the same
 * pack, and nothing is drawn from the game's random numbers.
 */
export function packTurns(kinds: readonly string[], pack: string): number[] {
  const next = new Map<string, number>();
  return kinds.map((kind) => {
    const turn = next.get(kind) ?? hash(`${pack}:${kind}`, 7) % 60;
    next.set(kind, turn + 1);
    return turn;
  });
}

/** `elite`: that it is one, or better what it is known by. `turn`: which of its kind's looks it has, counted round. */
export function monsterFigure(
  content: Content,
  id: string,
  elite: boolean | Look,
  turn = 0,
): FigureSpec {
  const kind = indexContent(content).monsters.get(id)?.figure;
  if (!kind) return { body: "human", scale: 1, skin: "#c98e64", colors: PLAIN, gear: [] };
  const { variants = [], ...usual } = kind;
  const own = { ...usual, ...variants[(turn % (variants.length + 1)) - 1] };
  const figure =
    typeof elite === "object"
      ? {
          ...own,
          skin: towards(own.skin, elite.color, ELITE_TINT.skin),
          colors: { ...own.colors, main: towards(own.colors.main, elite.color, ELITE_TINT.cloth) },
        }
      : own;
  const { model, ...rest } = figure;
  const [file, wears] = model?.split(":") ?? [];
  return {
    ...rest,
    scale: figure.scale * (elite ? ELITE_SCALE : 1),
    ...(file && wears
      ? {
          parts: {
            file,
            wears,
            colors: { ...figure.colors, skin: figure.skin, hair: figure.skin, eyes: figure.skin },
          },
        }
      : {}),
  };
}
