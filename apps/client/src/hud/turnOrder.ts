/** The strip that shows who acts when in the current round. */
import { hasStatusFlag, isHidden } from "@dungeonsurge/core";
import type { Fight } from "../fight/controller.ts";
import { inspectedUnit, type FightSnapshot } from "../fight/state.ts";
import { h, keyed, replace } from "../dom.ts";
import type { UnitLabel } from "../labels.ts";
import { PART_NAMES, unitPart, type UnitPart } from "../rules.ts";
import { FOCUS_NOTE } from "./unitCard.ts";

export function createTurnOrder(fight: Fight): {
  element: HTMLElement;
  /** `focus` is the leader's focus (`leaderFocus`), marked on its chip as on the arena. */
  update(snapshot: FightSnapshot, labels: Map<string, UnitLabel>, focus: string | null): void;
} {
  const element = h("div", { class: "turn-order", attrs: { "aria-label": "Turn order" } });
  const whenChanged = keyed();

  return {
    element,
    update(snapshot, labels, focus) {
      const { view } = snapshot;
      const inspected = inspectedUnit(snapshot);
      const chips = view.order.map((id, i) => {
        const unit = view.units[id];
        return {
          id,
          label: labels.get(id),
          team: unit?.team ?? "other",
          kind: unit?.kind ?? "monster",
          // Their own character, a companion or an enemy: told apart by colour and by name.
          part: (unit ? unitPart(unit) : "enemy") as UnitPart,
          focus: focus === id && unit !== undefined && !unit.downed,
          elite: unit?.tags.includes("elite") ?? false,
          downed: unit?.downed ?? true,
          hidden: unit ? !unit.downed && isHidden(unit) : false,
          stunned: unit ? !unit.downed && hasStatusFlag(unit, "stun") : false,
          current: view.turn?.unit === id,
          done: i < view.turnIndex,
          inspected: inspected === id,
        };
      });

      whenChanged(JSON.stringify([view.round, chips, snapshot.controlCompanions]), () => {
        replace(
          element,
          h("span", { class: "round" }, view.round > 0 ? `Round ${view.round}` : ""),
          chips.map((chip) =>
            h(
              "button",
              {
                class: [
                  "chip",
                  `team-${chip.team}`,
                  `kind-${chip.kind}`,
                  `part-${chip.part}`,
                  chip.focus && "is-focus",
                  chip.elite && "is-elite",
                  chip.downed && "is-downed",
                  chip.hidden && "is-hidden",
                  chip.stunned && "is-stunned",
                  chip.current && "is-current",
                  chip.done && "is-done",
                  chip.inspected && "is-inspected",
                ]
                  .filter(Boolean)
                  .join(" "),
                title: [
                  chip.label?.name ?? chip.id,
                  chip.part === "companion"
                    ? `${PART_NAMES.companion}, ${snapshot.controlCompanions ? "yours to play (debug)" : "played by the AI"}`
                    : PART_NAMES[chip.part],
                  ...(chip.hidden ? ["hidden"] : []),
                  ...(chip.stunned ? ["stunned: loses its turn"] : []),
                  ...(chip.focus ? [FOCUS_NOTE] : []),
                ].join(" · "),
                attrs: { type: "button", "data-unit": chip.id, "data-part": chip.part },
                on: {
                  mouseenter: () => fight.hoverUnit(chip.id),
                  mouseleave: () => fight.hoverUnit(null),
                  click: () =>
                    fight.select(fight.store.get().selected === chip.id ? null : chip.id),
                },
              },
              chip.label?.initials ?? "?",
              chip.label?.tag && h("sub", null, chip.label.tag),
              chip.focus && h("i", { class: "focus-mark" }),
            ),
          ),
        );
      });
    },
  };
}
