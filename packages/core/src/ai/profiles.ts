/**
 * AI profiles: how a kind of unit weighs its options. The planner in
 * `plan.ts` is the same for everyone; a profile only changes the weights.
 *
 * Monsters name their profile in `monsters.json` (`ai`). Characters have no
 * profile: autoplay gives them one from what their build can do.
 *
 * Values are in hit points: "caution 0.5" means one point of damage the unit
 * expects to take where it stands weighs as much as half a point it deals.
 */
import type { Content, Monster } from "@dungeonsurge/content";
import type { Unit } from "../combat/types.ts";
import { isHelpful, loadoutShapes, type SkillShape } from "./skills.ts";

export interface Profile {
  readonly id: string;
  /** Weight of hurting and hindering enemies. */
  readonly aggression: number;
  /** Weight of healing and buffing allies. */
  readonly helpfulness: number;
  /** Extra value of a target per share of HP it has lost: 0.5 = a nearly dead target is worth 50% more. */
  readonly focus: number;
  /** Extra value of striking from behind (half of it from a rear flank). */
  readonly rear: number;
  /** Extra value of a target that stands next to one of this unit's allies. */
  readonly flanked: number;
  /** Extra value of a target with none of its friends within two hexes. */
  readonly isolated: number;
  /** Weight of the damage enemies could deal to it next turn where it ends its move. */
  readonly caution: number;
  /** Cost of ending a move next to an enemy, per enemy. */
  readonly avoidMelee: number;
  /** Value of each hex between it and the nearest enemy, up to its own reach. */
  readonly spacing: number;
  /** Pull towards a hex it can fight from, per hex still to walk. */
  readonly approach: number;
  /** Hexes from a fighting position it is happy to stay at: null = as far as it can step back in from. */
  readonly standOff: number | null;
  /** Cost of standing as close to the enemy as its front line does, per hex. 0 = does not hide behind allies. */
  readonly staysBehind: number;
  /** Rounds it waits for a target to come to it before it gives up and advances. 0 = never waits. */
  readonly patience: number;
  /**
   * Cost per hex of running further ahead of its fellow front-liners than
   * `vanguard` hexes while closing in. 0 = does not wait for anyone.
   */
  readonly cohesion: number;
  readonly vanguard: number;
  /**
   * Round from which it heals and buffs less and less, to stop for good a few
   * rounds later: a fight that nobody is winning must not be mended for ever.
   */
  readonly tiresAfter: number;
}

const base: Omit<Profile, "id"> = {
  aggression: 1,
  helpfulness: 1,
  focus: 0.3,
  rear: 0,
  flanked: 0,
  isolated: 0,
  caution: 0,
  avoidMelee: 0,
  spacing: 0,
  approach: 10,
  standOff: 0,
  staysBehind: 0,
  patience: 0,
  cohesion: 0,
  vanguard: 1,
  // Mending stops for good by round 26 (`TIRE_ROUNDS`): a party that only
  // holds out is beaten well before the simulator gives up on the fight.
  tiresAfter: 18,
};

/** Monsters tire first, so a party that holds out long enough gets its chance. */
const monster: Omit<Profile, "id"> = { ...base, tiresAfter: 16 };

/** One entry per AI profile a monster can name. */
export const MONSTER_PROFILES: Readonly<Record<Monster["ai"], Profile>> = {
  /** Closes in and hits. */
  rusher: { ...monster, id: "rusher" },
  /** Fights at the edge of its reach and steps away from anything that gets close. */
  kiter: {
    ...monster,
    id: "kiter",
    caution: 0.3,
    avoidMelee: 8,
    spacing: 1.5,
    standOff: null,
  },
  /** Waits for a target to come close or wander off alone, then strikes the weak from behind. */
  ambusher: {
    ...monster,
    id: "ambusher",
    focus: 1,
    rear: 0.5,
    flanked: 0.3,
    isolated: 0.5,
    patience: 3,
  },
  /** Keeps its front line between itself and the enemy and looks after its allies first. */
  support: {
    ...monster,
    id: "support",
    helpfulness: 2,
    aggression: 0.8,
    caution: 0.3,
    avoidMelee: 4,
    approach: 4,
    staysBehind: 60,
  },
};

/** Profiles autoplay gives to characters. */
export const AUTOPLAY_PROFILES = {
  /** Melee builds: go in together, use everything, take a flank when it is free. */
  fighter: { ...base, id: "fighter", rear: 0.15, cohesion: 15 },
  /** Bows and battle magic: stay at range. */
  skirmisher: {
    ...base,
    id: "skirmisher",
    caution: 0.3,
    avoidMelee: 8,
    spacing: 1.5,
    standOff: null,
  },
  /** Builds made to help: heal and buff first, fight when nobody needs anything. */
  healer: {
    ...base,
    id: "healer",
    helpfulness: 2,
    caution: 0.2,
    avoidMelee: 1,
    approach: 6,
    staysBehind: 25,
  },
} as const satisfies Record<string, Profile>;

