/** One party slot's build, in words: jobs, level, stats, loadout, gear with rarity colours and affixes. */
import { indexContent, type CharacterBuild, type Content } from "@dungeonsurge/content";
import {
  describeAffixEffect,
  describeAttack,
  itemFacts,
  jobName,
  skillName,
  slotName,
} from "../describe.ts";
import { h, type Child } from "../dom.ts";
import { skillTooltip } from "../skillText.ts";
import { formatNumber, titleCase } from "../text.ts";
import { buildResult } from "./editor.ts";

export function buildSummary(content: Content, build: CharacterBuild): HTMLElement {
  const index = indexContent(content);

  // The fight-ready unit, for final numbers. A broken build still shows the rest of the card.
  const result = buildResult(content, build);
  const spec = result.spec;
  const levels = spec?.skills ?? build.skills;

  const skillLine = (id: string, note?: string): HTMLElement => {
    const skill = index.skills.get(id);
    const innate = skill?.innate === true && (build.skills[id] ?? 0) === 0;
    return h(
      "li",
      // The numbers the rules core works out for this build (`skillSummary`).
      { title: spec ? skillTooltip(content, spec, id).join("\n") : (skill?.description ?? "") },
      h("span", null, skillName(content, id)),
      h(
        "span",
        { class: "muted" },
        ` ${innate ? "innate" : (levels[id] ?? 0)}${note ? ` · ${note}` : ""}`,
      ),
    );
  };

  const others = Object.keys(levels).filter(
    (id) => (levels[id] ?? 0) > 0 && !build.loadout.includes(id),
  );

  return h(
    "div",
    { class: "build" },
    h("div", { class: "build-name" }, build.name),
    h(
      "div",
      { class: "build-sub" },
      `Level ${build.level} · `,
      build.jobs.map((id, i): Child => [
        i > 0 && ", ",
        h("span", { title: index.jobs.get(id)?.signature }, jobName(content, id)),
      ]),
    ),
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
          { class: "fact", title: describeAttack(content, spec.attack) },
          h("span", { class: "muted" }, "Attack "),
          `${spec.attack.damage} (${spec.attack.stat.toUpperCase()}), range ${spec.attack.range}`,
        ),
      ),
    h("h4", null, `Loadout (${build.loadout.length} of ${content.rules.loadoutLimit})`),
    build.loadout.length > 0
      ? h(
          "ul",
          { class: "skill-list" },
          build.loadout.map((id) => skillLine(id)),
        )
      : h("p", { class: "muted" }, "No active skill equipped."),
    others.length > 0 && h("h4", null, "Passives and reactions"),
    others.length > 0 &&
      h(
        "ul",
        { class: "skill-list" },
        others.map((id) => {
          const skill = index.skills.get(id);
          const evolved = index.evolvedBy.get(id);
          const note =
            skill?.kind !== "active"
              ? skill?.kind
              : evolved && (levels[evolved.id] ?? 0) > 0
                ? `evolved into ${evolved.name}`
                : "not equipped";
          return skillLine(id, note);
        }),
      ),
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
  );
}
