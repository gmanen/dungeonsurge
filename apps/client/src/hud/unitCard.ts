/** The panel that describes one unit. Everything on it is read from the unit and the data. */
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  actionPointsPerTurn,
  effectiveMovement,
  skillSummary,
  unitResources,
  type StatusInstance,
  type TurnState,
  type Unit,
} from "@dungeonsurge/core";
import { pointPips } from "../actions.ts";
import { ruleStanding, type ComboMember } from "../comboText.ts";
import {
  attackFact,
  describeAttack,
  describeOnHit,
  jobName,
  resourceInfo,
  skillName,
} from "../describe.ts";
import { h, type Child } from "../dom.ts";
import type { UnitLabel } from "../labels.ts";
import { unitPart, type UnitPart } from "../rules.ts";
import {
  describeStatusRules,
  fallbackRule,
  reactionText,
  ruleText,
  skillTooltip,
} from "../skillText.ts";
import { andList, count, formatNumber, percent, titleCase } from "../text.ts";

export interface UnitCardOptions {
  /** The turn in progress, when this is the acting unit: shows action points and movement left. */
  turn?: TurnState | null;
  /** The most action points the acting unit has had this turn: how many pips to draw (D29). */
  turnPoints?: number;
  /**
   * The statuses on this unit that a skill of the player's loadout pays off
   * on (D28), each with the names of those skills (`exploitableStatuses`).
   */
  exploitable?: ReadonlyMap<string, readonly string[]>;
  /**
   * The player's side as its combos are read, leader first: says which of a
   * companion's rules are idle with this party (D30).
   */
  party?: readonly ComboMember[];
  /** Display name of a unit id: says who provoked a taunted unit. */
  name?(id: string): string;
  /** Display name of the player's own character: a companion's rules name it. */
  leader?: string | undefined;
  /** This unit is the leader's focus (`leaderFocus`): the card says what that means. */
  focus?: boolean;
  /** The debug switch "Control companions" is on: a companion is the player's to play. */
  controlCompanions?: boolean;
}

/** What the unit is to the player, as the card's badge says it. */
const PART_BADGES: Record<UnitPart, string> = {
  leader: "Your character",
  companion: "Companion",
  enemy: "Enemy",
};

/** What the focus marker on the arena means, wherever it is explained. */
export const FOCUS_NOTE =
  "Your character's last target. Your companions attack this enemy when they have nothing better to do.";

