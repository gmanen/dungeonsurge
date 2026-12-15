/** Shown over the arena when the fight is over: who won, and what next. */
import type { CombatState } from "@dungeonsurge/core";
import { h, keyed, replace } from "../dom.ts";
import { compareUnitIds, type UnitLabel } from "../labels.ts";
import { count } from "../text.ts";

export interface EndScreenActions {
  retry(): void;
  newSeed(): void;
  back(): void;
}

const TITLES: Record<string, { title: string; text: string }> = {
  players: { title: "Victory", text: "The party wins" },
  monsters: { title: "Defeat", text: "The monsters win" },
  draw: { title: "Draw", text: "Nobody is left standing" },
};

export function createEndScreen(actions: EndScreenActions): {
  element: HTMLElement;
  update(view: CombatState, seed: number, labels: Map<string, UnitLabel>, show: boolean): void;
} {
  const element = h("div", { class: "end-screen", attrs: { hidden: true } });
  const whenChanged = keyed();

  return {
    element,
    update(view, seed, labels, show) {
      const winner = show ? view.winner : null;
      whenChanged(JSON.stringify([winner, seed]), () => {
        element.hidden = winner === null;
        if (winner === null) return;
        const words = TITLES[winner] ?? { title: "Fight over", text: `Winner: ${winner}` };
        const units = Object.values(view.units).sort((a, b) => compareUnitIds(a.id, b.id));
        const teams = [...new Set(units.map((u) => u.team))];
        const retry = h(
          "button",
          {
            class: "primary",
            attrs: { type: "button", "data-end": "retry" },
            on: { click: actions.retry },
          },
          `Retry with the same seed (${seed})`,
        );
        replace(
          element,
          h(
            "div",
            { class: `end-card winner-${winner}` },
            h("h2", null, words.title),
            h("p", null, `${words.text} after ${count(view.round, "round")}.`),
            h(
              "div",
              { class: "end-teams" },
              teams.map((team) =>
                h(
                  "ul",
                  { class: `team-${team}` },
                  units
                    .filter((u) => u.team === team)
                    .map((u) =>
                      h(
                        "li",
                        { class: u.downed ? "is-downed" : "" },
                        h("span", null, labels.get(u.id)?.name ?? u.name),
                        h(
                          "span",
                          { class: "muted" },
                          u.downed ? "down" : `${u.hp} / ${u.maxHp} HP`,
                        ),
                      ),
                    ),
                ),
              ),
            ),
            h(
              "div",
              { class: "end-buttons" },
              retry,
              h(
                "button",
                {
                  attrs: { type: "button", "data-end": "new-seed" },
                  on: { click: actions.newSeed },
                },
                "New seed",
              ),
              h(
                "button",
                { attrs: { type: "button", "data-end": "back" }, on: { click: actions.back } },
                "Back to setup",
              ),
            ),
          ),
        );
        retry.focus();
      });
    },
  };
}
