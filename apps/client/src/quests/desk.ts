/** What the player does at a board, done to the story: each gives the story after it, and a sentence for the board. */
import { moneyText, type Content } from "@dungeonsurge/content";
import { dropQuest, handIn, questWords, takeQuest } from "@dungeonsurge/core";
import type { Story } from "../story.ts";
import { andList } from "../text.ts";

export type Deed = "take" | "drop" | "handIn";
export interface Done {
  story: Story;
  ok: boolean;
  text: string;
}

export function atBoard(content: Content, story: Story, deed: Deed, id: string): Done {
  const { quests } = story;
  const quest = [...quests.taken, ...Object.values(quests.boards).flat()].find((q) => q.id === id);
  const title = quest ? questWords(content, quest)?.title : undefined;
  if (deed === "handIn") {
    const paid = handIn(content, quests, id, story.store, story.party, story.territory);
    if (!paid.ok) return { story, ok: false, text: paid.error };
    const risen = paid.party.flatMap((build, i) =>
      build.level > story.party[i]!.level ? [`${build.name} reaches level ${build.level}`] : [],
    );
    const { gold = 0, xp = 0 } = quest?.reward ?? {};
    const text = [
      `The guild pays ${moneyText(content, gold)}, and everybody learns ${xp} XP.`,
      ...(risen.length > 0 ? [`${andList(risen)}.`] : []),
      ...(!quests.begun && paid.log.begun ? ["Every guild has work for you now."] : []),
    ].join(" ");
    const { log, store, party } = paid;
    return { story: { ...story, quests: log, store, party }, ok: true, text };
  }
  const result = deed === "take" ? takeQuest(content, quests, id) : dropQuest(content, quests, id);
  if (!result.ok) return { story, ok: false, text: result.error };
  const text = deed === "take" ? `You take "${title}" with you.` : `You give "${title}" up.`;
  return { story: { ...story, quests: result.log }, ok: true, text };
}
