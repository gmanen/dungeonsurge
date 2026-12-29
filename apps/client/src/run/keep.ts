/**
 * "Keep this party" at the end of a run (M2): the members' builds as the run
 * left them (gear changed from the pack, the levels gained), saved in the
 * build library as the player's own builds, and the setup slots that hold
 * them. The new job points are spent in the build editor. Pure but for the
 * library it saves into.
 */
import { indexContent, type CharacterBuild, type Content } from "@dungeonsurge/content";
import { withHabits, type RunState, type RunSummary } from "@dungeonsurge/core";
import { freshBuildId, type BuildLibrary } from "../setup/library.ts";
import { EMPTY, type SlotChoice } from "../setup/model.ts";

/** The builds to keep, in party order: each member's build at the level the summary says, with what is left over for the next. */
export function keptBuilds(state: RunState, summary: RunSummary): CharacterBuild[] {
  return state.party.map((member, i) => ({
    ...(i === 0 ? withHabits(member.build, state.habits) : member.build),
    level: summary.party[i]?.level ?? member.build.level,
    xp: summary.party[i]?.towardsNext.xp ?? member.build.xp ?? 0,
  }));
}

/**
 * Saves the kept builds into the library and returns the setup slots for
 * them: the leader first, then the companions, the rest empty. A build that
 * is already the player's own keeps its id (it is updated); one made from a
 * preset gets a new id, so the preset stays as it is.
 */
export function keepParty(
  content: Content,
  library: BuildLibrary,
  state: RunState,
  summary: RunSummary,
): SlotChoice[] {
  const presets = indexContent(content).builds;
  const slots: SlotChoice[] = keptBuilds(state, summary).map((build) => {
    const own = !presets.has(build.id) && library.get(build.id) !== undefined;
    const kept = own ? build : { ...build, id: freshBuildId(content, library) };
    library.save(kept);
    return { kind: "custom", build: kept };
  });
  return Array.from({ length: content.rules.party.size }, (_, i) => slots[i] ?? EMPTY);
}
