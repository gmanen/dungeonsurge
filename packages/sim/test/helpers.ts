/** Shared by the tests of `pnpm sim`: the real data, and a real pairing to print. */
import { buildHolder, loadContent, type Content } from "@dungeonsurge/content";
import { simulateMatchup, type MatchupSummary, type UnitSummary } from "@dungeonsurge/core";

export const content: Content = loadContent();
export const encounterIds = content.encounters.map((e) => e.id);
export const partyIds = content.parties.map((p) => p.id);

/** Preset ids by who holds the build: the player's own characters, and the companions. */
export const presetIds = (holder: "player" | "companion", c: Content = content): string[] =>
  c.presets.filter((b) => buildHolder(c, b) === holder).map((b) => b.id);

/** A copy of the game data with a change applied. */
export function contentWith(change: (c: Content) => void): Content {
  const c = JSON.parse(JSON.stringify(content)) as Content;
  change(c);
  return c;
}

/** The first encounter played once by the first party: real numbers, quickly. */
export const sample: MatchupSummary = simulateMatchup(content, {
  encounter: encounterIds[0]!,
  party: partyIds[0]!,
  seeds: 1,
});

type Changes = Partial<Omit<MatchupSummary, "leader" | "companions">> & {
  leader?: Partial<NonNullable<MatchupSummary["leader"]>> | null;
  companions?: Partial<MatchupSummary["companions"]>;
};

/**
 * The sample with some of its numbers replaced. What the report prints
 * depends on the summary alone, so a test can state the numbers it is about.
 */
export function summaryWith(changes: Changes): MatchupSummary {
  const { leader, companions, ...rest } = changes;
  return {
    ...sample,
    ...rest,
    leader: leader === null ? null : { ...sample.leader!, ...leader },
    companions: { ...sample.companions, ...companions },
  };
}

/** A unit of the sample (its first one) with some of its numbers replaced. */
export const unitWith = (changes: Partial<UnitSummary>): UnitSummary => ({
  ...sample.units[0]!,
  ...changes,
});
