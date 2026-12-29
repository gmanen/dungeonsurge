/**
 * One build of the party: a face, a name, the skills it fights with as their
 * symbols and what it wears. Every number, skill rule and affix is under that,
 * unfolded on demand. The player's character shows its loadout; a companion
 * every active skill it has learned (D30), each with when it uses it and what
 * it does.
 */
import {
  buildHolder,
  companionLike,
  indexContent,
  type CharacterBuild,
  type Content,
} from "@dungeonsurge/content";
import { moveOf, reachOf, type UnitSpec } from "@dungeonsurge/core";
import {
  attackFact,
  describeAffixEffect,
  describeAttack,
  hexes,
  itemFacts,
  jobName,
  skillName,
  slotName,
} from "../describe.ts";
import { h, type Child } from "../dom.ts";
import { drawSymbol, skillSymbol } from "../fight/symbols.ts";
import { cooldownText, skillFacts, skillTooltip, useText } from "../skillText.ts";
import { formatNumber, titleCase } from "../text.ts";
import { buildResult } from "./editor.ts";

/** What a build comes to in a fight: its stats, then health, speed, armor and plain attack. */
export function fightFacts(content: Content, spec: UnitSpec): Child {
  const fact = (name: string, value: string | number, title?: string): HTMLElement =>
    h("span", { class: "fact", title }, h("span", { class: "muted" }, `${name} `), value);
  const blows = spec.role === "companion" ? [spec.strike] : spec.chain;
  const reach = Math.max(...blows.map((id) => reachOf(moveOf(content, spec, id))));
  return [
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
    h(
      "div",
      { class: "facts" },
      fact("Health", spec.maxHp),
      fact("Speed", formatNumber(spec.speed), `Walks ${hexes(spec.speed)} a second`),
      fact("Armor", formatNumber(spec.armor)),
      fact(
        "Attack",
        attackFact(content, spec.attack),
        `Plain attack, set by the weapon: ${describeAttack(content, spec.attack)}`,
      ),
      fact("Reach", formatNumber(reach), `The plain attack reaches ${hexes(reach)}`),
    ),
  ];
}

/** How a companion behaves, in a line. One built by hand behaves like the first of its job in the data. */
function companionAbout(content: Content, build: CharacterBuild): string | undefined {
  const like = companionLike(content, build.id, build.jobs);
  // What is special about somebody is theirs alone.
  const special = like?.id === build.id ? like.special?.about : undefined;
  return [like?.about, special].filter(Boolean).join(" ") || undefined;
}

