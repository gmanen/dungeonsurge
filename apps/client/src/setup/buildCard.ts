/**
 * One build of the party in words: jobs, level, stats, skills, gear with
 * rarity colours and affixes. The player's character lists its loadout; a
 * companion lists its rules in the order it tries them (every active skill it
 * has learned, D30), each with its trigger and its action written out (D23)
 * and whether it is live or idle with the party at hand.
 */
import {
  buildHolder,
  indexContent,
  type CharacterBuild,
  type Content,
} from "@dungeonsurge/content";
import { skillSummary } from "@dungeonsurge/core";
import { ruleStanding, type ComboMember } from "../comboText.ts";
import {
  attackFact,
  describeAffixEffect,
  describeAttack,
  itemFacts,
  jobName,
  skillName,
  slotName,
} from "../describe.ts";
import { h, type Child } from "../dom.ts";
import { fallbackRule, reactionText, ruleText, skillTooltip } from "../skillText.ts";
import { formatNumber, titleCase } from "../text.ts";
import { buildResult } from "./editor.ts";

export interface BuildSummaryOptions {
  /** Lay the card out in columns: for the one wide card of the player's character. */
  wide?: boolean;
  /**
   * The party the build fights in, as its combos are read, and the build's
   * place in it: a companion's rules then say whether they are live or idle.
   */
  party?: { members: readonly ComboMember[]; member: number };
}

