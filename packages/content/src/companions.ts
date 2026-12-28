import type { CharacterBuild, Companion, Content, Meeting } from "./schemas/index.ts";

/** A companion as a character build: what the rules core and the setup screen work with. */
export function companionBuild(c: Companion): CharacterBuild {
  return {
    id: c.id,
    name: c.name,
    appearance: c.appearance,
    level: c.level,
    jobs: [c.job],
    skills: c.skills,
    loadout: c.loadout,
    equipment: c.equipment,
    personality: c.personality,
    craft: c.craft,
    ...(c.special?.skill !== undefined && { special: c.special.skill }),
  };
}

/** The people of a meeting (meetings.json) as they are when they are found. */
export const meetingBuilds = (
  content: Pick<Content, "companions">,
  meeting: Meeting,
): CharacterBuild[] =>
  meeting.members.flatMap(({ companion, level, skills, loadout, equipment }) => {
    const known = content.companions.find((c) => c.id === companion);
    return known ? [{ ...companionBuild(known), level, skills, loadout, equipment }] : [];
  });

/** Every ready-made build: the presets of the player's character, then the companions. */
export const readyBuilds = (
  content: Pick<Content, "presets" | "companions">,
): readonly CharacterBuild[] => [...content.presets, ...content.companions.map(companionBuild)];

/**
 * The companion of the data a build is, or takes after: one built by hand is
 * like the first companion of its job.
 */
export const companionLike = (
  content: Pick<Content, "companions">,
  id: string,
  jobs: readonly string[],
): Companion | undefined =>
  content.companions.find((c) => c.id === id) ??
  content.companions.find((c) => jobs.includes(c.job));