export function unitCard(
  content: Content,
  unit: Unit,
  label: UnitLabel,
  options: UnitCardOptions = {},
): HTMLElement {
  const index = indexContent(content);
  const elite = unit.tags.includes("elite");
  const tags = unit.tags.map((tag) =>
    index.jobs.has(tag) ? jobName(content, tag) : titleCase(tag),
  );
  // Slowed, rooted or stunned: how far the unit can really walk right now.
  const reach = unit.downed ? unit.movement : effectiveMovement(content, unit);
  const known = Object.keys(unit.skills).filter((id) => (unit.skills[id] ?? 0) > 0);
  const ofKind = (kind: string): string[] =>
    known.filter((id) => index.skills.get(id)?.kind === kind && !unit.loadout.includes(id));
  const pools = unitResources(content, unit);
  const pooled = new Set(pools.map((pool) => pool.resource));
  const part = unitPart(unit);
  // What a turn starts with, with what its statuses add or take (D29).
  const points = unit.downed ? unit.actionPoints : actionPointsPerTurn(content, unit);
  // A companion's job says what it is there for ("Melee protector").
  const duty = unit.tags.flatMap((tag) => index.jobs.get(tag)?.role ?? [])[0];
  const companion = part === "companion";

  return h(
    "div",
    {
      class: `unit-card team-${unit.team} part-${part}${unit.downed ? " is-downed" : ""}`,
      attrs: { "data-part": part },
    },
    h(
      "div",
      { class: "unit-head" },
      h(
        "span",
        { class: `chip kind-${unit.kind} part-${part}${elite ? " is-elite" : ""}` },
        label.initials,
        label.tag && h("sub", null, label.tag),
      ),
      h(
        "div",
        { class: "unit-title" },
        h(
          "div",
          { class: "unit-name" },
          label.name,
          elite && h("span", { class: "elite-star", title: "Elite" }, " ★"),
          unit.downed && h("span", { class: "muted" }, " (down)"),
        ),
        h("div", { class: "unit-sub" }, [`Level ${unit.level}`, ...tags].join(" · ")),
      ),
    ),
    h(
      "div",
      { class: `part-badge part-${part}` },
      h("b", null, PART_BADGES[part]),
      companion &&
        h(
          "span",
          null,
          ` · ${duty ? `${duty} · ` : ""}${options.controlCompanions ? "yours to play (debug)" : "played by the AI"}`,
        ),
      part === "leader" && h("span", null, " · the one you play"),
    ),
    options.focus &&
      !unit.downed &&
      h(
        "div",
        { class: "focus-note", attrs: { "data-focus": unit.id } },
        h("i", { class: "focus-mark" }),
        FOCUS_NOTE,
      ),
    bar("hp", "HP", unit.hp, unit.maxHp),
    unit.maxMana > 0 && bar("mana", "Mana", unit.mana, unit.maxMana),
    options.turn && turnRow(unit, options.turn, options.turnPoints ?? 0),
    h(
      "div",
      { class: "stat-grid" },
      content.stats.map((stat) =>
        h(
          "span",
          { class: "stat", title: `${stat.name}: ${stat.description}` },
          h("b", null, stat.id.toUpperCase()),
          ` ${formatNumber(unit.stats[stat.id] ?? 0)}`,
        ),
      ),
    ),
    h(
      "div",
      { class: "facts" },
      fact("Armor", formatNumber(unit.armor)),
      fact(
        "Move",
        reach === unit.movement
          ? formatNumber(unit.movement)
          : `${formatNumber(reach)} (of ${formatNumber(unit.movement)})`,
        "Hexes per turn, with what its statuses change.",
      ),
      fact(
        "Points",
        points === unit.actionPoints
          ? formatNumber(unit.actionPoints)
          : `${formatNumber(points)} (of ${formatNumber(unit.actionPoints)})`,
        "Action points at the start of each of its turns, with what its statuses change. Attacks and skills cost some; moving costs none.",
      ),
      fact(
        "Attack",
        `${attackFact(content, unit.attack)}`,
        `${describeAttack(content, unit.attack)}. One attack costs ${count(unit.attack.ap, "action point")}.`,
      ),
    ),
    section(
      "Statuses",
      unit.statuses.map((s) => statusPill(content, s, options)),
    ),
    section("Resources", [
      ...pools.map((pool) =>
        resourcePill(content, pool.resource, pool.value, pool.max, pool.skill),
      ),
      // A resource no passive of the unit explains: still shown.
      ...Object.entries(unit.resources)
        .filter(([id]) => !pooled.has(id))
        .map(([id, value]) => resourcePill(content, id, value, null, null)),
    ]),
    section(
      "On hit",
      unit.onHit.map((effect) =>
        h(
          "span",
          { class: "pill" },
          `${percent(effect.chance)} ${describeOnHit(content, effect.apply)}`,
        ),
      ),
    ),
    // A companion's loadout is its rules, first one first (D23): each is shown with its trigger.
    companion
      ? ruleList(content, unit, options.leader, options.party)
      : section(
          "Skills",
          unit.loadout.map((id) => skillPill(content, unit, id)),
        ),
    companion
      ? reactionList(content, unit, ofKind("reaction"), options.leader)
      : section(
          "Reactions",
          ofKind("reaction").map((id) => skillPill(content, unit, id)),
        ),
    // Always on, the innate ones of its jobs included.
    section(
      "Passives",
      ofKind("passive").map((id) => skillPill(content, unit, id)),
    ),
    section(
      companion ? "Rules left out" : "Not equipped",
      ofKind("active").map((id) => skillPill(content, unit, id)),
    ),
  );
}

/** "ready", "ready in 2", "used": where a skill is on its cooldown. */
function readiness(content: Content, unit: Unit, id: string): HTMLElement {
  const skill = indexContent(content).skills.get(id);
  const cooldown = unit.cooldowns[id] ?? 0;
  return cooldown > 0
    ? h("span", { class: "cooldown" }, skill?.kind === "reaction" ? "used" : `ready in ${cooldown}`)
    : h("span", { class: "ready" }, "ready");
}

/**
 * A companion's rules in the order it tries them, each with its trigger in
 * words and whether it is on cooldown, then what it does with none to apply.
 */
