/** What the names of statuses mean, small, under texts that use them: nobody has met them before the first fight. */
import type { Content } from "@dungeonsurge/content";
import { h } from "../dom.ts";
import { wordsIn } from "../skillText.ts";

export const wordList = (content: Content, texts: readonly string[]): HTMLElement =>
  h(
    "dl",
    { class: "skill-words" },
    wordsIn(content, texts).map(({ name, means }) =>
      h("div", null, h("dt", null, name), h("dd", null, means)),
    ),
  );