export function buildSummary(
  content: Content,
  build: CharacterBuild,
  options: BuildSummaryOptions = {},
): HTMLElement {
  const index = indexContent(content);
  const companion = buildHolder(content, build) === "companion";
  const job = index.jobs.get(build.jobs[0] ?? "");

  // The fight-ready unit, for final numbers. A broken build still shows the rest of the card.
  const result = buildResult(content, build);
  const spec = result.spec;
  const levels = spec?.skills ?? build.skills;

  /** "3 AP" for an active skill: what one use costs (D29). */
  const price = (id: string): string => {
    const cost = spec ? (skillSummary(content, spec, id)?.apCost ?? 0) : 0;
    return cost > 0 ? `${cost} AP` : "";
  };

  const skillLine = (id: string, note?: string): HTMLElement => {
    const skill = index.skills.get(id);
    const innate = skill?.innate === true && (build.skills[id] ?? 0) === 0;
    const notes = [note ?? price(id)].filter((text) => text !== "");
    return h(
      "li",
      // The numbers the rules core works out for this build (`skillSummary`).
      { title: spec ? skillTooltip(content, spec, id).join("\n") : (skill?.description ?? "") },
      h("span", null, skillName(content, id)),
      h(
        "span",
        { class: "muted" },
        ` ${innate ? "innate" : (levels[id] ?? 0)}${notes.length > 0 ? ` · ${notes.join(" · ")}` : ""}`,
      ),
    );
  };

  /** One rule of a companion: its place, its name, when it applies and what it then does. */
  const ruleLine = (id: string, position: number): HTMLElement => {
    const rule = spec ? ruleText(content, spec, id) : null;
    const party = options.party;
    const standing =
      party && party.member >= 0 ? ruleStanding(content, party.members, party.member, id) : null;
    const cost = price(id);
    return h(
      "li",
      {
        class: `rule${standing?.state === "idle" ? " is-idle" : ""}`,
        attrs: { "data-rule": id, "data-standing": standing?.state },
      },
      h("span", { class: "rule-number" }, `${position + 1}.`),
      h(
        "div",
        { class: "rule-body" },
        h(
          "div",
          { class: "rule-name" },
          h("b", null, skillName(content, id)),
          h("span", { class: "muted" }, ` ${levels[id] ?? 0}${cost ? ` · ${cost}` : ""}`),
          standing &&
            h(
              "span",
              { class: `standing-badge is-${standing.state}`, title: standing.text },
              standing.state,
            ),
        ),
        rule
          ? [
              h("div", { class: "rule-when" }, rule.when),
              rule.then.length > 0 && h("div", { class: "rule-then" }, rule.then.join(" ")),
            ]
          : h("div", { class: "rule-when" }, index.skills.get(id)?.description ?? ""),
        standing?.state === "idle" && h("div", { class: "rule-standing is-idle" }, standing.text),
      ),
    );
  };

  // What the build fights with: its loadout, or for a companion every active skill it has learned (D30).
  const fought = companion && spec ? spec.loadout : build.loadout;
  const others = Object.keys(levels).filter((id) => (levels[id] ?? 0) > 0 && !fought.includes(id));
  const kindOf = (id: string): string | undefined => index.skills.get(id)?.kind;
  const reactions = companion ? others.filter((id) => kindOf(id) === "reaction") : [];
  const rest = others.filter((id) => !reactions.includes(id));
  const otherLine = (id: string): HTMLElement => {
    const skill = index.skills.get(id);
    const evolved = index.evolvedBy.get(id);
    const note =
      skill?.kind !== "active"
        ? skill?.kind
        : evolved && (levels[evolved.id] ?? 0) > 0
          ? `evolved into ${evolved.name}`
          : companion
            ? "not a rule"
            : "not equipped";
    return skillLine(id, note);
  };

  const identity: Child = [
    h("div", { class: "build-name" }, build.name),
    h(
      "div",
      { class: "build-sub" },
      `Level ${build.level} · `,
      build.jobs.map((id, i): Child => [
        i > 0 && ", ",
        h("span", { title: index.jobs.get(id)?.signature }, jobName(content, id)),
      ]),
      companion && job?.role !== undefined && ` · ${job.role}`,
    ),
    // A companion job is one mechanic: say it where the companion is chosen.
    companion && job && h("p", { class: "build-signature" }, job.signature),
    build.description && h("p", { class: "build-pitch" }, build.description),
    spec &&
      h(
        "div",
        { class: "stat-grid" },
        content.stats.map((stat) =>
          h(
            "span",
            { class: "stat", title: `${stat.name}: ${stat.description}` },
            h("b", null, stat.id.toUpperCase()),
            ` ${formatNumber(spec.stats[stat.id] ?? 0)}`,
          ),
        ),
      ),
    spec &&
      h(
        "div",
        { class: "facts" },
        h("span", { class: "fact" }, h("span", { class: "muted" }, "HP "), result.hp),
        result.mana > 0 &&
          h("span", { class: "fact" }, h("span", { class: "muted" }, "Mana "), result.mana),
        h("span", { class: "fact" }, h("span", { class: "muted" }, "Move "), result.movement),
        h(
          "span",
          { class: "fact" },
          h("span", { class: "muted" }, "Armor "),
          formatNumber(spec.armor),
        ),
        h(
          "span",
          {
            class: "fact",
            title: "Action points per turn: attacks and skills cost some, moving costs none",
          },
          h("span", { class: "muted" }, "Points "),
          result.actionPoints,
        ),
        h(
          "span",
          { class: "fact", title: describeAttack(content, spec.attack) },
          h("span", { class: "muted" }, "Attack "),
          attackFact(content, spec.attack),
        ),
      ),
  ];

  const skills: Child = companion
    ? [
        h("h4", null, `Rules, in order (${fought.length})`),
        h(
          "ol",
          { class: "rule-list" },
          fought.map(ruleLine),
          h(
            "li",
            { class: "rule otherwise" },
            h("span", { class: "rule-number" }, "–"),
            h("div", { class: "rule-body rule-when" }, fallbackRule(content)),
          ),
        ),
        reactions.length > 0 && h("h4", null, "Reactions"),
        reactions.length > 0 &&
          h(
            "ul",
            { class: "rule-list" },
            reactions.map((id) =>
              h(
                "li",
                { class: "rule", attrs: { "data-reaction": id } },
                h(
                  "div",
                  { class: "rule-body" },
                  h("div", { class: "rule-name" }, h("b", null, skillName(content, id))),
                  h(
                    "div",
                    { class: "rule-when" },
                    (spec && reactionText(content, spec, id)) ??
                      index.skills.get(id)?.description ??
                      "",
                  ),
                ),
              ),
            ),
          ),
        rest.length > 0 && h("h4", null, "Passives"),
        rest.length > 0 && h("ul", { class: "skill-list" }, rest.map(otherLine)),
      ]
    : [
        h("h4", null, `Loadout (${build.loadout.length} of ${content.rules.loadoutLimit})`),
        build.loadout.length > 0
          ? h(
              "ul",
              { class: "skill-list" },
              build.loadout.map((id) => skillLine(id)),
            )
          : h("p", { class: "muted" }, "No active skill equipped."),
        rest.length > 0 && h("h4", null, "Passives and reactions"),
        rest.length > 0 && h("ul", { class: "skill-list" }, rest.map(otherLine)),
      ];

  const gear: Child = [
    h("h4", null, "Gear"),
    build.equipment.length > 0
      ? h(
          "ul",
          { class: "gear-list" },
          build.equipment.map((instance) => {
            const item = index.items.get(instance.item);
            const rarity = index.rarities.get(instance.rarity);
            const slots = (item?.occupies ?? []).map((id) => slotName(content, id));
            const facts = item ? itemFacts(content, item) : [];
            return h(
              "li",
              {
                title: [
                  `${rarity?.name ?? titleCase(instance.rarity)} · ${slots.join(" + ")}`,
                  ...facts,
                ].join("\n"),
              },
              h(
                "span",
                { class: "item-name", style: { color: rarity?.color ?? "#ffffff" } },
                item?.name ?? titleCase(instance.item),
              ),
              h("span", { class: "muted" }, ` ${rarity?.name ?? titleCase(instance.rarity)}`),
              instance.affixes.map((id) => {
                const affix = index.affixes.get(id);
                return h(
                  "div",
                  { class: "affix" },
                  h("span", { class: "affix-name" }, affix?.name ?? titleCase(id)),
                  affix &&
                    h(
                      "span",
                      { class: "muted" },
                      `: ${affix.effects.map((e) => describeAffixEffect(content, e)).join(", ")}`,
                    ),
                );
              }),
            );
          }),
        )
      : h("p", { class: "muted" }, "No gear: fights unarmed."),
  ];

  return h(
    "div",
    {
      class: ["build", options.wide && "is-wide", companion && "is-companion"]
        .filter(Boolean)
        .join(" "),
    },
    h("div", { class: "build-part build-identity" }, identity),
    h("div", { class: "build-part build-skills" }, skills),
    h("div", { class: "build-part build-gear" }, gear),
  );
}