function ruleList(
  content: Content,
  unit: Unit,
  leader: string | undefined,
  party: readonly ComboMember[] | undefined,
): HTMLElement {
  const words = leader === undefined ? {} : { leader };
  const member = party?.findIndex((m) => m.spec === unit) ?? -1;
  return h(
    "div",
    { class: "card-section rules" },
    h("h4", null, "Rules, in order"),
    h(
      "ol",
      { class: "rule-list" },
      unit.loadout.map((id, i) => {
        const rule = ruleText(content, unit, id, words);
        const waiting = (unit.cooldowns[id] ?? 0) > 0;
        const cost = skillSummary(content, unit, id)?.apCost ?? 0;
        // With this party the rule can never apply: say so, and what is missing.
        const standing =
          party && member >= 0 ? ruleStanding(content, party, member, id) : undefined;
        const idle = standing?.state === "idle";
        return h(
          "li",
          {
            class: `rule${waiting ? " on-cooldown" : ""}${idle ? " is-idle" : ""}`,
            title: skillTooltip(content, unit, id).join("\n"),
            attrs: { "data-rule": id, "data-standing": standing?.state },
          },
          h("span", { class: "rule-number" }, `${i + 1}.`),
          h(
            "div",
            { class: "rule-body" },
            h(
              "div",
              { class: "rule-name" },
              h("b", null, skillName(content, id)),
              h("span", { class: "muted" }, ` ${unit.skills[id] ?? 0} · ${cost} AP · `),
              readiness(content, unit, id),
            ),
            h("div", { class: "rule-when" }, rule.when),
            idle && h("div", { class: "rule-standing is-idle" }, standing.text),
          ),
        );
      }),
      h(
        "li",
        { class: "rule otherwise" },
        h("span", { class: "rule-number" }, "–"),
        h("div", { class: "rule-body rule-when" }, fallbackRule(content, leader)),
      ),
    ),
  );
}

/** A companion's reactions: they fire on their own, so the card says when. */
function reactionList(
  content: Content,
  unit: Unit,
  ids: readonly string[],
  leader: string | undefined,
): HTMLElement | null {
  if (ids.length === 0) return null;
  return h(
    "div",
    { class: "card-section rules" },
    h("h4", null, "Reactions"),
    h(
      "ul",
      { class: "rule-list" },
      ids.map((id) =>
        h(
          "li",
          {
            class: `rule${(unit.cooldowns[id] ?? 0) > 0 ? " on-cooldown" : ""}`,
            title: skillTooltip(content, unit, id).join("\n"),
            attrs: { "data-reaction": id },
          },
          h(
            "div",
            { class: "rule-body" },
            h(
              "div",
              { class: "rule-name" },
              h("b", null, skillName(content, id)),
              h("span", { class: "muted" }, " · "),
              readiness(content, unit, id),
            ),
            h("div", { class: "rule-when" }, reactionText(content, unit, id, leader) ?? ""),
          ),
        ),
      ),
    ),
  );
}

function statusPill(content: Content, s: StatusInstance, options: UnitCardOptions): HTMLElement {
  const status = indexContent(content).statuses.get(s.status);
  const rules = describeStatusRules(content, s.status, s.potency);
  const by =
    s.flags?.includes("taunt") && s.source !== undefined
      ? ` by ${options.name?.(s.source) ?? s.source}`
      : "";
  const facts = [
    count(s.turnsLeft, "turn"),
    ...(s.charges !== undefined ? [count(s.charges, "charge")] : []),
  ];
  // A setup the player's own loadout pays off on (D28): flagged, with the skills.
  const exploiters = options.exploitable?.get(s.status) ?? [];
  return h(
    "span",
    {
      class: `pill polarity-${status?.polarity ?? "unknown"}${exploiters.length > 0 ? " is-exploitable" : ""}`,
      attrs: { "data-status": s.status, "data-exploitable": exploiters.length > 0 },
      title: [
        exploiters.length > 0
          ? `Exploitable: your ${andList([...exploiters])} ${exploiters.length === 1 ? "pays" : "pay"} off on it.`
          : "",
        status?.description ?? "",
        ...rules.map((rule) => `${titleCase(rule)}.`),
        // The engine's count: a status gained on the unit's own turn shows one more until that turn ends.
        "Turns count down at the end of each of this unit's turns.",
      ]
        .filter((line) => line !== "")
        .join("\n"),
    },
    h("i", { class: "dot", style: { background: status?.color ?? "#cccccc" } }),
    `${status?.name ?? titleCase(s.status)}${by} `,
    h("span", { class: "muted" }, facts.join(" · ")),
    exploiters.length > 0 && h("span", { class: "exploit-mark" }, " payoff"),
  );
}

