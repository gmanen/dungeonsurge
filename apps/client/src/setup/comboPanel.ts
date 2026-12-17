/**
 * "Combos in this party" (D28): who sets what up for whom, in sentences, by
 * direction. Everything it says comes from `comboGroups`; this only lays it out.
 */
import type { Content } from "@dungeonsurge/content";
import { comboGroups, type ComboMember } from "../comboText.ts";
import { h } from "../dom.ts";

export interface ComboPanelOptions {
  /** A smaller heading and tighter lines: inside the build editor. */
  compact?: boolean;
  /** Said under the heading: whose party this is, or what it would be. */
  about?: string;
}

export function comboPanel(
  content: Content,
  party: readonly ComboMember[],
  options: ComboPanelOptions = {},
): HTMLElement {
  const groups = comboGroups(content, party);
  const links = groups.reduce(
    (sum, group) => sum + (group.id === "idle" ? 0 : group.lines.length),
    0,
  );
  return h(
    "div",
    {
      class: `combo-panel${options.compact ? " is-compact" : ""}`,
      attrs: { "data-combos": links },
    },
    h(
      "h3",
      { class: "combo-title" },
      "Combos in this party",
      h(
        "span",
        { class: "part-about" },
        options.about ??
          "Who sets what up for whom. It follows every change of skill, loadout or companion.",
      ),
    ),
    h(
      "div",
      { class: "combo-groups" },
      groups.map((group) =>
        h(
          "div",
          {
            class: `combo-group group-${group.id}${group.lines.length === 0 ? " is-empty" : ""}`,
            attrs: { "data-group": group.id, "data-lines": group.lines.length },
          },
          h("h4", null, group.title),
          group.lines.length > 0
            ? h(
                "ul",
                { class: "combo-lines" },
                group.lines.map((line) => h("li", null, line)),
              )
            : h("p", { class: "combo-note muted" }, group.note),
        ),
      ),
    ),
  );
}
