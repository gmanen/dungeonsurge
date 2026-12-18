/**
 * The HTML around the action arena: the player's character with its action
 * point bar, the skill bar, small cards for everyone else. Built once and
 * updated in place every step, so nothing flickers at twenty steps a second.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  apCap,
  turnView,
  type ActionState,
  type Unit,
  type UnitId,
  type Vec,
} from "@dungeonsurge/core";
import { skillName, statusName } from "../describe.ts";
import { h, replace } from "../dom.ts";
import type { UnitLabel } from "../labels.ts";
import { payoffPreviews } from "../rules.ts";
import { formatNumber } from "../text.ts";
import { skillTarget } from "./aim.ts";
import { orderName, type Order } from "./orders.ts";
import { apSegments, castProgress, cooldownSeconds, cooldownShare, secondsText } from "./meters.ts";

type Name = (id: string) => string;

function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

function setWidth(el: HTMLElement, ratio: number): void {
  const value = `${Math.max(0, Math.min(1, ratio)) * 100}%`;
  if (el.style.width !== value) el.style.width = value;
}

/** A bar like the unit cards' ones: a fill and a text over it. */
function bar(kind: string): { element: HTMLElement; fill: HTMLElement; text: HTMLElement } {
  const fill = h("div", { class: "bar-fill" });
  const text = h("span", { class: "bar-text" });
  return { element: h("div", { class: `bar bar-${kind}` }, fill, text), fill, text };
}

function hpLevel(ratio: number): string {
  return ratio > 0.5 ? "high" : ratio > 0.25 ? "mid" : "low";
}

function updateHp(b: ReturnType<typeof bar>, unit: Unit): void {
  const ratio = unit.maxHp > 0 ? unit.hp / unit.maxHp : 0;
  setWidth(b.fill, ratio);
  b.element.className = `bar bar-hp ${hpLevel(ratio)}`;
  setText(b.text, `HP ${formatNumber(unit.hp)} / ${formatNumber(unit.maxHp)}`);
}

/** The statuses on a unit, in words with the seconds they have left. */
function statusLine(content: Content, unit: Unit): string {
  const perTurn = content.rules.action.secondsPerTurn;
  return unit.statuses
    .map((s) => `${statusName(content, s.status)} ${secondsText(s.turnsLeft * perTurn) || ""}`)
    .map((text) => text.trim())
    .join(", ");
}

/** What a unit is busy with, for its small card. */
export function doingText(
  content: Content,
  state: ActionState,
  previous: ActionState,
  unit: Unit,
  name: Name,
): string {
  if (unit.downed) return "Down";
  const body = state.bodies[unit.id];
  if (!body) return "";
  if (body.cast) {
    const what =
      body.cast.kind === "skill" && body.cast.skill
        ? skillName(content, body.cast.skill)
        : "an attack";
    const at =
      body.cast.targetUnit !== undefined && body.cast.targetUnit !== unit.id
        ? ` on ${name(body.cast.targetUnit)}`
        : "";
    return `Winding up ${what}${at}`;
  }
  if (body.dodge && body.dodge.until > state.time) return "Dodging";
  const before = previous.bodies[unit.id];
  if (before && Math.hypot(before.pos.x - body.pos.x, before.pos.y - body.pos.y) > 1e-4) {
    return "Walking";
  }
  return body.ap + 1e-9 >= unit.attack.ap ? "Ready" : "Catching breath";
}

// --- the player's character --------------------------------------------------

