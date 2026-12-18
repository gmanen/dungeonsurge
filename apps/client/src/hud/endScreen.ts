/** Shown over the arena when the fight is over: who won, and what next. */
import type { CombatState } from "@dungeonsurge/core";
import { h, keyed, replace } from "../dom.ts";
import { compareUnitIds, type UnitLabel } from "../labels.ts";
import { endSentence } from "../log.ts";
import { unitPart } from "../rules.ts";
import { count } from "../text.ts";

export interface EndScreenActions {
  retry(): void;
  newSeed(): void;
  back(): void;
  /**
   * A fight of a dungeon run: the only way on is back to the map with the
   * result. When given, the end screen offers "Continue" instead of the others.
   */
  continue?(): void;
}

const TITLES: Record<string, string> = { players: "Victory", monsters: "Defeat", draw: "Draw" };

/** "Dorn", "Dorn and Hale", "Dorn, Hale and Mira". */
const andList = (names: readonly string[]): string =>
  names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/**
 * How the fight ended, for the end screen: the sentence of the log with the
 * number of rounds, and, when the player's character fell with companions
 * still up, why that was the end (D25).
 */
export function endSummary(
  view: CombatState,
  name: (id: string) => string,
  /** How long the fight lasted, when not counted in rounds (action combat): "42 s". */
  lasted?: string,
): { sentence: string; note: string | null } {
  const winner = view.winner ?? "";
  const units = Object.values(view.units).sort((a, b) => compareUnitIds(a.id, b.id));
  const leaders = units.filter((u) => unitPart(u) === "leader");
  const first = leaders[0];
  const fallen = first && leaders.every((u) => u.downed) ? name(first.id) : undefined;
  const sentence = `${endSentence(winner, fallen).replace(/\.$/, "")} after ${lasted ?? count(view.round, "round")}.`;
  const standing = units.filter((u) => unitPart(u) === "companion" && !u.downed);
  const note =
    winner === "monsters" && fallen !== undefined && standing.length > 0
      ? `${andList(standing.map((u) => name(u.id)))} ${standing.length === 1 ? "was" : "were"} still standing: a fight is over when your character goes down.`
      : null;
  return { sentence, note };
}

export function createEndScreen(actions: EndScreenActions): {
  element: HTMLElement;
  update(
    view: CombatState,
    seed: number,
    labels: Map<string, UnitLabel>,
    show: boolean,
    lasted?: string,
  ): void;
} {
  const element = h("div", { class: "end-screen", attrs: { hidden: true } });
  const whenChanged = keyed();

  return {
    element,
    update(view, seed, labels, show, lasted) {
      const winner = show ? view.winner : null;
      whenChanged(JSON.stringify([winner, seed]), () => {
        element.hidden = winner === null;
        if (winner === null) return;
        const name = (id: string): string => labels.get(id)?.name ?? view.units[id]?.name ?? id;
        const summary = endSummary(view, name, lasted);
        const units = Object.values(view.units).sort((a, b) => compareUnitIds(a.id, b.id));
        const teams = [...new Set(units.map((u) => u.team))];
        const goOn = actions.continue;
        const retry = goOn
          ? h(
              "button",
              {
                class: "primary",
                attrs: { type: "button", "data-end": "continue" },
                title:
                  winner === "players"
                    ? "Back to the dungeon map, with what the fight left you"
                    : "See how the run ended",
                on: { click: () => goOn() },
              },
              "Continue",
            )
          : h(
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
            h("h2", null, TITLES[winner] ?? "Fight over"),
            h("p", { class: "end-sentence" }, summary.sentence),
            summary.note && h("p", { class: "end-note muted" }, summary.note),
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
                        h(
                          "span",
                          null,
                          name(u.id),
                          unitPart(u) === "leader" && h("span", { class: "muted" }, " · you"),
                          unitPart(u) === "companion" &&
                            h("span", { class: "muted" }, " · companion"),
                        ),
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
              !goOn &&
                h(
                  "button",
                  {
                    attrs: { type: "button", "data-end": "new-seed" },
                    on: { click: actions.newSeed },
                  },
                  "New seed",
                ),
              !goOn &&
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
