/**
 * Zod schemas for every game rule list (GDD 11.1, project principle:
 * rule lists live in data, never hard-coded). One file per area.
 *
 * Schemas check the SHAPE of each data file. Cross-references between
 * files (a skill's job exists, the job tree has no loops...) are checked in
 * `../validate/`.
 *
 * Objects are strict: an unknown key (usually a typo) is an error.
 */
import { BodyBaseSchema } from "./bodies.ts";
import { z } from "zod";
import { RaritySchema, SlotSchema, StatSchema } from "./basics.ts";
import { CharacterBuildSchema, PartySchema } from "./builds.ts";
import { CombatSchema, WeaponTypeSchema } from "./combat.ts";
import { CompanionSchema } from "./companions.ts";
import { AffixSchema, ItemSchema } from "./gear.ts";
import { JobSchema } from "./jobs.ts";
import { LookSchema } from "./moves.ts";
import { MeetingSchema } from "./meetings.ts";
import {
  ArenaSchema,
  EliteKindSchema,
  EncounterSchema,
  FamilySchema,
  MonsterSchema,
} from "./monsters.ts";
import { QuestsSchema } from "./quests.ts";
import { ReceptionistSchema, RegistrationSchema } from "./registration.ts";
import { RulesSchema } from "./rules.ts";
import {
  BiomeSchema,
  DifficultySchema,
  FindSchema,
  IdleSchema,
  InterestSchema,
  LootTableSchema,
  PropSchema,
  MaterialSchema,
  RoomTemplateSchema,
  SceneSchema,
  ShapeSchema,
  SupplySchema,
  TerritorySchema,
} from "./runs.ts";
import { CraftSchema, GuildSchema, RecipeSchema } from "./trade.ts";
import { EventSchema, HidingSchema, PuzzleSchema, TrapSchema } from "./secrets.ts";
import { SoundsSchema } from "./sounds.ts";
import { SkillSchema, StatusSchema, TerrainSchema } from "./skills.ts";

export * from "./bodies.ts";
export * from "./common.ts";
export * from "./basics.ts";
export * from "./jobs.ts";
export * from "./moves.ts";
export * from "./skills.ts";
export * from "./gear.ts";
export * from "./builds.ts";
export * from "./monsters.ts";
export * from "./rules.ts";
export * from "./secrets.ts";
export * from "./runs.ts";
export * from "./trade.ts";
export * from "./combat.ts";
export * from "./companions.ts";
export * from "./sounds.ts";
export * from "./registration.ts";
export * from "./meetings.ts";
export * from "./quests.ts";

/** One key per file in `data/`. */
export const ContentSchema = z.strictObject({
  stats: z.array(StatSchema).min(1),
  rarities: z.array(RaritySchema).min(1),
  slots: z.array(SlotSchema).min(1),
  jobs: z.array(JobSchema).min(1),
  skills: z.array(SkillSchema),
  statuses: z.array(StatusSchema),
  terrains: z.array(TerrainSchema),
  looks: z.array(LookSchema).min(1),
  bodies: z.array(BodyBaseSchema).min(1),
  affixes: z.array(AffixSchema),
  items: z.array(ItemSchema),
  weapons: z.array(WeaponTypeSchema).min(1),
  monsters: z.array(MonsterSchema),
  arenas: z.array(ArenaSchema),
  families: z.array(FamilySchema),
  elites: z.array(EliteKindSchema),
  encounters: z.array(EncounterSchema),
  presets: z.array(CharacterBuildSchema),
  companions: z.array(CompanionSchema),
  parties: z.array(PartySchema),
  crafts: z.array(CraftSchema).min(1),
  materials: z.array(MaterialSchema),
  supplies: z.array(SupplySchema),
  recipes: z.array(RecipeSchema),
  guilds: z.array(GuildSchema),
  loot: z.array(LootTableSchema),
  interests: z.array(InterestSchema),
  idles: z.array(IdleSchema),
  props: z.array(PropSchema),
  shapes: z.array(ShapeSchema),
  scenes: z.array(SceneSchema),
  biomes: z.array(BiomeSchema),
  rooms: z.array(RoomTemplateSchema),
  finds: z.array(FindSchema),
  hiding: z.array(HidingSchema),
  traps: z.array(TrapSchema),
  puzzles: z.array(PuzzleSchema),
  events: z.array(EventSchema),
  meetings: z.array(MeetingSchema),
  territories: z.array(TerritorySchema),
  difficulties: z.array(DifficultySchema).min(1),
  combat: CombatSchema,
  sounds: SoundsSchema,
  receptionists: z.array(ReceptionistSchema).min(1),
  registration: RegistrationSchema,
  quests: QuestsSchema,
  rules: RulesSchema,
});

export type Content = z.infer<typeof ContentSchema>;
