/** What monsters can do in a dungeon of some level: new tricks come in as the player gets on. */
import type { Family, Manner, Monster } from "./schemas/index.ts";

/** Without a `level`: all it will ever have. */
export const skillsOf = (monster: Monster, level = Infinity): string[] => [
  ...monster.skills,
  ...(monster.later ?? []).flatMap((step) => (step.level <= level ? step.skills : [])),
];

/** A family's way of fighting in a dungeon of this level, without what only comes later. */
export function mannerAt({ manner }: Family, level = Infinity): Manner {
  const { avenges, rises, ...always } = manner;
  const now = (x: { from?: number | undefined } | undefined): boolean => (x?.from ?? 1) <= level;
  const { blow, ...rest } = rises ?? {};
  return {
    ...always,
    ...(avenges && now(avenges) && { avenges }),
    ...(rises && { rises: { ...(rest as typeof rises), ...(blow && now(blow) && { blow }) } }),
  };
}
