import { z } from "zod";
import {
  Color,
  FigureColorsSchema,
  HexSchema,
  Id,
  NonNegInt,
  PositiveInt,
  StatMap,
  FloorSchema,
} from "./common.ts";

const Model = z.string().regex(/^[a-z-]+:[a-z-]+$/);

const lookShape = {
  scale: z.number().positive(),
  skin: Color,
  colors: FigureColorsSchema,
  gear: z.array(Id),
};

/**
 * The one a dungeon leads up to: before the fight it is seen drawing back for this one of its
 * skills, with its name, and its health stands across the top of the screen. Looks only.
 */
const BossSchema = z.strictObject({ entrance: Id });

export const MonsterSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** Its 3D figure: the client's model for the body, and the gear models it carries. Looks only. */
  figure: z.strictObject({
    body: Id,
    ...lookShape,
    /** A file of models and which of them it is, "goblins:scout": shown in place of the body built from the rest. */
    model: Model.optional(),
    /** Others of its kind, so that a pack is no row of twins: the rules are the same for all. */
    variants: z.array(z.strictObject({ ...lookShape, model: Model })).optional(),
  }),
  level: PositiveInt,
  /** Must list every stat in stats.json. */
  stats: StatMap,
  armor: NonNegInt.optional(),
  attack: z.strictObject({
    /** How it strikes: an entry of `moves` in combat.json. */
    move: Id,
    damage: PositiveInt,
    /** Stat that scales this attack. */
    stat: Id,
  }),
  /** Hexes a second. */
  speed: z.number().positive(),
  /** Seconds between two attacks. */
  every: z.number().positive(),
  /** How far from its target it likes to stand. */
  distance: z.number().nonnegative(),
  /** Its health, times what its stats and level give. */
  toughness: z.number().positive(),
  /** Only heavy blows throw it off. */
  steady: z.boolean().optional(),
  boss: BossSchema.optional(),
  /** Job-less skills this monster uses, as their `use` says. */
  skills: z.array(Id),
  tags: z.array(Id),
});

/**
 * What makes a monster an elite (D14): its own name, skills its kind does not have, and the bonuses in `rules.elite`.
 * It is drawn in the colour of its first extra skill's `look`.
 */
const EliteSpecSchema = z.strictObject({
  name: z.string().min(1),
  extraSkills: z.array(Id),
  boss: BossSchema.optional(),
  /** Its health, times what it would be. */
  toughness: z.number().positive().optional(),
});

/** A way for an ordinary monster to be an elite, met on the harder runs (`elites` in difficulties.json). */
export const EliteKindSchema = z.strictObject({
  id: Id,
  /** What the fight against it is about, for whoever edits it. */
  about: z.string().min(1),
  /** Ids in monsters.json: whom it can happen to. */
  monsters: z.array(Id).min(1),
  /** Each is used once in a run. */
  names: z.array(z.string().min(1)).min(1),
  extraSkills: z.array(Id).min(1),
  toughness: z.number().positive(),
});

const EncounterMonsterSchema = z.strictObject({
  monster: Id,
  position: HexSchema,
  /** Makes this monster an elite. */
  elite: EliteSpecSchema.optional(),
});

/** What the place of a single fight is made of. Each piece is a prop. */
export const ArenaSchema = z.strictObject({
  id: Id,
  /** Whose stone and light it has. */
  biome: Id,
  floor: FloorSchema,
  /** Higher walls. */
  tall: z.boolean().optional(),
  /** In the back wall on the left, and in the one on the right. */
  arches: z.strictObject({ left: Id, right: Id }),
  /** What burns on the blocked hex nearest to the middle. */
  fire: Id,
  /** What stands on the other blocked hexes, in turn. */
  blocks: z.array(Id).min(1),
  /** In the corners. The party starts at the left, and the camera looks from the front. */
  corners: z.strictObject({
    right: Id,
    frontRight: Id,
    front: Id,
    left: Id,
    backLeft: Id,
    back: Id,
  }),
});

/** One fight: an arena, where the party starts and which monsters stand where. */
export const EncounterSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /**
   * Its monsters in a sentence, as they are met: "a lone rat" ("Spotted by a lone rat!"), "the Weaver", "Hask".
   * After that "a" becomes "the". One of something, as the game says "is beaten" of it.
   */
  who: z
    .string()
    .regex(
      /^(?:(?:an?|the) \S|[A-Z])/,
      'starts with "a", "an" or "the", or is somebody\'s own name',
    ),
  description: z.string().min(1),
  /** Party level this fight is tuned for. Encounters with the same value form a difficulty tier. */
  recommendedLevel: PositiveInt.optional(),
  /** What its place looks like when it is fought on its own (arenas.json). */
  arena: Id,
  /** The arena is a hexagon of this radius around (0, 0). */
  arenaRadius: PositiveInt,
  /** Impassable hexes (walls, pillars). They also block line of sight. */
  blocked: z.array(HexSchema),
  /** Start hexes for the party, in party order. */
  playerStarts: z.array(HexSchema).min(1),
  monsters: z.array(EncounterMonsterSchema).min(1),
  /**
   * More monsters, one wave after the other: each comes once at most `standing` of those before
   * are left, or once the fight's first monster is down to this share of its health (`hurt`).
   */
  waves: z
    .array(
      z.union([
        z.strictObject({ standing: NonNegInt, monsters: z.array(EncounterMonsterSchema).min(1) }),
        z.strictObject({
          hurt: z.number().positive().max(1),
          monsters: z.array(EncounterMonsterSchema).min(1),
        }),
      ]),
    )
    .min(1)
    .optional(),
});

export type Monster = z.infer<typeof MonsterSchema>;
export type Boss = z.infer<typeof BossSchema>;
export type Arena = z.infer<typeof ArenaSchema>;
export type Encounter = z.infer<typeof EncounterSchema>;
export type EncounterMonster = Encounter["monsters"][number];
export type EliteSpec = z.infer<typeof EliteSpecSchema>;
export type EliteKind = z.infer<typeof EliteKindSchema>;
