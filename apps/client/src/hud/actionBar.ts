/**
 * The action points of the unit whose turn it is, then Attack, the loadout
 * skills and End turn, each with its price and with why a disabled one is
 * disabled.
 */
import type { Content } from "@dungeonsurge/content";
import {
  actionBar,
  buttonForKey,
  pointPips,
  type ActionBar,
  type ActionButton,
} from "../actions.ts";
import { h, keyed, replace } from "../dom.ts";
import type { Fight } from "../fight/controller.ts";
import type { FightSnapshot } from "../fight/state.ts";
import { unitPart } from "../rules.ts";
import { actionPoints, count } from "../text.ts";

/** Above this many, the points are a number only: a row of pips would not fit. */
const MAX_PIPS = 12;

/** The action points on screen: whose they are, how many are left, out of how many. */
interface Meter {
  unit: string;
  name: string;
  part: string;
  left: number;
  scale: number;
  /** They belong to the unit the buttons are for, and it can use them now. */
  own: boolean;
}

export function createActionBar(
  content: Content,
  fight: Fight,
): {
  element: HTMLElement;
  /** Redraws the bar and returns what it shows. `name` gives a unit's display name. */
  update(snapshot: FightSnapshot, interactive: boolean, name?: (id: string) => string): ActionBar;
  /** Presses the button a shortcut stands for. False when it means nothing here. */
  pressKey(shortcut: string): boolean;
} {
  const tips = `Click a blue hex to move · click an enemy in reach to attack · A attack · 1-${content.rules.loadoutLimit} skills · Space end turn · Esc cancel`;
  const detail = h("div", { class: "action-detail" });
  const points = h("div", { class: "points-meter", attrs: { role: "status" } });
  const buttons = h("div", { class: "action-buttons" });
  const element = h(
    "div",
    { class: "action-bar" },
    detail,
    h("div", { class: "action-row" }, points, buttons),
  );
  const whenChanged = keyed();
  const whenDetailChanged = keyed();
  const whenPointsChanged = keyed();
  let bar: ActionBar = { unit: null, interactive: false, buttons: [] };
  let meter: Meter | null = null;
  /** The button under the pointer or with keyboard focus. */
  let peeked: string | null = null;

  /** The button the detail line and the points are about: looked at, or being aimed. */
  const shownButton = (): ActionButton | null =>
    bar.buttons.find((b) => b.id === peeked) ?? bar.buttons.find((b) => b.active) ?? null;

  /**
   * The points of the acting unit (D29): one pip each, the spent ones hollow,
   * and the ones the action looked at would spend marked.
   */
  function renderPoints(): void {
    const shown = shownButton();
    const cost = meter?.own && bar.interactive ? (shown?.cost ?? 0) : 0;
    whenPointsChanged(JSON.stringify([meter, cost]), () => {
      points.className = `points-meter${meter ? ` part-${meter.part}` : " is-empty"}${meter?.own ? " is-own" : ""}`;
      if (!meter) {
        delete points.dataset.points;
        delete points.dataset.scale;
        delete points.dataset.unit;
        points.title = "";
        replace(points, h("span", { class: "points-label" }, "Action points"));
        return;
      }
      points.dataset.points = String(meter.left);
      points.dataset.scale = String(meter.scale);
      points.dataset.unit = meter.unit;
      points.title = [
        `${meter.name} has ${actionPoints(meter.left)} left this turn.`,
        "Attacks and skills cost action points; moving costs none. What is left when the turn ends is lost.",
      ].join("\n");
      const pips = pointPips(meter.left, meter.scale, cost);
      const lacking = pips.includes("lacking");
      replace(
        points,
        // The price looked at sits in the heading: the row of pips keeps its width.
        h(
          "span",
          { class: "points-head" },
          h(
            "span",
            { class: "points-label" },
            h("b", { class: "points-whose" }, meter.name),
            " · action points",
          ),
          cost > 0 &&
            h(
              "span",
              { class: `points-cost${lacking ? " is-short" : ""}` },
              lacking ? `needs ${cost}` : `−${cost}`,
            ),
        ),
        h(
          "span",
          { class: "points-row" },
          pips.length <= MAX_PIPS &&
            h(
              "span",
              { class: "points" },
              pips.map((pip) => h("i", { class: `point is-${pip}` })),
            ),
          h(
            "span",
            { class: `points-number${lacking ? " is-short" : ""}` },
            h("b", null, String(meter.left)),
            ` / ${meter.scale}`,
          ),
        ),
      );
    });
  }

  function press(button: ActionButton): void {
    if (button.kind === "attack") fight.chooseAttack();
    else if (button.kind === "end") fight.endTurn();
    else fight.chooseSkill(button.id);
  }

  function renderDetail(): void {
    const shown = shownButton();
    whenDetailChanged(JSON.stringify([shown, bar.interactive]), () => {
      if (!shown) {
        replace(detail, h("span", { class: "muted" }, tips));
        return;
      }
      replace(
        detail,
        h("b", null, shown.name),
        " ",
        shown.description,
        shown.details.length > 0 && h("span", { class: "muted" }, ` ${shown.details.join(" ")}`),
        shown.blocker !== null && h("span", { class: "blocker" }, ` ${shown.blocker}`),
        shown.blocker === null &&
          shown.noTarget &&
          h("span", { class: "blocker soft" }, " Nothing in reach to aim at right now."),
      );
    });
  }

  function peek(id: string | null): void {
    peeked = id;
    renderDetail();
    renderPoints();
  }

  function renderButton(button: ActionButton): HTMLElement {
    const disabled = !bar.interactive || button.blocker !== null;
    return h(
      "button",
      {
        class: [
          "action",
          `action-${button.kind}`,
          button.active && "is-active",
          button.suggested && "is-suggested",
          disabled && "is-disabled",
          !disabled && button.noTarget && "no-target",
          bar.interactive && button.short && "is-short",
          !disabled && button.paysOff && "pays-off",
        ]
          .filter(Boolean)
          .join(" "),
        title: button.blocker ?? [button.description, ...button.details].join("\n"),
        attrs: {
          type: "button",
          "data-action": button.id,
          "data-cost": button.cost ?? undefined,
          "aria-disabled": disabled ? "true" : undefined,
        },
        on: {
          click: () => press(button),
          mouseenter: () => peek(button.id),
          mouseleave: () => peek(null),
          focus: () => peek(button.id),
          blur: () => peek(null),
        },
      },
      button.key && h("kbd", null, button.key),
      h("span", { class: "action-name" }, button.name),
      h("span", { class: "action-meta" }, button.meta.join(" · ")),
      button.cost !== null &&
        h(
          "span",
          { class: "action-cost", title: `Costs ${actionPoints(button.cost)}` },
          h("b", null, String(button.cost)),
          h("small", null, "AP"),
        ),
      !disabled &&
        button.paysOff &&
        h(
          "span",
          { class: "action-payoff", title: "A target in reach carries the setup this pays off on" },
          "payoff",
        ),
      button.cooldownLeft > 0 &&
        h(
          "span",
          { class: "action-cooldown", title: `Ready in ${count(button.cooldownLeft, "turn")}` },
          String(button.cooldownLeft),
        ),
    );
  }

  return {
    element,
    update(snapshot, interactive, name = (id) => id) {
      bar = actionBar(content, {
        state: snapshot.state,
        view: snapshot.view,
        mode: snapshot.mode,
        interactive,
        controlCompanions: snapshot.controlCompanions,
      });
      // The points follow the fight as drawn, one event at a time.
      const turn = snapshot.view.winner === null ? snapshot.view.turn : null;
      const acting = turn ? snapshot.view.units[turn.unit] : undefined;
      meter =
        turn && acting
          ? {
              unit: acting.id,
              name: name(acting.id),
              part: unitPart(acting),
              left: turn.actionPoints,
              scale: Math.max(snapshot.turnPoints, turn.actionPoints),
              own: bar.unit === acting.id,
            }
          : null;
      whenChanged(JSON.stringify(bar), () => {
        element.classList.toggle("is-waiting", !bar.interactive);
        replace(buttons, bar.buttons.map(renderButton));
        if (!bar.buttons.some((b) => b.id === peeked)) peeked = null;
      });
      renderDetail();
      renderPoints();
      return bar;
    },
    pressKey(shortcut) {
      const button = buttonForKey(bar, shortcut);
      if (!button) return false;
      press(button);
      return true;
    },
  };
}
