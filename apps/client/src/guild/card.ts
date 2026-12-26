/**
 * The adventurer card: who somebody is and what they can do, on the guild's
 * paper. It is handed over at the desk and looked at again wherever the game
 * tells of the player's character, so it draws any build, not only a new one.
 */
import { indexContent, type CharacterBuild, type Content } from "@dungeonsurge/content";
import { attackFact, jobName, skillName } from "../describe.ts";
import { h } from "../dom.ts";
import { drawShapes, drawSymbol, skillSymbol } from "../fight/symbols.ts";
import { buildResult } from "../setup/editor.ts";
import { formatNumber } from "../text.ts";
import { itemFace } from "../things.ts";

/** The guild's star: eight points, every other one shorter. */
const STAR = `M${Array.from({ length: 16 }, (_, i) => {
  const far = i % 2 ? 8 : i % 4 ? 15 : 23;
  const a = (i / 16) * Math.PI * 2;
  return `${(24 + Math.sin(a) * far).toFixed(2)} ${(24 - Math.cos(a) * far).toFixed(2)}`;
}).join("L")}Z`;

export const guildStar = (): SVGSVGElement => drawShapes({ paths: [STAR] });

/** What is printed on the card of somebody: found here, so that it can be tested without a page. */
export function cardFacts(
  content: Content,
  build: CharacterBuild,
): {
  job: string;
  rank: string;
  stats: Array<{ id: string; name: string; about: string; value: string }>;
  facts: Array<{ name: string; value: string }>;
  skills: Array<{ id: string; name: string; level: number }>;
} {
  const { spec } = buildResult(content, build);
  const index = indexContent(content);
  const levels = spec?.skills ?? build.skills;
  // Those of the loadout first, in its order; then all else that was learned.
  const known = [
    ...build.loadout,
    ...Object.keys(levels).filter((id) => !build.loadout.includes(id)),
  ].filter((id) => index.skills.has(id));
  return {
    job: jobName(content, build.jobs.at(-1) ?? ""),
    rank: build.rank ?? content.registration.rank,
    stats: content.stats.map(({ id, name, description }) => ({
      id: id.toUpperCase(),
      name,
      about: description,
      value: spec ? formatNumber(spec.stats[id] ?? 0) : "–",
    })),
    facts: spec
      ? [
          { name: "Health", value: String(spec.maxHp) },
          { name: "Attack", value: attackFact(content, spec.attack) },
          { name: "Armor", value: formatNumber(spec.armor) },
          { name: "Speed", value: formatNumber(spec.speed) },
        ]
      : [],
    skills: known.map((id) => ({ id, name: skillName(content, id), level: levels[id] ?? 1 })),
  };
}

export interface CardOptions {
  /** Their picture. */
  face?: Node | null;
  /** Who signs for the guild. */
  signed?: string;
}

export function adventurerCard(
  content: Content,
  build: CharacterBuild,
  { face, signed = content.registration.clerk.name }: CardOptions = {},
): HTMLElement {
  const { job, rank, stats, facts, skills } = cardFacts(content, build);
  const index = indexContent(content);
  return h(
    "article",
    { class: "guild-card", attrs: { "aria-label": `Adventurer card of ${build.name}` } },
    h(
      "header",
      { class: "pass-head" },
      h("span", { class: "pass-star" }, guildStar()),
      h("span", { class: "pass-guild" }, "Adventurers' Guild"),
      h("span", { class: "pass-kind" }, "Adventurer card"),
    ),
    h("div", { class: "pass-face" }, face),
    h(
      "div",
      { class: "pass-who" },
      h("h2", { class: "pass-name" }, build.name),
      h("p", { class: "pass-job" }, `${job} · Level ${build.level}`),
      h(
        "div",
        { class: "pass-stats" },
        stats.map((stat) =>
          h(
            "span",
            { title: `${stat.name}: ${stat.about}` },
            h("small", null, stat.id),
            h("b", null, stat.value),
          ),
        ),
      ),
    ),
    h(
      "div",
      { class: "pass-rank", attrs: { "aria-label": `Rank ${rank}` } },
      h("small", null, "Rank"),
      h("b", null, rank),
    ),
    h(
      "dl",
      { class: "pass-facts" },
      facts.map(({ name, value }) => h("div", null, h("dt", null, name), h("dd", null, value))),
    ),
    h(
      "section",
      { class: "pass-skills" },
      h("h3", null, "Skills"),
      h(
        "ul",
        null,
        skills.map(({ id, name, level }) => {
          const skill = index.skills.get(id)!;
          return h(
            "li",
            { title: skill.description },
            h("span", { class: "pass-symbol" }, drawSymbol(skillSymbol(skill))),
            h("span", null, name),
            h("small", null, String(level)),
          );
        }),
      ),
    ),
    h(
      "section",
      { class: "pass-gear" },
      h("h3", null, "Gear"),
      h(
        "ul",
        null,
        build.equipment.map((worn) =>
          h(
            "li",
            null,
            itemFace(content, worn),
            h("span", null, index.items.get(worn.item)?.name ?? worn.item),
          ),
        ),
      ),
    ),
    h(
      "footer",
      { class: "pass-foot" },
      h("span", null, "Entered in the register by"),
      h("span", { class: "pass-signed" }, signed),
      h("span", { class: "pass-stamp" }, guildStar()),
    ),
  );
}
