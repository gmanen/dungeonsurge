import { z } from "zod";
import { Id, PositiveInt } from "./common.ts";
import { ItemInstanceSchema } from "./gear.ts";

/**
 * Everything the player decides about one character before a fight:
 * jobs held, points spent on skills (D8, D9), the active loadout (D20) and gear (D11).
 * The rules core turns a build into a fight-ready unit.
 *
 * A companion's build has the same shape (D24, D27): it holds one companion
 * job, and the order of its loadout is the order its rules are tried in.
 */
export const CharacterBuildSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** Presets only: one line on how the build plays, for the setup screen. */
  description: z.string().min(1).optional(),
  /** One point to spend per level (D8). */
  level: PositiveInt,
  /** Jobs held, in the order they were taken. Starts with the root job; a companion holds only its companion job. */
  jobs: z.array(Id).min(1),
  /** Points spent per skill id (D9). A job's points are the sum over its skills. */
  skills: z.record(z.string(), PositiveInt),
  /** Active skills taken into the fight, at most `rules.loadoutLimit` (D20). */
  loadout: z.array(Id),
  /** Equipped items. Slots follow from each item's `occupies`. */
  equipment: z.array(ItemInstanceSchema),
});

/**
 * A named party of preset builds, for quick starts and simulations: the
 * player's own character and the companions the AI plays (D21).
 */
export const PartySchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** One line on the party's tactic, for the setup screen. */
  description: z.string().min(1).optional(),
  /** The player's own character: a preset build with player jobs. */
  leader: Id,
  /** The companions: preset builds that hold a companion job (D22). */
  companions: z.array(Id),
});

export type CharacterBuild = z.infer<typeof CharacterBuildSchema>;
export type Party = z.infer<typeof PartySchema>;
