/**
 * The end of a run (M2): how it ended, what was banked, what each member
 * gained, and what next. Reads `runSummary`; holds no rules.
 */
import type { Content } from "@dungeonsurge/content";
import type { RunSummary } from "@dungeonsurge/core";
import { h, replace } from "../dom.ts";
import { count } from "../text.ts";
import {
  clockText,
  itemLabel,
  legsPolyline,
  legsText,
  materialLines,
  surveysText,
} from "./text.ts";

export interface RunEndOptions {
  content: Content;
  root: HTMLElement;
  summary: RunSummary;
  territory: string;
  /** Another run with the same party and a new seed. */
  onNewRun(): void;
  /** Saves the members' builds as they are now into the library and loads them into the setup. */
  onKeepParty(): void;
  onBack(): void;
}

/** The heading and the sentence under it. */
export function runEndTitle(summary: RunSummary): { title: string; sentence: string } {
  if (summary.outcome === "extracted") {
    return {
      title: summary.complete ? "Run complete" : "Out of the dungeon",
      sentence: summary.complete
        ? "The boss is beaten and the party is out with everything it carried."
        : "The party left before the boss, with everything it carried.",
    };
  }
  if (summary.outcome === "wiped") {
    return {
      title: "Wiped out",
      sentence: summary.complete
        ? "The boss was beaten, but your character went down before the party got out: the pack is lost. The XP is kept."
        : "Your character went down: the pack is lost. The XP is kept.",
    };
  }
  return { title: "Run in progress", sentence: "The run has not ended yet." };
}

const SVG = "http://www.w3.org/2000/svg";

/**
 * The run's shape on the global dungeon map (D14): its main path's legs as a
 * small polyline from the entrance (a dot) to where it ended (a ring).
 */
export function legsDrawing(summary: RunSummary): SVGSVGElement {
  const points = legsPolyline(summary.legs);
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const span = Math.max(1, Math.max(...xs) - minX, Math.max(...ys) - minY);
  const box = 120;
  const pad = 12;
  const k = (box - pad * 2) / span;
  const at = (p: { x: number; y: number }) => ({
    x: pad + (p.x - minX) * k,
    y: pad + (p.y - minY) * k,
  });
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "run-legs");
  svg.setAttribute("width", String(box));
  svg.setAttribute("height", String(box));
  svg.setAttribute("viewBox", `0 0 ${box} ${box}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `The run's shape: ${legsText(summary.legs)}`);
  const line = document.createElementNS(SVG, "polyline");
  line.setAttribute("points", points.map((p) => `${at(p).x},${at(p).y}`).join(" "));
  line.setAttribute("class", "run-legs-line");
  svg.append(line);
  const first = at(points[0] ?? { x: 0, y: 0 });
  const last = at(points[points.length - 1] ?? { x: 0, y: 0 });
  const start = document.createElementNS(SVG, "circle");
  start.setAttribute("cx", String(first.x));
  start.setAttribute("cy", String(first.y));
  start.setAttribute("r", "4");
  start.setAttribute("class", "run-legs-start");
  const end = document.createElementNS(SVG, "circle");
  end.setAttribute("cx", String(last.x));
  end.setAttribute("cy", String(last.y));
  end.setAttribute("r", "5");
  end.setAttribute("class", "run-legs-end");
  svg.append(start, end);
  return svg;
}

export function openRunEndScreen(options: RunEndOptions): { close(): void } {
  const { content, summary } = options;
  const { title, sentence } = runEndTitle(summary);
  const materials = materialLines(content, summary.materials);
  const newRun = h(
    "button",
    {
      class: "primary",
      attrs: { type: "button", "data-run-end": "new" },
      title: "The same party as it started this run, in a new dungeon (a new seed)",
      on: { click: options.onNewRun },
    },
    "New run",
  );
  const element = h(
    "div",
    { class: "play run-end-screen" },
    h(
      "div",
      { class: `end-card run-end outcome-${summary.outcome ?? "none"}` },
      h("h2", null, title),
      h("p", { class: "end-sentence" }, sentence),
      h(
        "p",
        { class: "muted" },
        `${options.territory} · dungeon time ${clockText(summary.minutes)} · ${summary.roomsVisited} of ${count(summary.roomsTotal, "room")} visited`,
      ),
      h(
        "section",
        { class: "run-end-part run-end-shape", attrs: { "data-run-legs": "" } },
        h("h3", null, "The way the run went"),
        legsDrawing(summary),
        h("p", null, legsText(summary.legs)),
      ),
      h(
        "section",
        { class: "run-end-part" },
        h("h3", null, summary.outcome === "extracted" ? "Banked" : "Lost with the pack"),
        summary.items.length > 0
          ? h(
              "ul",
              { class: "pack-items" },
              summary.items.map((item) => {
                const label = itemLabel(content, item);
                return h(
                  "li",
                  { title: label.details.join("\n") },
                  h("span", { class: "item-name", style: { color: label.color } }, label.name),
                  h("span", { class: "muted small" }, ` ${label.rarity}`),
                  label.affixes.length > 0 &&
                    h("span", { class: "affix-name small" }, ` · ${label.affixes.join(", ")}`),
                );
              }),
            )
          : h("p", { class: "muted" }, "No gear."),
        h(
          "p",
          null,
          h("b", null, "Materials: "),
          materials.length > 0 ? materials.map((m) => `${m.count} ${m.name}`).join(", ") : "none",
        ),
        h(
          "p",
          null,
          h("b", null, "Survey data: "),
          summary.surveys > 0 ? surveysText(summary.surveys) : "none",
        ),
      ),
      h(
        "section",
        { class: "run-end-part" },
        h("h3", null, "The party"),
        h(
          "ul",
          { class: "run-end-party" },
          summary.party.map((member, i) =>
            h(
              "li",
              { attrs: { "data-member": i } },
              h("b", null, member.name),
              ` · ${member.xp} XP`,
              member.levelsGained > 0
                ? h(
                    "span",
                    { class: "level-up" },
                    ` · up ${count(member.levelsGained, "level")}, now level ${member.level}`,
                  )
                : ` · level ${member.level}`,
              member.injuries.map((injury) =>
                h(
                  "div",
                  { class: "injury small" },
                  `Injured for ${count(injury.runs, "run")}: ${injury.cause}`,
                ),
              ),
            ),
          ),
        ),
      ),
      h(
        "div",
        { class: "end-buttons" },
        newRun,
        h(
          "button",
          {
            attrs: { type: "button", "data-run-end": "keep" },
            title:
              "Save the party as it is now (new gear, levels gained) as your own builds, and use it for the next run. Spend the new job points in Edit build.",
            on: { click: options.onKeepParty },
          },
          "Keep this party",
        ),
        h(
          "button",
          {
            attrs: { type: "button", "data-run-end": "back" },
            on: { click: options.onBack },
          },
          "Back to setup",
        ),
      ),
    ),
  );
  replace(options.root, element);
  newRun.focus();
  return {
    close() {
      element.remove();
    },
  };
}
