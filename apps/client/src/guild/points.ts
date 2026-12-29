/** The other side of the adventurer card: skills to learn, and the points to learn them with. */
import { indexContent, type CharacterBuild, type Content } from "@dungeonsurge/content";
import { h, replace } from "../dom.ts";
import { drawSymbol, skillSymbol } from "../fight/symbols.ts";
import { count, possessive } from "../text.ts";
import { guildStar } from "./card.ts";
import { pointsSummary } from "@dungeonsurge/core";
import {
  pointsLeft,
  skillRows,
  skillsInUse,
  spendPoint,
  useSkill,
  type SkillRow,
} from "./spend.ts";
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
  const inUse = h("p", { class: "points-use", attrs: { role: "status" } });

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

  function use(skill: string, on: boolean): void {
    const edit = useSkill(content, build, skill, on);
    const pressed = list.querySelector(`[data-use="${skill}"]`);
    if (!edit.ok) {
      // Beside the button: the top of the page may be out of sight.
      list.querySelector(".points-full")?.remove();
      pressed?.after(
        h("p", { class: "points-needs points-full", attrs: { role: "alert" } }, edit.error),
      );
      return;
    }
    build = edit.build;
    onBuild(build);
    page.style.minHeight = `${page.offsetHeight}px`;
    draw();
    list.querySelector<HTMLElement>(`[data-use="${skill}"]`)?.focus({ preventScroll: true });
  }

  const row = (
    { skill, level, maxLevel, brings, needs, addBlocker, removeBlocker }: SkillRow,
    used: boolean | undefined,
  ): HTMLElement =>
    h(
      "li",
      { class: level > 0 ? "is-known" : "", attrs: { "data-skill": skill.id } },
      h("span", { class: "pass-symbol" }, drawSymbol(skillSymbol(skill, content))),
      h(
        "div",
        null,
        h("b", null, skill.name),
        h("small", null, level > 0 ? `Level ${level} of ${maxLevel}` : "Not learned"),
        h("p", null, brings),
        needs !== null && h("p", { class: "points-needs" }, needs),
        used !== undefined &&
          h(
            "button",
            {
              class: `points-in-use ${used ? "is-on" : ""}`,
              attrs: { type: "button", "data-use": skill.id, "aria-pressed": used },
              on: { click: () => use(skill.id, !used) },
            },
            used ? "Used in fights" : "Not used in fights",
          ),
      ),
      h(
        "div",
        { class: "points-change" },
        button(skill.id, skill.name, -1, removeBlocker),
        button(skill.id, skill.name, 1, addBlocker),
      ),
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
    const using = skillsInUse(content, build);
    const limit = content.rules.loadoutLimit;
    inUse.hidden = using === null;
    replace(inUse, `${build.loadout.length} of ${limit} skills chosen for fights.`);
    // The job taken last first: that is where the new skills are.
    const jobs = pointsSummary(content, build).perJob.reverse();
    // Then the types of weapon, the one in hand before the others.
    const { items, weapons } = indexContent(content);
    const inHand = new Set(build.equipment.map(({ item }) => items.get(item)?.attack?.type));
    const types = [...new Set(rows.flatMap(({ skill }) => skill.weapon ?? []))].sort(
      (a, b) => Number(inHand.has(b)) - Number(inHand.has(a)),
    );
    replace(
      list,
      jobs.map(({ job, spent, max }) => [
        (jobs.length > 1 || types.length > 0) &&
          h(
            "li",
            { class: "points-job" },
            h("h3", null, job.name),
            h("small", null, max === null ? count(spent, "point") : `${spent} of ${max} points`),
          ),
        rows.filter(({ skill }) => skill.job === job.id).map((r) => row(r, using?.get(r.skill.id))),
      ]),
      types.map((type) => {
        const own = rows.filter(({ skill }) => skill.weapon === type);
        const spent = own.reduce((sum, { level }) => sum + level, 0);
        return [
          h(
            "li",
            { class: "points-job", attrs: { "data-weapon": type } },
            h("h3", null, weapons.get(type)?.name ?? type),
            h(
              "small",
              null,
              inHand.has(type) ? `${count(spent, "point")}, in hand` : count(spent, "point"),
            ),
          ),
          own.map((r) => row(r, undefined)),
        ];
      }),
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
    inUse,
    list,
    words,
  );
  draw();
  return page;
}