/** A job resource: its name and colour from the data, and how full its pool is. */
function resourcePill(
  content: Content,
  id: string,
  value: number,
  max: number | null,
  skillId: string | null,
): HTMLElement {
  const info = resourceInfo(content, id);
  const skill = skillId === null ? undefined : indexContent(content).skills.get(skillId);
  const color = info.color ?? "";
  const dots = max !== null && max > 0 && max <= 12 ? Math.round(max) : 0;
  return h(
    "span",
    {
      class: "pill resource",
      title: info.description || skill?.description,
      style: color ? { "border-color": color } : {},
    },
    `${info.name} `,
    dots > 0 &&
      h(
        "span",
        { class: "pips" },
        Array.from({ length: dots }, (_, i) =>
          h("i", {
            class: i < value ? "pip on" : "pip",
            style: color && i < value ? { background: color, "border-color": color } : {},
          }),
        ),
      ),
    h("b", null, ` ${formatNumber(value)}`),
    max !== null && h("span", { class: "muted" }, ` / ${formatNumber(max)}`),
  );
}

function bar(kind: string, name: string, value: number, max: number): HTMLElement {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const level = kind === "hp" ? (ratio > 0.5 ? "high" : ratio > 0.25 ? "mid" : "low") : "";
  return h(
    "div",
    { class: `bar bar-${kind} ${level}`.trim(), title: name },
    h("div", { class: "bar-fill", style: { width: `${ratio * 100}%` } }),
    h("span", { class: "bar-text" }, `${name} ${formatNumber(value)} / ${formatNumber(max)}`),
  );
}

function pips(left: number, total: number): HTMLElement {
  const shown = Math.max(left, total);
  return h(
    "span",
    { class: "pips" },
    Array.from({ length: shown }, (_, i) => h("i", { class: i < left ? "pip on" : "pip" })),
  );
}

/** What is left of the acting unit's turn: its action points first (D29), then its movement. */
function turnRow(unit: Unit, turn: TurnState, turnPoints: number): HTMLElement {
  const scale = Math.max(turnPoints, turn.actionPoints);
  return h(
    "div",
    { class: "turn-row" },
    h(
      "span",
      {
        class: "turn-points",
        title:
          "Action points left this turn: attacks and skills cost some, moving costs none. What is left when the turn ends is lost.",
      },
      "Action points ",
      h(
        "span",
        { class: "pips" },
        pointPips(turn.actionPoints, scale).map((pip) =>
          h("i", { class: pip === "spent" ? "pip" : "pip on" }),
        ),
      ),
      h("b", null, ` ${turn.actionPoints}`),
      h("span", { class: "muted" }, ` / ${scale}`),
    ),
    h(
      "span",
      { title: "Hexes this unit can still walk this turn" },
      "Movement ",
      pips(turn.movementLeft, unit.movement),
      ` ${turn.movementLeft}`,
    ),
  );
}

function fact(name: string, value: string, title?: string): HTMLElement {
  return h("span", { class: "fact", title }, h("span", { class: "muted" }, `${name} `), value);
}

function section(title: string, items: Child[]): HTMLElement | null {
  if (items.length === 0) return null;
  return h(
    "div",
    { class: "card-section" },
    h("h4", null, title),
    h("div", { class: "pills" }, items),
  );
}

/** A skill the unit knows. Its tooltip has the numbers the rules core works out for this unit. */
function skillPill(content: Content, unit: Unit, id: string): HTMLElement {
  const skill = indexContent(content).skills.get(id);
  const cooldown = unit.cooldowns[id] ?? 0;
  const innate = skill?.innate === true && skill.job !== undefined && unit.tags.includes(skill.job);
  return h(
    "span",
    {
      class: `pill skill kind-${skill?.kind ?? "unknown"}${cooldown > 0 ? " on-cooldown" : ""}`,
      title: skillTooltip(content, unit, id).join("\n"),
    },
    skillName(content, id),
    innate
      ? h("span", { class: "muted" }, " innate")
      : h("span", { class: "muted" }, ` ${unit.skills[id] ?? 0}`),
    skill?.kind === "reaction" && cooldown <= 0 && h("span", { class: "ready" }, " · ready"),
    cooldown > 0 &&
      h(
        "span",
        { class: "cooldown" },
        skill?.kind === "reaction" ? " · used" : ` · ready in ${cooldown}`,
      ),
  );
}