export function createLeaderPanel(content: Content): {
  element: HTMLElement;
  update(state: ActionState, unit: Unit | undefined, name: Name): void;
} {
  const title = h("h3", null, "You");
  const hp = bar("hp");
  const mana = bar("mana");
  const segments = h("div", { class: "ap-segments" });
  const apText = h("span", { class: "ap-text" });
  const ap = h(
    "div",
    { class: "ap-bar", title: "Action points: they refill over time." },
    segments,
    apText,
  );
  const status = h("div", { class: "leader-status muted" });
  const doing = h("div", { class: "leader-doing" });
  const element = h(
    "section",
    { class: "panel action-leader", attrs: { "data-part": "leader" } },
    title,
    hp.element,
    mana.element,
    ap,
    doing,
    status,
  );
  let shownCap = -1;

  return {
    element,
    update(state, unit, name) {
      if (!unit) return;
      setText(title, `${name(unit.id)} (you)`);
      updateHp(hp, unit);
      mana.element.hidden = unit.maxMana <= 0;
      setWidth(mana.fill, unit.maxMana > 0 ? unit.mana / unit.maxMana : 0);
      setText(mana.text, `Mana ${formatNumber(unit.mana)} / ${formatNumber(unit.maxMana)}`);

      const body = state.bodies[unit.id];
      const held = body?.ap ?? 0;
      const cap = apCap(content, unit);
      const fills = apSegments(held + (body?.apCharge ?? 0), cap);
      if (fills.length !== shownCap) {
        shownCap = fills.length;
        replace(
          segments,
          fills.map(() => h("span", { class: "ap-seg" }, h("i"))),
        );
      }
      fills.forEach((fill, i) => {
        const seg = segments.children[i] as HTMLElement;
        seg.classList.toggle("is-full", fill >= 1);
        setWidth(seg.firstElementChild as HTMLElement, fill);
      });
      ap.dataset.ap = held.toFixed(2);
      ap.dataset.cap = String(cap);
      setText(apText, `${Math.floor(held + 1e-9)} / ${cap} AP`);

      const dodgeIn = body ? body.dodgeReadyAt - state.time : 0;
      const dodge = dodgeIn > 0 ? `Dodge in ${secondsText(dodgeIn)}` : "Dodge ready";
      const cast = body?.cast;
      const casting = cast
        ? `Winding up ${cast.kind === "skill" && cast.skill ? skillName(content, cast.skill) : "an attack"} (${Math.round(castProgress(cast, state.time) * 100)}%)`
        : unit.downed
          ? "Down"
          : "";
      setText(doing, [casting, dodge].filter(Boolean).join(" · "));
      setText(status, statusLine(content, unit));
    },
  };
}

// --- the skill bar ------------------------------------------------------------

interface SlotRefs {
  element: HTMLButtonElement;
  sweep: HTMLElement;
  seconds: HTMLElement;
  skill: string | null;
}

export interface SkillBarView {
  state: ActionState;
  leader: Unit | undefined;
  /** Where the pointer is, in world units; null off the arena. */
  aim: Vec | null;
}

