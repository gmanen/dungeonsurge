/** The strip that shows who acts when in the current round. */
import type { FightSnapshot, Fight } from "../fight/controller.ts";
import { inspectedUnit } from "../fight/controller.ts";
import { h, keyed, replace } from "../dom.ts";
import type { UnitLabel } from "../labels.ts";

export function createTurnOrder(fight: Fight): {
  element: HTMLElement;
  update(snapshot: FightSnapshot, labels: Map<string, UnitLabel>): void;
} {
  const element = h("div", { class: "turn-order", attrs: { "aria-label": "Turn order" } });
  const whenChanged = keyed();

  return {
    element,
    update(snapshot, labels) {
      const { view } = snapshot;
      const inspected = inspectedUnit(snapshot);
      const chips = view.order.map((id, i) => {
        const unit = view.units[id];
        return {
          id,
          label: labels.get(id),
          team: unit?.team ?? "other",
          kind: unit?.kind ?? "monster",
          elite: unit?.tags.includes("elite") ?? false,
          downed: unit?.downed ?? true,
          current: view.turn?.unit === id,
          done: i < view.turnIndex,
          inspected: inspected === id,
        };
      });

      whenChanged(JSON.stringify([view.round, chips]), () => {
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
                  chip.elite && "is-elite",
                  chip.downed && "is-downed",
                  chip.current && "is-current",
                  chip.done && "is-done",
                  chip.inspected && "is-inspected",
                ]
                  .filter(Boolean)
                  .join(" "),
                title: chip.label?.name,
                attrs: { type: "button", "data-unit": chip.id },
                on: {
                  mouseenter: () => fight.hoverUnit(chip.id),
                  mouseleave: () => fight.hoverUnit(null),
                  click: () =>
                    fight.select(fight.store.get().selected === chip.id ? null : chip.id),
                },
              },
              chip.label?.initials ?? "?",
              chip.label?.tag && h("sub", null, chip.label.tag),
            ),
          ),
        );
      });
    },
  };
}
