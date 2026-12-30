/** The taken quests in short, as the run, its end, the door and the boards show them. Pure. */
import type { Content, Quest, QuestLog, TownStore } from "@dungeonsurge/content";
import { questProgress, questWords, type RunState } from "@dungeonsurge/core";

export interface QuestLine {
  id: string;
  /** "Locate 2 treasure rooms". */
  task: string;
  /** The guild that asks for it. */
  guild: string;
  have: number;
  of: number;
  done: boolean;
  /** It asks for rooms to be surveyed. */
  surveys: boolean;
}

/** What has been counted so far: in earlier runs, in the store, and in a run that is going on. */
export interface Counted {
  store?: TownStore | undefined;
  run?: RunState | undefined;
}

export function questLine(content: Content, quest: Quest, at: Counted): QuestLine | null {
  const words = questWords(content, quest);
  if (!words) return null;
  const have = questProgress(content, quest, at);
  return {
    id: quest.id,
    task: words.task,
    guild: content.guilds.find((g) => g.id === words.guild)?.name ?? words.guild,
    have,
    of: quest.count,
    done: have >= quest.count,
    surveys: content.quests.templates.find((t) => t.id === quest.template)?.goal.kind === "survey",
  };
}

export const questLines = (content: Content, log: QuestLog, at: Counted): QuestLine[] =>
  log.taken.flatMap((quest) => questLine(content, quest, at) ?? []);

/** "1 of 2", or that it is done. */
export const howFar = ({ have, of, done }: QuestLine): string =>
  done ? "done" : of === 1 ? "not yet" : `${have} of ${of}`;

/** "Locate 2 treasure rooms · 1 of 2". */
export const lineText = (line: QuestLine): string => `${line.task} · ${howFar(line)}`;
