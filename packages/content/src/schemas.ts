/**
 * Zod schemas for every game rule list (GDD 11.1, project principle:
 * rule lists live in data, never hard-coded).
 *
 * These schemas check the SHAPE of each file. Cross-references between
 * files (a skill's job exists, the job tree has no loops...) are checked in
 * validate.ts.
 *
 * Objects are strict: an unknown key (usually a typo) is an error.
 */
import { z } from "zod";

/** kebab-case identifiers, used to reference entries across files. */
export const Id = z.string().regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, "ids are kebab-case");

const PositiveInt = z.number().int().positive();
const NonNegInt = z.number().int().nonnegative();

/** Partial map of stat id -> amount. Keys are checked against stats.json in validate.ts. */
const StatMap = z.record(z.string(), z.number());

export const StatSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  description: z.string().min(1),
});

export const RaritySchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  /** D12, D19: rarity sets the number of affixes. */
  affixCount: NonNegInt,
});

export const SlotSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** How many of this slot a character has (2 for rings, D11). */
  count: PositiveInt,
});

export const JobSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** 0 = Adventurer, 1 = first jobs, 2 = second jobs... */
  tier: NonNegInt,
  /** Parent job ids. Empty only for the root job. More than one = hybrid job (open question). */
  parents: z.array(Id),
  requirements: z.strictObject({
    level: PositiveInt,
    quest: Id.optional(),
  }),
  /** Cap on job points spendable in this job (D8, to confirm). */
  maxPoints: PositiveInt.optional(),
  /** One-line description of the job's signature mechanic (GDD 6.8). */
  signature: z.string().min(1),
  /**
   * Per-job stat pattern (Q14 option): the entry with `points: n` is gained
   * when the nth point is spent in this job. Pattern repeats after the last entry.
   */
  statBonuses: z.array(z.strictObject({ points: PositiveInt, stats: StatMap })),
  /** Secret jobs (later): hidden from the tree until unlocked. */
  hidden: z.boolean().optional(),
  unlock: z.string().min(1).optional(),
});

/** A value that scales with skill level: value = base + perLevel * (level - 1). */
export const ScalingSchema = z.strictObject({ base: z.number(), perLevel: z.number() });

/**
 * Targeting is described in terms both turn-based hex and an action-combat
 * client could read (D17): who, how far, what area.
 */
export const TargetingSchema = z.strictObject({
  target: z.enum(["enemy", "ally", "self", "ground"]),
  /** In hexes. 0 = self. */
  range: NonNegInt,
  area: z.strictObject({
    shape: z.enum(["single", "adjacent", "radius", "line", "cone"]),
    size: NonNegInt,
  }),
});

export const SkillSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** Owning job. Omitted for skills granted by gear or used by monsters. */
  job: Id.optional(),
  kind: z.enum(["active", "passive", "reaction"]),
  /** D10: typically 1 or about 5. */
  maxLevel: PositiveInt,
  /** D10: prerequisites inside the same job tree. */
  prerequisites: z.array(z.strictObject({ skill: Id, level: PositiveInt })),
  /** D7, D10: the skill this one evolves (replaces) from an earlier job. */
  evolves: Id.optional(),
  description: z.string().min(1),
  targeting: TargetingSchema.optional(),
  /** In turns. */
  cooldown: NonNegInt.optional(),
  cost: z.strictObject({ mana: PositiveInt }).optional(),
  /** Named, level-scaled numbers the combat rules read. */
  attributes: z.record(z.string(), ScalingSchema),
});

export const AffixEffectSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("stat"), stat: Id, value: z.number() }),
  z.strictObject({
    kind: z.literal("on-hit"),
    status: Id,
    chance: z.number().min(0).max(1),
    potency: z.number(),
  }),
  z.strictObject({ kind: z.literal("reach"), value: z.number().int() }),
]);

export const AffixSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** Slot ids an item must occupy (at least one of) to roll this affix. */
  slots: z.array(Id).min(1),
  effects: z.array(AffixEffectSchema).min(1),
});

export const AttackSchema = z.strictObject({
  range: PositiveInt,
  damage: PositiveInt,
  /** Stat that scales this attack. */
  stat: Id,
});

export const ItemSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  kind: z.enum(["weapon", "armor", "accessory"]),
  /** Slots taken when equipped; several = multi-slot item (D11). */
  occupies: z.array(Id).min(1),
  /** Weapons set a character's basic attack (gear grants verbs, GDD 6.8). */
  attack: AttackSchema.optional(),
  armor: NonNegInt.optional(),
  stats: StatMap.optional(),
  grantsSkills: z.array(Id).optional(),
});

export const MonsterSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  level: PositiveInt,
  /** Must list every stat in stats.json. */
  stats: StatMap,
  attack: AttackSchema,
  skills: z.array(Id),
  ai: z.enum(["rusher", "kiter", "ambusher", "support"]),
  tags: z.array(Id),
});

export const RulesSchema = z.strictObject({
  /** D20: active skills a character can take into a run. */
  loadoutLimit: PositiveInt,
  party: z.strictObject({ size: PositiveInt }),
  /** D14 elite thresholds, in wins against players. */
  elite: z.strictObject({
    winsToElite: PositiveInt,
    winsForExtraSkill: PositiveInt,
    winsToBoss: PositiveInt,
  }),
});

export const ContentSchema = z.strictObject({
  stats: z.array(StatSchema).min(1),
  rarities: z.array(RaritySchema).min(1),
  slots: z.array(SlotSchema).min(1),
  jobs: z.array(JobSchema).min(1),
  skills: z.array(SkillSchema),
  affixes: z.array(AffixSchema),
  items: z.array(ItemSchema),
  monsters: z.array(MonsterSchema),
  rules: RulesSchema,
});

export type Stat = z.infer<typeof StatSchema>;
export type Rarity = z.infer<typeof RaritySchema>;
export type Slot = z.infer<typeof SlotSchema>;
export type Job = z.infer<typeof JobSchema>;
export type Skill = z.infer<typeof SkillSchema>;
export type Affix = z.infer<typeof AffixSchema>;
export type Item = z.infer<typeof ItemSchema>;
export type Monster = z.infer<typeof MonsterSchema>;
export type Rules = z.infer<typeof RulesSchema>;
export type Content = z.infer<typeof ContentSchema>;
