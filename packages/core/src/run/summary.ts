/** What a run brings home. */
import type { Content } from "@dungeonsurge/content";
import { levelWith, xpToNext } from "./party.ts";
import { hiddenIn } from "./secrets.ts";
import { copyOf } from "./shared.ts";
import type { RunState, RunSummary } from "./types.ts";

/** All of the pack once extracted; only the XP once wiped (D2). Legs: the run's shape on the global map (D14). */
export function runSummary(content: Content, state: RunState): RunSummary {
  const banked = state.outcome === "extracted";
  const rooms = Object.values(state.map.rooms);
  return {
    outcome: state.outcome,
    complete: state.complete,
    minutes: state.minutes,
    items: banked ? copyOf(state.pack.items) : [],
    materials: banked ? { ...state.pack.materials } : {},
    surveys: banked ? state.pack.surveys : 0,
    party: state.party.map((member) => {
      const earned = (member.build.xp ?? 0) + member.xp;
      const { level, rest } = levelWith(content, member.build.level, earned);
      return {
        name: member.build.name,
        xp: member.xp,
        towardsNext: { xp: rest, of: xpToNext(content, level) },
        levelsGained: level - member.build.level,
        level,
        injuries: member.injuries.map((injury) => ({ ...injury })),
      };
    }),
    finds: copyOf(state.finds),
    secrets: {
      found: state.hidden - hiddenIn(content, state.map),
      of: state.hidden,
    },
    roomsVisited: rooms.filter((r) => r.visited).length,
    // What lies behind a shut way counts once somebody has been there: nobody has to know of it.
    roomsTotal: rooms.filter((r) => !r.behind || r.visited).length,
    legs: state.map.legs.map((leg) => ({ ...leg })),
  };
}
