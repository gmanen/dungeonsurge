/** What a quest says: its template's words with the blanks filled in. */
import { indexContent, type Content, type Quest } from "@dungeonsurge/content";

const THINGS = {
  visit: { one: "room", many: "rooms" },
  survey: { one: "room", many: "rooms" },
  open: { one: "chest", many: "chests" },
  boss: { one: "boss", many: "bosses" },
} as const;

const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);
const upper = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export interface QuestWords {
  guild: string;
  title: string;
  text: string;
  /** What is to be done: "Locate 2 treasure rooms". */
  task: string;
}

/** Null when the game no longer knows the quest or what it asks for. */
export function questWords(content: Content, quest: Quest): QuestWords | null {
  const template = content.quests.templates.find((t) => t.id === quest.template);
  if (!template) return null;
  const { goal } = template;
  const index = indexContent(content);
  let thing: { one: string; many: string } | undefined;
  switch (goal.kind) {
    case "find": {
      const find = index.finds.get(quest.target);
      thing = find && { one: lower(find.name), many: lower(find.plural) };
      break;
    }
    case "room": {
      const room = index.rooms.get(quest.target);
      thing = room && { one: room.name, many: room.name };
      break;
    }
    case "defeat":
      thing = goal.prey.find((p) => p.id === quest.target);
      break;
    case "bring":
      thing = goal.materials.find((m) => m.material === quest.target);
      break;
    default:
      thing = THINGS[goal.kind];
  }
  if (!thing) return null;
  const what = quest.count === 1 ? thing.one : thing.many;
  const article = /^[aeiou]/i.test(what) ? "an" : "a";
  const blanks: Record<string, string> = {
    count: String(quest.count),
    what,
    What: upper(what),
    some: quest.count === 1 ? `${article} ${what}` : `${quest.count} ${what}`,
  };
  const fill = (text: string): string =>
    text.replace(/\{(\w+)\}/g, (all, blank: string) => blanks[blank] ?? all);
  return {
    guild: template.guild,
    // A template may have lost some of its words since.
    title: upper(fill(template.titles[quest.title % template.titles.length]!)),
    text: upper(fill(template.texts[quest.text % template.texts.length]!)),
    task: upper(fill(template.task)),
  };
}
