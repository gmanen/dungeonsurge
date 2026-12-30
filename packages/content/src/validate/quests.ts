import { isJobQuest } from "../jobs.ts";
import { holds } from "../places.ts";
import { findsIn } from "../finds.ts";
import type { QuestTemplate } from "../schemas/quests.ts";
import type { Content } from "../schemas/index.ts";
import type { Checker } from "./context.ts";

const BLANKS = new Set(["count", "what", "What", "some"]);

/** Whether a dungeon of this territory can hold at least one thing the template asks for. */
export function askedThere(content: Content, { goal }: QuestTemplate, territory: string): boolean {
  switch (goal.kind) {
    case "find":
      return goal.finds.some((id) => findsIn(content, territory).includes(id));
    case "room":
      return holds(content, territory).rooms.has(goal.room);
    case "defeat":
      return goal.prey.some((p) =>
        p.monsters.some((id) => holds(content, territory).monsters.has(id)),
      );
    case "bring":
      return goal.materials.some((m) => holds(content, territory).materials.has(m.material));
    case "visit":
    case "survey":
    case "open":
    case "boss":
      return true;
  }
}

/** Quests ask for what exists, in words that can be filled in, and every guild has work for everybody. */
export const checkQuests: Checker = ({ c, err, ids }) => {
  const { templates, first } = c.quests;
  if (new Set(templates.map((t) => t.id)).size < templates.length)
    err("quests.templates: two quests have the same id");

  for (const t of templates) {
    const where = `quests.templates.${t.id}`;
    if (!ids.guilds.has(t.guild)) err(`${where}: unknown guild "${t.guild}"`);
    if (t.count.min > t.count.max) err(`${where}: asks for at least more than for at most`);
    if ((t.levels?.min ?? 1) > (t.levels?.max ?? Infinity))
      err(`${where}: its levels end before they begin`);
    for (const text of [...t.titles, ...t.texts, t.task])
      for (const [, blank = ""] of text.matchAll(/\{(.*?)\}/g))
        if (!BLANKS.has(blank)) err(`${where}: nothing is known to put in for "{${blank}}"`);
    const { goal } = t;
    const known = (kind: string, all: ReadonlySet<string>, asked: readonly string[]) => {
      for (const id of asked) if (!all.has(id)) err(`${where}: unknown ${kind} "${id}"`);
    };
    if (goal.kind === "find") known("find", ids.finds, goal.finds);
    if (goal.kind === "bring")
      known(
        "material",
        ids.materials,
        goal.materials.map((m) => m.material),
      );
    if (goal.kind === "room") known("room", ids.rooms, [goal.room]);
    if (goal.kind === "defeat") {
      for (const { monsters } of goal.prey) known("monster", ids.monsters, monsters);
      if (new Set(goal.prey.map((p) => p.id)).size < goal.prey.length)
        err(`${where}: two kinds of prey have the same id`);
    }
    if (t.lends) known("supply", ids.supplies, [t.lends]);
    if (goal.kind === "survey" && c.supplies.find((s) => s.id === t.lends)?.use.kind !== "survey")
      err(`${where}: must lend a supply that surveys a room, or somebody without one cannot do it`);
    if ((goal.kind === "room" || goal.kind === "boss") && t.count.max > 1)
      err(`${where}: there is only one of it to ask for`);
  }

  for (const t of templates) {
    if (!isJobQuest(c, t.id)) continue;
    const where = `quests.templates.${t.id}`;
    if (t.id === first) err(`${where}: the first quest cannot lead to a job`);
    if (t.levels) err(`${where}: its level is that of the jobs it leads to (jobs.json)`);
    for (const territory of c.territories)
      if (!territory.newcomers && !askedThere(c, t, territory.id))
        err(`${where}: cannot be done in "${territory.id}", and nobody may be kept from a job`);
  }

  const start = templates.find((t) => t.id === first);
  if (!start) err(`quests.first: unknown quest "${first}"`);
  else if (!askedThere(c, start, c.registration.territory))
    err(`quests.first: "${first}" cannot be done where the first run goes`);

  // Nobody walks to an empty board.
  for (const guild of c.guilds)
    for (const territory of c.territories) {
      if (territory.newcomers) continue;
      const any = templates.some(
        (t) =>
          t.guild === guild.id &&
          t.id !== first &&
          !isJobQuest(c, t.id) &&
          !t.levels &&
          askedThere(c, t, territory.id),
      );
      if (!any)
        err(
          `quests.templates: ${guild.id} has nothing to ask for in "${territory.id}" at any level`,
        );
    }
};