export function buildSummary(
  content: Content,
  build: CharacterBuild,
  options: {
    /** Laid out in columns, for the one wide card of the player's character. */
    wide?: boolean;
    /** Their portrait. */
    face?: Node | undefined;
    /** The numbers are unfolded; told when they are opened or closed. */
    open?: boolean;
    onOpen?(open: boolean): void;
  } = {},
): HTMLElement {
  const index = indexContent(content);
  const companion = buildHolder(content, build) === "companion";
  const job = index.jobs.get(build.jobs[0] ?? "");

  // The fight-ready unit, for final numbers. A broken build still shows the rest of the card.
  const { spec } = buildResult(content, build);
  const levels = spec?.skills ?? build.skills;

  const skillLine = (id: string, note?: string): HTMLElement => {
    const skill = index.skills.get(id);
    const innate = skill?.innate === true && (build.skills[id] ?? 0) === 0;
    return h(
      "li",
      { title: spec ? skillTooltip(content, spec, id).join("\n") : (skill?.description ?? "") },
      h("span", null, skillName(content, id)),
      h(
        "span",
        { class: "muted" },
        ` ${innate ? "innate" : (levels[id] ?? 0)}${note ? ` · ${note}` : ""}`,
      ),
    );
  };

  /** A skill of a companion: its name, when it uses it and what it then does. */
  const companionSkill = (id: string): HTMLElement => {
    const skill = index.skills.get(id);
    return h(
      "li",
      { class: "rule", title: skill?.description, attrs: { "data-rule": id } },
      h(
        "div",
        { class: "rule-body" },
        h(
          "div",
          { class: "rule-name" },
          h("b", null, skillName(content, id)),
          h("span", { class: "muted" }, ` ${levels[id] ?? 0}`),
        ),
        h("div", { class: "rule-when" }, skill && useText(content, skill)),
        h("div", { class: "rule-then" }, skillFacts(content, { skills: levels }, id).join(" ")),
      ),
    );
  };

  // What the build fights with: its loadout, or for a companion every active skill it has learned (D30).
  const fought = companion && spec ? spec.loadout : build.loadout;
  const rest = Object.keys(levels).filter((id) => (levels[id] ?? 0) > 0 && !fought.includes(id));
  const otherLine = (id: string): HTMLElement => {
    const skill = index.skills.get(id);
    const evolved = index.evolvedBy.get(id);
    const note =
      skill?.kind !== "active"
        ? skill?.kind
        : evolved && (levels[evolved.id] ?? 0) > 0
          ? `evolved into ${evolved.name}`
          : "not equipped";
    return skillLine(id, note);
  };

  const pitch = companion ? companionAbout(content, build) : build.description;
  const identity: Child = [
    options.face,
    h(
      "div",
      { class: "build-who" },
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
    ),
  ];

  /** What it fights with, as the fight shows it. */
  const tray = h(
    "ul",
    { class: "skill-tray", attrs: { "aria-hidden": "true" } },
    fought.map((id) => {
      const skill = index.skills.get(id);
      return h(
        "li",
        { title: spec ? skillTooltip(content, spec, id).join("\n") : skill?.description },
        h("span", { class: "slot-face" }, skill && drawSymbol(skillSymbol(skill, content))),
        h("span", null, skillName(content, id)),
      );
    }),
  );

  const worn = h(
    "p",
    { class: "build-worn" },
    build.equipment.length === 0
      ? "No gear: fights unarmed."
      : build.equipment.map((instance, i): Child => [
          i > 0 && ", ",
          h(
            "span",
            { style: { color: index.rarities.get(instance.rarity)?.color ?? "" } },
            index.items.get(instance.item)?.name ?? titleCase(instance.item),
          ),
        ]),
  );

  const skills: Child = companion
    ? [
        h("h4", null, `Skills (${fought.length})`),
        fought.length > 0
          ? h("ul", { class: "rule-list" }, fought.map(companionSkill))
          : h("p", { class: "muted" }, "No active skill learned."),
        rest.length > 0 && h("h4", null, "Passives"),
        rest.length > 0 && h("ul", { class: "skill-list" }, rest.map(otherLine)),
      ]
    : [
        h("h4", null, `Loadout (${build.loadout.length} of ${content.rules.loadoutLimit})`),
        build.loadout.length > 0
          ? h(
              "ul",
              { class: "skill-list" },
              build.loadout.map((id) =>
                skillLine(id, cooldownText(content, { skills: levels }, id)),
              ),
            )
          : h("p", { class: "muted" }, "No active skill equipped."),
        rest.length > 0 && h("h4", null, "Passives and other skills"),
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
    h("div", { class: "build-identity" }, identity),
    pitch !== undefined && h("p", { class: "build-pitch" }, pitch),
    tray,
    worn,
    h(
      "details",
      {
        class: "build-numbers",
        attrs: { open: options.open === true },
        on: {
          toggle: (e) => options.onOpen?.((e.currentTarget as HTMLDetailsElement).open),
        },
      },
      h("summary", null, "Skills, gear and numbers"),
      h(
        "div",
        { class: "build-parts" },
        h(
          "div",
          { class: "build-part" },
          h("h4", null, "In a fight"),
          // A companion job is one mechanic.
          companion && job && h("p", { class: "build-signature" }, job.signature),
          spec && fightFacts(content, spec),
        ),
        h("div", { class: "build-part build-skills" }, skills),
        h("div", { class: "build-part build-gear" }, gear),
      ),
    ),
  );
}
