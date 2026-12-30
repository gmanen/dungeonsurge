/** How far quests are: what a run counts for them, and what they pay. */
import {
  indexContent,
  isJobQuest,
  type CharacterBuild,
  type Content,
  type Quest,
  type QuestLog,
  type TownStore,
} from "@dungeonsurge/content";
import { withJob } from "../character/edit.ts";
import { levelWith } from "../run/party.ts";
import type { RunState } from "../run/types.ts";
import { gain, pay } from "../town/store.ts";
import { pinBoards } from "./board.ts";
import { jobsFor } from "./jobs.ts";
import type { QuestResult } from "./types.ts";

const templateOf = (content: Content, quest: Quest) =>
  content.quests.templates.find((t) => t.id === quest.template);

/** How many of what a quest asks for there are in a run, as it stands now. */
export function countIn(content: Content, quest: Quest, state: RunState): number {
  const goal = templateOf(content, quest)?.goal;
  const rooms = Object.values(state.map.rooms);
  switch (goal?.kind) {
    case "find":
      return state.finds.filter(({ kind }) => kind === quest.target).length;
    case "room":
      return rooms.some((r) => r.visited && r.template === quest.target) ? 1 : 0;
    case "visit":
      return rooms.filter((r) => r.visited).length;
    case "survey":
      return rooms.filter((r) => r.surveyed).length;
    case "open": {
      const { props } = indexContent(content);
      return state.map.props.filter((p) => p.used && props.get(p.prop)?.chest).length;
    }
    case "defeat": {
      const prey = goal.prey.find((p) => p.id === quest.target);
      return state.groups
        .flatMap((g) => g.monsters)
        .filter((m) => m.down && prey?.monsters.includes(m.monster)).length;
    }
    case "boss":
      return state.complete ? 1 : 0;
    // What is in the pack is nobody's until it is in the store.
    case "bring":
    case undefined:
      return 0;
  }
}

/** What the guilds give along on a run for the taken quests: a supply for each thing that is still to be done with one. */
export function lentFor(content: Content, log: QuestLog): Record<string, number> {
  const lent: Record<string, number> = {};
  for (const quest of log.taken) {
    const supply = templateOf(content, quest)?.lends;
    const missing = quest.count - quest.done;
    if (supply && missing > 0) lent[supply] = (lent[supply] ?? 0) + missing;
  }
  return lent;
}

/** Whether the guilds hear of what a run found: somebody has to come back and tell. A first run cannot be lost once its boss is beaten. */
export const isTold = (content: Content, state: RunState): boolean =>
  state.outcome === "extracted" ||
  (state.complete && indexContent(content).territories.get(state.territory)?.newcomers === true);

/** The taken quests after a run. */
export function questsAfter(content: Content, log: QuestLog, state: RunState): QuestLog {
  if (!isTold(content, state)) return log;
  return {
    ...log,
    taken: log.taken.map((q) => ({
      ...q,
      done: Math.min(q.count, q.done + countIn(content, q, state)),
    })),
  };
}

/** How many there are by now: from earlier runs, from the store, and from the run that is going on. */
export function questProgress(
  content: Content,
  quest: Quest,
  at: { store?: TownStore | undefined; run?: RunState | undefined },
): number {
  const goal = templateOf(content, quest)?.goal;
  const has =
    goal?.kind === "bring"
      ? (at.store?.materials[quest.target] ?? 0) + (at.run?.pack.materials[quest.target] ?? 0)
      : quest.done + (at.run ? countIn(content, quest, at.run) : 0);
  return Math.min(quest.count, has);
}

/**
 * Hands a finished quest in: the guild takes what it asked for and pays, and everybody in the party learns from it.
 * The first one opens the boards, for where the door leads now (`territory`). One that leads to a job makes the
 * player's character, the first of the party, a `job` of their choice.
 */
export function handIn(
  content: Content,
  log: QuestLog,
  id: string,
  store: TownStore,
  party: readonly CharacterBuild[],
  territory: string,
  job?: string,
): QuestResult<{ store: TownStore; party: CharacterBuild[] }> {
  const quest = log.taken.find((q) => q.id === id);
  if (!quest) return { ok: false, error: "You have no such quest." };
  if (questProgress(content, quest, { store }) < quest.count)
    return { ok: false, error: "That isn't done yet." };
  const brings = templateOf(content, quest)?.goal.kind === "bring";
  const paid = brings
    ? pay(content, store, { materials: { [quest.target]: quest.count } })
    : ({ ok: true, store } as const);
  if (!paid.ok) return paid;
  const learned: CharacterBuild[] = party.map((build) => {
    const { level, rest } = levelWith(content, build.level, (build.xp ?? 0) + quest.reward.xp);
    return { ...build, level, xp: rest };
  });
  const me = learned[0];
  if (me && isJobQuest(content, quest.template)) {
    if (!jobsFor(content, me, quest.template).some(({ id }) => id === job))
      return { ok: false, error: "Choose what you want to become first." };
    const became = withJob(content, me, job!);
    if (!became.ok) return became;
    learned[0] = became.build;
  }
  const rest = { ...log, taken: log.taken.filter((q) => q !== quest) };
  const opens = !log.begun && quest.template === content.quests.first;
  return {
    ok: true,
    log: opens
      ? pinBoards(content, { ...rest, begun: true }, { territory, level: learned[0]?.level ?? 1 })
      : rest,
    store: gain(paid.store, { gold: quest.reward.gold }),
    party: learned,
  };
}
