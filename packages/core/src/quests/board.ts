/** What is pinned to the guilds' boards, and taking it down. */
import {
  findsIn,
  holds,
  indexContent,
  isJobQuest,
  type Content,
  type Quest,
  type QuestLog,
  type QuestTemplate,
} from "@dungeonsurge/content";
import { createRng, type Rng } from "../rng.ts";
import { pickWeighted } from "../run/weighted.ts";
import type { QuestResult } from "./types.ts";

/** Where the dungeon's door leads, and the level of the player's character. */
export interface QuestPlace {
  territory: string;
  level: number;
}

/** What a template can ask for in this territory: "" when there is nothing to choose, none when it cannot be done there. */
export function targetsIn(content: Content, { goal }: QuestTemplate, territory: string): string[] {
  switch (goal.kind) {
    case "find": {
      const there = findsIn(content, territory);
      return goal.finds.filter((id) => there.includes(id));
    }
    case "room":
      return holds(content, territory).rooms.has(goal.room) ? [goal.room] : [];
    case "defeat": {
      const { monsters } = holds(content, territory);
      return goal.prey.filter((p) => p.monsters.some((id) => monsters.has(id))).map((p) => p.id);
    }
    case "bring": {
      const { materials } = holds(content, territory);
      return goal.materials.flatMap((m) => (materials.has(m.material) ? [m.material] : []));
    }
    case "visit":
    case "survey":
    case "open":
    case "boss":
      return [""];
  }
}

const isFor = ({ levels }: QuestTemplate, level: number): boolean =>
  level >= (levels?.min ?? 1) && level <= (levels?.max ?? Infinity);

function rewardOf(
  content: Content,
  t: QuestTemplate,
  count: number,
  level: number,
): Quest["reward"] {
  const { perLevel, goldStep } = content.quests;
  const grown = ({ base, each }: { base: number; each: number }): number =>
    (base + each * count) * (1 + perLevel * (level - 1));
  return {
    gold: Math.round(grown(t.reward.gold) / goldStep) * goldStep,
    xp: Math.round(grown(t.reward.xp)),
  };
}

export function draw(
  content: Content,
  t: QuestTemplate,
  targets: readonly string[],
  level: number,
  id: string,
  rng: Rng,
): Quest {
  const count = rng.int(t.count.min, t.count.max);
  return {
    id,
    template: t.id,
    target: rng.pick(targets),
    count,
    title: rng.int(0, t.titles.length - 1),
    text: rng.int(0, t.texts.length - 1),
    reward: rewardOf(content, t, count, level),
    done: 0,
  };
}

/**
 * New notices on every board, for where the door leads now. What is taken stays taken, and nobody is offered
 * the like of it meanwhile. Until the first quest is done it is the only one there is.
 */
export function pinBoards(content: Content, log: QuestLog, place: QuestPlace): QuestLog {
  const { templates, first, perBoard } = content.quests;
  const rng = createRng({ state: log.rngState });
  let { next } = log;
  const open = templates.filter((t) =>
    log.begun
      ? t.id !== first && !isJobQuest(content, t.id) && isFor(t, place.level)
      : t.id === first,
  );
  const boards: QuestLog["boards"] = {};
  for (const { id: guild } of content.guilds) {
    let left = open.flatMap((t) => {
      if (t.guild !== guild || log.taken.some((q) => q.template === t.id)) return [];
      const targets = targetsIn(content, t, place.territory);
      return targets.length > 0 ? [{ t, targets }] : [];
    });
    const pinned: Quest[] = [];
    while (pinned.length < perBoard && left.length > 0) {
      const one = pickWeighted(rng, left, ({ t }) => t.weight);
      left = left.filter((other) => other !== one);
      pinned.push(draw(content, one.t, one.targets, place.level, `q${next++}`, rng));
    }
    boards[guild] = pinned;
  }
  return { ...log, boards, next, rngState: rng.state };
}

/** The boards on the day somebody signs up. */
export const newQuests = (content: Content, seed: number, place: QuestPlace): QuestLog =>
  pinBoards(
    content,
    { rngState: createRng(seed).state, next: 1, boards: {}, taken: [], begun: false },
    place,
  );

/** For somebody whose story is older than the boards: past the first run, the first quest is done. */
export function questsFor(content: Content, seed: number, place: QuestPlace): QuestLog {
  const log = newQuests(content, seed, place);
  const newcomers = indexContent(content).territories.get(place.territory)?.newcomers === true;
  return newcomers ? log : pinBoards(content, { ...log, begun: true }, place);
}

export function takeQuest(content: Content, log: QuestLog, id: string): QuestResult {
  const { most } = content.quests;
  const quest = Object.values(log.boards)
    .flat()
    .find((q) => q.id === id);
  if (!quest) return { ok: false, error: "That notice is gone." };
  if (log.taken.length >= most)
    return {
      ok: false,
      error: `You have ${most} quests already. Finish one, or give one up.`,
    };
  const boards = Object.fromEntries(
    Object.entries(log.boards).map(([guild, all]) => [guild, all.filter((q) => q !== quest)]),
  );
  return { ok: true, log: { ...log, boards, taken: [...log.taken, quest] } };
}

/** Whoever goes down without a look at the board has the first quest all the same: it is what the first run is about. */
export function withFirst(content: Content, log: QuestLog): QuestLog {
  const first = Object.values(log.boards)
    .flat()
    .find((q) => !log.begun && q.template === content.quests.first);
  const took = first && takeQuest(content, log, first.id);
  return took?.ok ? took.log : log;
}

/** Gives a quest up. What was counted for it is lost. The first one, and one that leads to a job, go back to their board. */
export function dropQuest(content: Content, log: QuestLog, id: string): QuestResult {
  const quest = log.taken.find((q) => q.id === id);
  if (!quest) return { ok: false, error: "You have no such quest." };
  const taken = log.taken.filter((q) => q !== quest);
  const guild = content.quests.templates.find((t) => t.id === quest.template)?.guild;
  const stays = quest.template === content.quests.first || isJobQuest(content, quest.template);
  if (!stays || !guild) return { ok: true, log: { ...log, taken } };
  const boards = { ...log.boards, [guild]: [...(log.boards[guild] ?? []), { ...quest, done: 0 }] };
  return { ok: true, log: { ...log, taken, boards } };
}
