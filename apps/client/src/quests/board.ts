/** A guild's quest board, seen from near: its notices, what one has taken from it, and handing it in. */
import {
  moneyText,
  isJobQuest,
  type CharacterBuild,
  type Content,
  type Quest,
  type QuestLog,
  type TownStore,
} from "@dungeonsurge/content";
import { questWords } from "@dungeonsurge/core";
import { h, replace, type Child } from "../dom.ts";
import { count } from "../text.ts";
import { jobChoice } from "./jobs.ts";
import { howFar, questLine, type QuestLine } from "./lines.ts";

export interface BoardState {
  log: QuestLog;
  store: TownStore;
  /** The player's character. */
  me: CharacterBuild;
}

export interface BoardOptions {
  content: Content;
  guild: string;
  state(): BoardState;
  /** Each says what came of it, or why not. */
  onTake(quest: string): Said;
  onDrop(quest: string): Said;
  /** `job`: what they chose to become, for a quest that leads to a job. */
  onHandIn(quest: string, job?: string): Said;
}
export interface Said {
  ok: boolean;
  text: string;
}

/** What a quest brings, in words: "45 gold · 30 XP each". */
export const rewardText = (content: Content, { reward }: Quest): string =>
  [
    ...(reward.gold > 0 ? [moneyText(content, reward.gold)] : []),
    ...(reward.xp > 0 ? [`${reward.xp} XP for everybody`] : []),
  ].join(" · ");

export function questBoard(options: BoardOptions): HTMLElement {
  const { content } = options;
  const guild = content.guilds.find((g) => g.id === options.guild);
  const said = h("p", { class: "board-said", attrs: { role: "status" } });
  const sheets = h("div", { class: "board-sheets" });
  const others = h("div", { class: "board-others" });
  const purse = h("span", { class: "board-purse" });
  const top = h("header", null, h("h2", null, guild?.name ?? "Quest board"), purse);
  /** The quest that is asked about once more before it is given up. */
  let sure: string | null = null;

  const button = (name: string, id: string, text: string, main: boolean, click: () => void) =>
    h(
      "button",
      {
        class: main ? "primary" : "",
        attrs: { type: "button", "data-board": name, "data-id": id },
        on: { click },
      },
      text,
    );

  function act(does: (quest: string) => Said, id: string): void {
    const { ok, text } = does(id);
    sure = null;
    said.classList.toggle("is-refused", !ok);
    replace(said, text);
    draw();
    // The button is gone with its notice: the keyboard goes on from the next one.
    sheets.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    // What came of it stands at the top, out of sight if they had scrolled down.
    top.scrollIntoView({ block: "nearest" });
  }

  function notice(quest: Quest, line: QuestLine | null, ...foot: Child[]): HTMLElement | null {
    const words = questWords(content, quest);
    if (!words) return null;
    const state = line ? (line.done ? "is-done" : "is-taken") : "";
    return h(
      "article",
      { class: `board-notice ${state}`, attrs: { "data-quest": quest.id } },
      h("h3", null, words.title),
      h("p", null, words.text),
      h(
        "p",
        { class: "board-task" },
        h("span", null, words.task),
        line && h("b", null, line.done ? "Done" : howFar(line)),
      ),
      h("p", { class: "board-pay" }, rewardText(content, quest)),
      h("div", { class: "board-foot" }, foot),
    );
  }

  /** The jobs to choose from, in place of the notices. */
  function choose(quest: Quest): void {
    replace(said);
    const choice = jobChoice(
      content,
      options.state().me,
      quest.template,
      (job) => act((id) => options.onHandIn(id, job), quest.id),
      () => {
        draw();
        sheets.querySelector<HTMLElement>('[data-board="choose"]')?.focus();
      },
    );
    replace(sheets, choice);
    replace(others);
    choice.querySelector<HTMLElement>("button.primary")?.focus({ preventScroll: true });
    choice.scrollIntoView({ block: "nearest" });
  }

  function draw(): void {
    const { log, store } = options.state();
    const line = (quest: Quest) => questLine(content, quest, { store });
    const from = (quest: Quest) => questWords(content, quest)?.guild === options.guild;
    const taken = log.taken.filter(from);
    const mine = taken
      .map((quest) => ({ quest, line: line(quest) }))
      .sort((a, b) => Number(b.line?.done ?? false) - Number(a.line?.done ?? false))
      .map(({ quest, line }) =>
        notice(
          quest,
          line,
          sure === quest.id
            ? [
                button("drop", quest.id, "Yes, give it up", false, () =>
                  act(options.onDrop, quest.id),
                ),
                button("keep", quest.id, "Keep it", true, () => {
                  sure = null;
                  draw();
                }),
              ]
            : [
                !line?.done &&
                  button("ask", quest.id, "Give up", false, () => {
                    sure = quest.id;
                    draw();
                    sheets.querySelector<HTMLElement>('[data-board="keep"]')?.focus();
                  }),
                line?.done &&
                  (isJobQuest(content, quest.template)
                    ? button("choose", quest.id, "Choose your job", true, () => choose(quest))
                    : button("hand-in", quest.id, "Hand it in", true, () =>
                        act(options.onHandIn, quest.id),
                      )),
              ],
        ),
      );
    const pinned = (log.boards[options.guild] ?? []).map((quest) =>
      notice(
        quest,
        null,
        button("take", quest.id, "Take it", true, () => act(options.onTake, quest.id)),
      ),
    );
    const empty = mine.length + pinned.length === 0;
    replace(
      sheets,
      mine,
      pinned,
      empty &&
        h(
          "p",
          { class: "board-empty" },
          log.begun
            ? "Nothing is pinned up now. New notices come after every run."
            : `Nothing for a new member yet. Begin at the board of the ${firstGuild(content)}.`,
        ),
    );
    const elsewhere = log.taken.filter((q) => !from(q)).flatMap((q) => line(q) ?? []);
    replace(
      others,
      elsewhere.length > 0 && [
        h("h3", null, "From other boards"),
        h(
          "ul",
          { class: "quest-lines" },
          elsewhere.map((l) =>
            h(
              "li",
              { class: l.done ? "is-done" : "" },
              h("span", null, `${l.task}, for the ${l.guild}`),
              h("b", null, howFar(l)),
            ),
          ),
        ),
      ],
    );
    replace(
      purse,
      `${moneyText(content, store.gold)} · ${count(log.taken.length, "quest")} of ${content.quests.most} taken`,
    );
  }
  draw();

  return h(
    "section",
    { class: "quest-board", attrs: { "data-guild": options.guild, "aria-label": "Quest board" } },
    top,
    said,
    sheets,
    others,
  );
}

const firstGuild = (content: Content): string => {
  const first = content.quests.templates.find((t) => t.id === content.quests.first);
  return content.guilds.find((g) => g.id === first?.guild)?.name ?? "guild";
};
