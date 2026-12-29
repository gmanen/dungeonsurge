import { z } from "zod";
import { FigureColorsSchema, Id, NonNegInt, PositiveInt, StatMap } from "./common.ts";

export const JobSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** What its holders wear; the job taken last counts. Absent: the parent's. */
  colors: FigureColorsSchema.optional(),
  /** 0 = Adventurer, 1 = first jobs, 2 = second jobs... */
  tier: NonNegInt,
  /** Parent job ids. Empty only for the root job. More than one = hybrid job (open question). */
  parents: z.array(Id),
  /** Character level needed to take the job, and its job change quest (not checked in the M1 sandbox). */
  requirements: z.strictObject({
    level: PositiveInt,
    quest: Id.optional(),
  }),
  /** Cap on job points spendable in this job (D8, to confirm). */
  maxPoints: PositiveInt.optional(),
  /**
   * The types of weapon (weapons.json) this job allows its holder, on top of
   * those of the other jobs held: somebody who takes a job loses none.
   */
  weapons: z.array(Id),
  /** One-line description of the job's signature mechanic (GDD 6.8). */
  signature: z.string().min(1),
  /**
   * Per-job stat pattern (Q14 option): the entry with `points: n` is gained
   * when the nth point is spent in this job. Pattern repeats after the last entry.
   */
  statBonuses: z.array(z.strictObject({ points: PositiveInt, stats: StatMap })),
  /**
   * Who holds the job: the player's own character (the default) or a
   * companion (D22). Companion jobs form no tree: a companion holds exactly one.
   */
  holder: z.enum(["player", "companion"]).optional(),
  /** Companion jobs: the player job this one is the companion version of (D22). */
  versionOf: Id.optional(),
  /** Companion jobs: the part it plays in a party, in a few words ("Melee protector"). */
  role: z.string().min(1).optional(),
  /** Secret jobs (later): hidden from the tree until unlocked. */
  hidden: z.boolean().optional(),
  unlock: z.string().min(1).optional(),
});

export type Job = z.infer<typeof JobSchema>;
