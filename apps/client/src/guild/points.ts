/** The other side of the adventurer card: skills to learn, and the points to learn them with. */
import type { CharacterBuild, Content } from "@dungeonsurge/content";
import { h, replace } from "../dom.ts";
import { drawSymbol, skillSymbol } from "../fight/symbols.ts";
import { count, possessive } from "../text.ts";
import { guildStar } from "./card.ts";
import { pointsLeft, skillRows, spendPoint } from "./spend.ts";
import { wordList } from "./words.ts";

/** Draws the page for `build`; `onBuild` hears of every point given or taken back. */
export function pointsPage(
  content: Content,
  build: CharacterBuild,
  onBuild: (build: CharacterBuild) => void,
): HTMLElement {
  const left = h("p", { class: "points-left", attrs: { role: "status" } });
  const list = h("ul", { class: "points-skills" });
  const words = h("div", null);

  function change(skill: string, by: 1 | -1): void {
    const edit = spendPoint(content, build, skill, by);
    if (!edit.ok) return;
    build = edit.build;
    onBuild(build);
    // It never shrinks: the next tap finds the buttons where they were.
    page.style.minHeight = `${page.offsetHeight}px`;
    draw();
    // The row was drawn anew: the same button, or its neighbour once it can do no more.
    const row = list.querySelector(`[data-skill="${skill}"]`);
    const again = row?.querySelector<HTMLButtonElement>(`[data-point="${by}"]:not(:disabled)`);
    (again ?? row?.querySelector<HTMLButtonElement>("button:not(:disabled)"))?.focus();
  }

  const button = (skill: string, name: string, by: 1 | -1, blocker: string | null) =>
    h(
      "button",
      {
        title: blocker ?? "",
        attrs: {
          type: "button",
          "data-point": by,
          "aria-label": by > 0 ? `Put a point into ${name}` : `Take a point out of ${name}`,
          disabled: blocker !== null,
        },
        on: { click: () => change(skill, by) },
      },
      by > 0 ? "+" : "−",
    );

  function draw(): void {
    const points = pointsLeft(content, build);
    left.classList.toggle("is-none", points === 0);
    replace(
      left,
      points > 0
        ? `${count(points, "point")} to spend`
        : "No points to spend. Every level brings one.",
    );
    const rows = skillRows(content, build);
    replace(
      words,
      wordList(
        content,
        rows.map(({ brings }) => brings),
      ),
    );
    replace(
      list,
      rows.map(({ skill, level, maxLevel, brings, needs, addBlocker, removeBlocker }) =>
        h(
          "li",
          { class: level > 0 ? "is-known" : "", attrs: { "data-skill": skill.id } },
          h("span", { class: "pass-symbol" }, drawSymbol(skillSymbol(skill))),
          h(
            "div",
            null,
            h("b", null, skill.name),
            h("small", null, level > 0 ? `Level ${level} of ${maxLevel}` : "Not learned"),
            h("p", null, brings),
            needs !== null && h("p", { class: "points-needs" }, needs),
          ),
          h(
            "div",
            { class: "points-change" },
            button(skill.id, skill.name, -1, removeBlocker),
            button(skill.id, skill.name, 1, addBlocker),
          ),
        ),
      ),
    );
  }
  const page = h(
    "article",
    { class: "guild-card points-page", attrs: { "aria-label": `Skills of ${build.name}` } },
    h(
      "header",
      { class: "pass-head" },
      h("span", { class: "pass-star" }, guildStar()),
      h("span", { class: "pass-guild" }, `${possessive(build.name)} skills`),
    ),
    left,
    list,
    words,
  );
  draw();
  return page;
}