/** Pull of a companion towards a hex it can get at its leader's enemy from, per hex still to walk. */
const COMPANION_APPROACH = 1;

/**
 * A profile as a companion plays it (`companion.ts`). It keeps what makes
 * the build careful or bold. Where it goes is its leader's business: it
 * waits for nobody, does not leave its place to come at an enemy from
 * behind, and is only drawn a little towards the leader's enemy, within the
 * distance it keeps to its leader.
 */
export const asCompanion = (profile: Profile): Profile => ({
  ...profile,
  approach: COMPANION_APPROACH,
  standOff: 0,
  patience: 0,
  cohesion: 0,
  rear: 0,
});

/** A reach of at least this many hexes makes a character fight from range. */
const RANGED_REACH = 3;

/**
 * How far this unit likes to fight from: its weapon, or a skill that hurts
 * and that it can use turn after turn (short cooldown, no job resource to
 * build up first, a mana cost its pool can pay). A caster that has run dry
 * keeps its distance and waits for mana rather than walking into melee.
 */
export function preferredReach(unit: Unit, skills: readonly SkillShape[]): number {
  let reach = unit.attack.range;
  for (const s of skills) {
    if (!s.hurtsFreely || s.targeting.target === "self") continue;
    if (s.cooldown > 1 || s.mana > unit.maxMana) continue;
    reach = Math.max(reach, s.targeting.range);
  }
  return reach;
}

/** The profile a unit plays with. `skills` is its loadout as read by `loadoutShapes` or `readLoadout`. */
export function profileOf(
  content: Content,
  unit: Unit,
  skills: readonly SkillShape[] = loadoutShapes(content, unit),
): Profile {
  if (unit.ai !== undefined) {
    return (MONSTER_PROFILES as Record<string, Profile>)[unit.ai] ?? MONSTER_PROFILES.rusher;
  }
  const helpful = skills.filter((s) => isHelpful(s) && s.targeting.target === "ally").length;
  if (skills.length > 0 && helpful * 2 > skills.length) return AUTOPLAY_PROFILES.healer;
  if (preferredReach(unit, skills) >= RANGED_REACH) return AUTOPLAY_PROFILES.skirmisher;
  return AUTOPLAY_PROFILES.fighter;
}

/** Until this round units play their profile in full... */
const CALM_ROUNDS = 6;
/** ...then, over this many rounds, they stop caring for their own safety. */
const FADE_ROUNDS = 6;
/** Rounds a tiring unit (`tiresAfter`) takes to stop helping altogether. */
const TIRE_ROUNDS = 8;

const share = (value: number): number => Math.max(0, Math.min(1, value));

/**
 * The profile as played in a given round. The longer a fight drags on, the
 * less a unit keeps its distance, hides or runs: by round 12 everybody stands
 * and fights, so a fight ends in blows and never in an endless chase. Later
 * still, units that tire stop healing, so it does not end in endless mending
 * either.
 */
export function atRound(profile: Profile, round: number): Profile {
  const nerve = share(1 - (round - CALM_ROUNDS) / FADE_ROUNDS);
  const zeal = share(1 - (round - profile.tiresAfter) / TIRE_ROUNDS);
  if (nerve >= 1 && zeal >= 1) return profile;
  return {
    ...profile,
    helpfulness: profile.helpfulness * zeal,
    caution: profile.caution * nerve,
    avoidMelee: profile.avoidMelee * nerve,
    spacing: profile.spacing * nerve,
    staysBehind: profile.staysBehind * nerve,
    standOff: nerve > 0 ? profile.standOff : 0,
  };
}

/** True for profiles that walk up to the enemy: they neither hide, keep their distance nor wait. */
export const isFrontLiner = (profile: Profile): boolean =>
  profile.staysBehind <= 0 && profile.standOff === 0 && profile.patience <= 0;

/**
 * The profile to fall back on when there is no front line left to hide
 * behind: shoot from range if it can, otherwise go in.
 */
export function withoutFrontLine(profile: Profile, reach: number): Profile {
  if (profile.staysBehind <= 0) return profile;
  const fallback = reach >= 2 ? MONSTER_PROFILES.kiter : MONSTER_PROFILES.rusher;
  return {
    ...fallback,
    id: profile.id,
    helpfulness: profile.helpfulness,
    tiresAfter: profile.tiresAfter,
  };
}