/** Key, name, price and cooldown of the attack and of each skill of the loadout. */
export function createSkillBar(
  content: Content,
  leader: Unit | undefined,
  /** A slot clicked; `shift` adds its order to the queue. */
  press: (slot: number | "attack", shift: boolean) => void,
): { element: HTMLElement; notice: HTMLElement; update(view: SkillBarView): void } {
  const skills = indexContent(content).skills;
  const loadout = leader?.loadout.slice(0, 5) ?? [];
  const slots: SlotRefs[] = [];

  function slotButton(key: string, label: string, cost: string, skill: string | null): SlotRefs {
    const sweep = h("span", { class: "cd-sweep" });
    const seconds = h("span", { class: "cd-seconds" });
    const element = h(
      "button",
      {
        class: "skill-slot",
        attrs: { type: "button", "data-skill": skill ?? "attack", tabindex: -1 },
        title: skill ? (skills.get(skill)?.description ?? label) : "Basic attack",
      },
      sweep,
      h("kbd", null, key),
      h("span", { class: "slot-name" }, label),
      h("span", { class: "slot-cost" }, cost),
      seconds,
      h(
        "span",
        { class: "slot-payoff", title: "Its payoff holds on the target under the pointer" },
        "◆",
      ),
    );
    return { element, sweep, seconds, skill };
  }

  const attack = slotButton("Click", "Attack", leader ? `${leader.attack.ap} AP` : "", null);
  attack.element.addEventListener("click", (e) => press("attack", e.shiftKey));
  slots.push(attack);
  loadout.forEach((id, i) => {
    const skill = skills.get(id);
    const cost = [
      skill?.cost?.ap ? `${skill.cost.ap} AP` : "",
      skill?.cost?.mana ? `${skill.cost.mana} mana` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const slot = slotButton(String(i + 1), skillName(content, id), cost || "free", id);
    slot.element.addEventListener("click", (e) => press(i, e.shiftKey));
    slots.push(slot);
  });

  const notice = h("div", { class: "action-notice", attrs: { role: "status" } });
  const element = h(
    "div",
    { class: "action-bar action-skillbar" },
    notice,
    h(
      "div",
      { class: "skill-slots" },
      slots.map((s) => s.element),
    ),
  );

  return {
    element,
    notice,
    update({ state, leader: unit, aim }) {
      if (!unit) return;
      const held = state.bodies[unit.id]?.ap ?? 0;
      // Payoffs are read like a turn's: does the setup hold where this skill would land?
      const view = unit.downed ? null : turnView(content, state, unit.id, { actionPoints: "turn" });
      for (const slot of slots) {
        const skill = slot.skill ? skills.get(slot.skill) : undefined;
        const apCost = slot.skill ? (skill?.cost?.ap ?? 0) : unit.attack.ap;
        const manaCost = skill?.cost?.mana ?? 0;
        const turns = slot.skill ? unit.cooldowns[slot.skill] : 0;
        const left = cooldownSeconds(content, turns);
        const total = cooldownSeconds(content, skill?.cooldown ?? 0);
        const share = cooldownShare(left, Math.max(total, left));
        slot.sweep.style.setProperty("--cd", `${(share * 360).toFixed(1)}deg`);
        setText(slot.seconds, secondsText(left));
        const affordable = held + 1e-9 >= apCost && unit.mana >= manaCost;
        slot.element.classList.toggle("is-cooling", left > 0);
        slot.element.classList.toggle("is-dim", !affordable || left > 0 || unit.downed);

        let pays = false;
        if (slot.skill && skill?.payoff && view && aim) {
          const target = skillTarget(content, state, unit, slot.skill, aim);
          pays = target !== null && payoffPreviews(content, view, slot.skill, target).length > 0;
        }
        slot.element.classList.toggle("pays-off", pays);
      }
    },
  };
}

// --- small cards ------------------------------------------------------------------

interface CardRefs {
  element: HTMLElement;
  hp: ReturnType<typeof bar>;
  doing: HTMLElement;
  status: HTMLElement;
  cast: HTMLElement;
}

/** Cards for a group of units (the companions, the enemies): name, HP, what they are doing. */
export function createUnitCards(
  content: Content,
  title: string,
  part: string,
): {
  element: HTMLElement;
  update(
    state: ActionState,
    previous: ActionState,
    units: readonly Unit[],
    labels: Map<string, UnitLabel>,
    name: Name,
  ): void;
} {
  const list = h("div", { class: "mini-cards" });
  const element = h(
    "section",
    { class: `panel action-group group-${part}` },
    h("h3", null, title),
    list,
  );
  const cards = new Map<UnitId, CardRefs>();

  return {
    element,
    update(state, previous, units, labels, name) {
      const ids = units.map((u) => u.id).join(",");
      if (ids !== [...cards.keys()].join(",")) {
        cards.clear();
        for (const unit of units) {
          const hp = bar("hp");
          const doing = h("span", { class: "mini-doing" });
          const cast = h("span", { class: "mini-cast" }, h("i"));
          const status = h("span", { class: "mini-status muted" });
          cards.set(unit.id, {
            element: h(
              "div",
              { class: "mini-card", attrs: { "data-unit": unit.id, "data-part": part } },
              h(
                "div",
                { class: "mini-head" },
                h("b", null, labels.get(unit.id)?.name ?? unit.name),
                doing,
              ),
              hp.element,
              cast,
              status,
            ),
            hp,
            doing,
            status,
            cast,
          });
        }
        replace(
          list,
          [...cards.values()].map((c) => c.element),
        );
        if (units.length === 0) replace(list, h("p", { class: "muted" }, "Nobody."));
      }
      for (const unit of units) {
        const card = cards.get(unit.id);
        if (!card) continue;
        card.element.classList.toggle("is-downed", unit.downed);
        updateHp(card.hp, unit);
        setText(card.doing, doingText(content, state, previous, unit, name));
        setText(card.status, statusLine(content, unit));
        const cast = state.bodies[unit.id]?.cast;
        card.cast.hidden = !cast;
        if (cast)
          setWidth(card.cast.firstElementChild as HTMLElement, castProgress(cast, state.time));
      }
    },
  };
}

// --- the action queue -------------------------------------------------------------

/** The orders waiting in the queue, in order, with a way to clear them. */
export function createQueueView(
  content: Content,
  clear: () => void,
): {
  element: HTMLElement;
  update(orders: readonly Order[], walking: boolean, paused: boolean): void;
} {
  const chips = h("span", { class: "queue-chips" });
  const button = h(
    "button",
    {
      class: "queue-clear",
      attrs: { type: "button", tabindex: -1, "data-action": "clear-queue" },
      title: "Clear the queue and the walk order (Backspace)",
      on: { click: clear },
    },
    "Clear",
  );
  const element = h(
    "div",
    { class: "action-queue", attrs: { "data-queue": "" } },
    h("span", { class: "queue-title" }, "Queue"),
    chips,
    button,
  );
  let shown = "";
  return {
    element,
    update(orders, walking, paused) {
      const names = orders.map((order) => orderName(content, order));
      if (walking) names.push("Walk");
      const key = `${names.join("|")}#${paused}`;
      if (key === shown) return;
      shown = key;
      element.dataset.count = String(orders.length);
      button.hidden = names.length === 0;
      replace(
        chips,
        names.length === 0
          ? h(
              "span",
              { class: "queue-empty muted" },
              paused
                ? "Paused: orders you give now wait here (up to 3)."
                : "Empty. Shift + order adds to it.",
            )
          : names.map((name, i) =>
              h(
                "span",
                { class: `queue-chip${name === "Walk" && i >= orders.length ? " is-walk" : ""}` },
                h("b", null, String(i + 1)),
                ` ${name}`,
              ),
            ),
      );
    },
  };
}
