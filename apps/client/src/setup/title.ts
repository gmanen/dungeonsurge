/**
 * The start screen: the party by the fire, and one thing to press first, the
 * story from where it stands. What is there for trying things out has a page
 * of its own (`screen.ts`), behind a small button.
 */
import { indexContent, type CharacterBuild, type Content } from "@dungeonsurge/content";
import { h, replace } from "../dom.ts";
import type { FightRenderer } from "../fight/renderer.ts";
import { lightHearth } from "./hearth.ts";

export interface TitleScreenOptions {
  content: Content;
  root: HTMLElement;
  /** Whose story it is, the player's character first; null before anybody has signed up. */
  party: readonly CharacterBuild[] | null;
  /** The dungeon whose stones are around the fire. */
  territory: string;
  /** Things to tell the player on arrival. */
  notes: readonly string[];
  /** Begins a story with somebody new, at the guild's desk. */
  onNewStory(): void;
  onContinue(): void;
  onWorkshop(): void;
  /** The page's 3D scene. The screen works without it. */
  scene(): Promise<FightRenderer>;
}

/** "Mina, level 2" */
export const whoText = ({ name, level }: Pick<CharacterBuild, "name" | "level">): string =>
  `${name}, level ${level}`;

/** Who sits there before anybody has signed up. */
export function strangers(content: Content): CharacterBuild[] {
  const { builds } = indexContent(content);
  return content.registration.hearth.flatMap((id) => builds.get(id) ?? []);
}

export function openTitleScreen(options: TitleScreenOptions): { close(): void } {
  const { content, party } = options;
  const me = party?.[0];

  /** Leads to another place, which takes a moment to come: one press is enough. */
  const way = (id: string, text: string, open: () => void, look = ""): HTMLButtonElement => {
    const button = h(
      "button",
      {
        class: look,
        attrs: { type: "button", id },
        on: {
          click: () => {
            button.disabled = true;
            open();
          },
        },
      },
      text,
    );
    return button;
  };
  const button = (id: string, text: string, act: () => void, look = "") =>
    h("button", { class: look, attrs: { type: "button", id }, on: { click: act } }, text);

  // --- somebody new in the place of whoever is there -------------------------

  const newcomer = me && button("new-story", "New adventurer", () => ask(true));
  const keep =
    me && button("keep-story", `Keep ${me.name}'s story`, () => ask(false), "primary start");
  const question =
    me &&
    h(
      "div",
      {
        class: "title-question",
        attrs: { role: "alertdialog", "aria-labelledby": "question", "aria-describedby": "loss" },
        on: {
          keydown: (e) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            ask(false);
          },
        },
      },
      h("h2", { attrs: { id: "question" } }, "Start over with somebody new?"),
      h(
        "p",
        { attrs: { id: "loss" } },
        `The story of ${whoText(me)}, ends as soon as somebody new has signed up. It can't be brought back.`,
      ),
      keep,
      way("replace-story", "Sign up somebody new", options.onNewStory),
    );

  function ask(open: boolean): void {
    if (!question) return;
    question.hidden = !open;
    actions.hidden = open;
    (open ? keep : newcomer)?.focus();
  }

  // --- the screen -------------------------------------------------------------

  const title = h("h1", null, "Dungeon Surge");
  const actions = h(
    "div",
    { class: "title-actions" },
    me
      ? [
          way("continue-story", "Continue the story", options.onContinue, "primary start"),
          h("p", null, `${whoText(me)}, in the city`),
          newcomer,
        ]
      : [
          way("new-story", "New adventurer", options.onNewStory, "primary start"),
          h("p", null, "Sign up at the adventurers' guild"),
        ],
  );
  const view = h("div", { class: "hearth-view", attrs: { "aria-hidden": "true" } });
  const foot = h("div", { class: "title-foot" }, actions, question);
  const element = h(
    "div",
    { class: "play title-screen" },
    view,
    h(
      "header",
      { class: "title-head" },
      title,
      options.notes.length > 0 &&
        h(
          "ul",
          { class: "problems notes" },
          options.notes.map((note) => h("li", null, note)),
        ),
    ),
    foot,
    button("workshop", "Workshop", options.onWorkshop, "small-button"),
  );
  if (question) question.hidden = true;

  /** Whether something lies over the middle of the picture, and not only beside it. */
  const inTheWay = (box: DOMRect): boolean => {
    const middle = element.clientWidth / 2;
    return box.left < middle && box.right > middle;
  };
  let beside = 0;
  const hearth = lightHearth({
    content,
    territory: options.territory,
    scene: options.scene,
    host: view,
    covered() {
      const head = title.getBoundingClientRect();
      const below = foot.getBoundingClientRect();
      // The party sits further to the right of words beside it, and stays there while a question is asked.
      if (!actions.hidden) beside = inTheWay(below) ? 0 : below.right;
      return {
        top: inTheWay(head) ? head.bottom : 0,
        bottom: inTheWay(below) ? element.clientHeight - below.top : 0,
        left: beside,
      };
    },
    onFace: () => {},
  });

  replace(options.root, element);
  hearth.show(party ?? strangers(content));

  return {
    close() {
      hearth.close();
      element.remove();
    },
  };
}
