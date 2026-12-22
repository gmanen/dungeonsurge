import { z } from "zod";
import {
  AttackSchema,
  Color,
  FigureColorsSchema,
  HexSchema,
  Id,
  NonNegInt,
  PositiveInt,
  StatMap,
} from "./common.ts";

export const MonsterSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** Its 3D figure: the client's model for the body, and the gear models it carries. Looks only. */
  figure: z.strictObject({
    body: Id,
    scale: z.number().positive(),
    skin: Color,
    colors: FigureColorsSchema,
    gear: z.array(Id),
  }),
  level: PositiveInt,
  /** Must list every stat in stats.json. */
  stats: StatMap,
  armor: NonNegInt.optional(),
  attack: AttackSchema,
  /** Action points per turn (D29): fewer for vermin, more for chiefs. Default `rules.combat.actionPoints.perTurn`. */
  actionPoints: PositiveInt.optional(),
  /** Job-less skills this monster can use. */
  skills: z.array(Id),
  /** AI profile id. */
  ai: z.enum(["rusher", "kiter", "ambusher", "support"]),
  tags: z.array(Id),
});

/** One fight: an arena, where the party starts and which monsters stand where. */
export const EncounterSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  description: z.string().min(1),
  /** Party level this fight is tuned for. Encounters with the same value form a difficulty tier. */
  recommendedLevel: PositiveInt.optional(),
  /** The arena is a hexagon of this radius around (0, 0). */
  arenaRadius: PositiveInt,
  /** Impassable hexes (walls, pillars). They also block line of sight. */
  blocked: z.array(HexSchema),
  /** Start hexes for the party, in party order. */
  playerStarts: z.array(HexSchema).min(1),
  monsters: z
    .array(
      z.strictObject({
        monster: Id,
        position: HexSchema,
        /** Makes this monster an elite (D14): its own name, extra skills and the bonuses in `rules.elite`. */
        elite: z.strictObject({ name: z.string().min(1), extraSkills: z.array(Id) }).optional(),
      }),
    )
    .min(1),
});

export type Monster = z.infer<typeof MonsterSchema>;
export type Encounter = z.infer<typeof EncounterSchema>;
export type EliteSpec = NonNullable<Encounter["monsters"][number]["elite"]>;
