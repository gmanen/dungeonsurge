/** Attack, the loadout skills and End turn, with why a disabled one is disabled. */
import type { Content } from "@dungeonsurge/content";
import { actionBar, buttonForKey, type ActionBar, type ActionButton } from "../actions.ts";
import { h, keyed, replace } from "../dom.ts";
import type { Fight } from "../fight/controller.ts";
import type { FightSnapshot } from "../fight/state.ts";
import { count } from "../text.ts";

export function createActionBar(
  content: Content,
  fight: Fight,
): {
  element: HTMLElement;
  /** Redraws the bar and returns what it shows. */
  update(snapshot: FightSnapshot, interactive: boolean): ActionBar;
  /** Presses the button a shortcut stands for. False when it means nothing here. */
  pressKey(shortcut: string): boolean;
} {
  const tips = `Click a blue hex to move · click an enemy in reach to attack · A attack · 1-${content.rules.loadoutLimit} skills · Space end turn · Esc cancel`;
  const detail = h("div", { class: "action-detail" });
  const buttons = h("div", { class: "action-buttons" });
  const element = h("div", { class: "action-bar" }, detail, buttons);
  const whenChanged = keyed();
  const whenDetailChanged = keyed();
  let bar: ActionBar = { unit: null, interactive: false, buttons: [] };
  /** The button under the pointer or with keyboard focus. */
  let peeked: string | null = null;

  function press(button: ActionButton): void {
    if (button.kind === "attack") fight.chooseAttack();
    else if (button.kind === "end") fight.endTurn();
    else fight.chooseSkill(button.id);
  }

  function renderDetail(): void {
    const shown =
      bar.buttons.find((b) => b.id === peeked) ?? bar.buttons.find((b) => b.active) ?? null;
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
        ]
          .filter(Boolean)
          .join(" "),
        title: button.blocker ?? [button.description, ...button.details].join("\n"),
        attrs: {
          type: "button",
          "data-action": button.id,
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
    update(snapshot, interactive) {
      bar = actionBar(content, {
        state: snapshot.state,
        view: snapshot.view,
        mode: snapshot.mode,
        interactive,
        controlCompanions: snapshot.controlCompanions,
      });
      whenChanged(JSON.stringify(bar), () => {
        element.classList.toggle("is-waiting", !bar.interactive);
        replace(buttons, bar.buttons.map(renderButton));
        if (!bar.buttons.some((b) => b.id === peeked)) peeked = null;
      });
      renderDetail();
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
