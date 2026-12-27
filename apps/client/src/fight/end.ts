/** Shown over a single fight when it is over: who won, and what next. */
import type { CombatState } from "@dungeonsurge/core";
import { h } from "../dom.ts";
import { compareUnitIds, unitLabels } from "../labels.ts";
import { andList } from "../text.ts";
import { durationText } from "./words.ts";

/**
 * How the fight ended, in a sentence, and, when the player's character fell
 * with companions still up, why that was the end (D25).
 */
export function endSummary(s: CombatState): { sentence: string; note: string | null } {
  const units = Object.values(s.units);
  const lasted = durationText(s.time);
  if (s.winner === "players")
    return { sentence: `Every enemy is down after ${lasted}.`, note: null };
  const leader = units.find((u) => u.role === "leader");
  const up = units.filter((u) => u.role === "companion" && !u.downed).map((u) => u.name);
  return {
    sentence: `${leader?.name ?? "Your character"} went down after ${lasted}: the fight is lost.`,
    note:
      up.length > 0
        ? `${andList(up)} ${up.length === 1 ? "was" : "were"} still standing: a fight is over when your character goes down.`
        : null,
  };
}

export function endScreen(
  s: CombatState,
  seed: number,
  actions: { retry(): void; newSeed(): void; back(): void },
): HTMLElement {
  const units = Object.values(s.units).sort((a, b) => compareUnitIds(a.id, b.id));
  const labels = unitLabels(units);
  const { sentence, note } = endSummary(s);
  const button = (id: string, text: string, click: () => void) =>
    h(
      "button",
      {
        class: id === "retry" ? "primary" : "",
        attrs: { type: "button", "data-end": id },
        on: { click },
      },
      text,
    );
  return h(
    "div",
    { class: "end-screen" },
    h(
      "div",
      { class: `end-card winner-${s.winner}` },
      h("h2", null, s.winner === "players" ? "Victory" : "Defeat"),
      h("p", { class: "end-sentence" }, sentence),
      note && h("p", { class: "end-note muted" }, note),
      h(
        "div",
        { class: "end-teams" },
        (["players", "monsters"] as const).map((team) =>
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
                    labels.get(u.id)?.name,
                    u.role && h("span", { class: "muted" }, u.role === "leader" ? " · you" : ""),
                  ),
                  h("span", { class: "muted" }, u.downed ? "down" : `${u.hp} / ${u.maxHp} HP`),
                ),
              ),
          ),
        ),
      ),
      h(
        "div",
        { class: "end-buttons" },
        button("retry", `Retry with the same seed (${seed})`, actions.retry),
        button("new-seed", "New seed", actions.newSeed),
        button("back", "Back to the workshop", actions.back),
      ),
    ),
  );
}
