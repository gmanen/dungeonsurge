/**
 * The end of a run (M2): the party by the fire again, how it ended, what was
 * banked or lost, what each member gained, and what next. Reads `runSummary`
 * and the pack; holds no rules.
 */
import {
  indexContent,
  type CharacterBuild,
  type Content,
  type ItemInstance,
} from "@dungeonsurge/content";
import type { RunState, RunSummary } from "@dungeonsurge/core";
import { h, replace } from "../dom.ts";
import type { FightRenderer } from "../fight/renderer.ts";
import { lightHearth } from "../setup/hearth.ts";
import { questItem } from "../quests/watch.ts";
import type { QuestLine } from "../quests/lines.ts";
import { andList, count } from "../text.ts";
import { bestFirst, itemFace } from "../things.ts";
import {
  clockText,
  itemLabel,
  legsPolyline,
  legsText,
  materialLines,
  suppliesText,
  surveysText,
} from "./text.ts";

export interface RunEndOptions {
  content: Content;
  root: HTMLElement;
  summary: RunSummary;
  /** The territory's id. */
  territory: string;
  /** The members as the run left them, in party order. */
  party: readonly CharacterBuild[];
  /** Their portraits from the run, to be there at once; by the fire they get new ones. */
  faces?: ReadonlyArray<HTMLCanvasElement | null> | undefined;
  /** The party as it went in: what they wear now and did not then is what they take home. */
  before: readonly CharacterBuild[];
  /** The place the city's door leads to from now on, when it is another one. */
  onward?: string | undefined;
  /** What the pack held when the run ended: banked, or lost with it. */
  pack: RunState["pack"];
  /** The supplies that go with it, back to town or lost; the guild's own are not among them. */
  supplies?: Readonly<Record<string, number>> | undefined;
  /** The taken quests as they stand after this run. */
  quests?: readonly QuestLine[] | undefined;
  /** The guild has a new job to offer from now on. */
  calling?: boolean | undefined;
  /** The page's 3D scene, for the picture of the party. The screen works without it. */
  scene(): Promise<FightRenderer>;
  /** Another run with the same party and a new seed. */
  onNewRun(): void;
  /** Saves the members' builds as they are now into the library and loads them into the setup. */
  onKeepParty(): void;
  onBack(): void;
  /** The party came from the city: this is the way back there, as it is now. */
  onCity?: (() => void) | undefined;
}

/** The heading and the sentence under it, in the words of the place (`endings` in territories.json). */
export function runEndTitle(
  content: Content,
  territory: string,
  summary: Pick<RunSummary, "outcome" | "complete">,
): { title: string; text: string } {
  const endings = indexContent(content).territories.get(territory)?.endings;
  const { outcome, complete } = summary;
  const ending =
    outcome === "extracted"
      ? endings?.[complete ? "won" : "left"]
      : outcome === "wiped"
        ? endings?.[complete ? "lostLate" : "lost"]
        : undefined;
  return ending ?? { title: "The run is over", text: "" };
}

/** What somebody wears now and did not when the party went in. Whoever joined on the way brought theirs along. */
export function newGear(
  before: readonly CharacterBuild[],
  after: readonly CharacterBuild[],
): Array<{ item: ItemInstance; who: string }> {
  return after.flatMap((build) => {
    const then = before.find(({ id }) => id === build.id);
    if (!then) return [];
    const had = then.equipment.map((item) => JSON.stringify(item));
    return build.equipment.flatMap((item) => {
      const at = had.indexOf(JSON.stringify(item));
      if (at < 0) return [{ item, who: build.name }];
      had.splice(at, 1);
      return [];
    });
  });
}

/** What there is to do in the city now. */
export function nextSteps(
  summary: RunSummary,
  onward?: string,
  quests: readonly QuestLine[] = [],
  calling = false,
): string[] {
  const risen = summary.party.filter((member) => member.levelsGained > 0);
  const names = andList(risen.map((member) => member.name));
  return [
    ...(risen.length > 0
      ? [
          `${names} ${risen.length > 1 ? "have" : "has"} points to spend on the adventurer card, in the city.`,
        ]
      : []),
    ...[...new Set(quests.flatMap((q) => (q.done ? [q.guild] : [])))].map(
      (guild) => `A quest is done: hand it in at the board of the ${guild}.`,
    ),
    ...(calling ? ["You can learn a new job: the guild's quest board says how."] : []),
    ...(onward ? [`The dungeon's door leads on, to a new place: ${onward}.`] : []),
  ];
}

const SVG = "http://www.w3.org/2000/svg";

/**
 * The run's shape on the global dungeon map (D14): its main path's legs from
 * the entrance (a dot) to the boss (a ring), with a bead for each room.
 */
export function legsDrawing(summary: RunSummary): SVGSVGElement {
  const points = legsPolyline(summary.legs);
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const wide = Math.max(...xs) - minX;
  const high = Math.max(...ys) - minY;
  /** A room is this many units from the next one. */
  const room = 20;
  const pad = 10;
  const at = (p: { x: number; y: number }) => ({
    x: pad + (p.x - minX) * room,
    y: pad + (p.y - minY) * room,
  });
  const make = (tag: string, attributes: Record<string, string | number>): SVGElement => {
    const element = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes))
      element.setAttribute(name, String(value));
    return element;
  };
  const dot = (p: { x: number; y: number }, r: number, name: string): SVGElement =>
    make("circle", { cx: at(p).x, cy: at(p).y, r, class: name });

  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "run-legs");
  svg.setAttribute("viewBox", `0 0 ${wide * room + pad * 2} ${high * room + pad * 2}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `The run's shape: ${legsText(summary.legs)}`);
  svg.append(
    make("polyline", {
      points: points.map((p) => `${at(p).x},${at(p).y}`).join(" "),
      class: "run-legs-line",
    }),
  );
  points.slice(1).forEach((to, i) => {
    const from = points[i]!;
    const rooms = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
    for (let n = 1; n <= rooms; n++) {
      const share = n / rooms;
      const bead = { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
      svg.append(dot(bead, 3.2, "run-legs-room"));
    }
  });
  svg.append(dot(points[0]!, 5, "run-legs-start"), dot(points.at(-1)!, 6, "run-legs-end"));
  return svg;
}

export function openRunEndScreen(options: RunEndOptions): { close(): void } {
  const { content, summary, pack } = options;
  const { title, text } = runEndTitle(content, options.territory, summary);
  const territory = indexContent(content).territories.get(options.territory);
  const lost = summary.outcome === "wiped";
  const materials = materialLines(content, pack.materials);
  const items = bestFirst(content, pack.items);
  const supplies = Object.entries(options.supplies ?? {}).some(([, n]) => n > 0)
    ? suppliesText(content, options.supplies!)
    : "";
  const nothing = items.length + materials.length + pack.surveys === 0 && !supplies;
  const worn = newGear(options.before, options.party);
  const steps = options.onCity
    ? nextSteps(summary, options.onward, options.quests, options.calling)
    : [];

  const button = (name: string, text: string, about: string, click: () => void) =>
    h(
      "button",
      {
        class: name === "new" || name === "city" ? "primary" : "",
        title: about,
        attrs: { type: "button", "data-run-end": name },
        on: { click },
      },
      text,
    );
  const { onCity } = options;
  const newRun = onCity
    ? button("city", "Back to the city", "With everything they wear and have learned", onCity)
    : button(
        "new",
        "New run",
        "The same party as it started this run, in a new dungeon (a new seed)",
        options.onNewRun,
      );

  const faces = summary.party.map((_, i) =>
    h("span", { class: "card-face", attrs: { "aria-hidden": "true" } }, options.faces?.[i]),
  );
  const party = summary.party.map((member, i) =>
    h(
      "li",
      { attrs: { "data-member": i } },
      faces[i],
      h(
        "div",
        null,
        h("b", { class: "run-end-name" }, member.name),
        member.levelsGained > 0
          ? h("p", { class: "level-up" }, `Reached level ${member.level}`)
          : h("p", null, `Level ${member.level}`),
        h(
          "p",
          {
            class: "muted small",
            title: `Earned on this run, and how far it is to level ${member.level + 1}`,
          },
          `+${member.xp} XP · ${member.towardsNext.xp} of ${member.towardsNext.of}`,
        ),
      ),
      member.injuries.map((injury) => h("p", { class: "injury" }, injury.cause)),
    ),
  );

  const find = (item: ItemInstance, who?: string): HTMLElement => {
    const label = itemLabel(content, item);
    return h(
      "li",
      { title: label.details.join("\n") },
      itemFace(content, item),
      h(
        "div",
        null,
        h("b", { class: "item-name", style: { color: label.color } }, label.name),
        h("p", { class: "muted" }, who ? `${label.rarity} · worn by ${who}` : label.rarity),
        label.affixes.length > 0 && h("p", { class: "affix-name" }, label.affixes.join(", ")),
      ),
    );
  };

  const hearthView = h("div", { class: "hearth-view", attrs: { "aria-hidden": "true" } });
  const head = h(
    "header",
    { class: "run-end-head" },
    h("h2", null, title),
    h("p", { class: "end-sentence" }, text),
  );
  // On an upright phone the buttons stay at the bottom of the screen, and this is empty.
  const next = h(
    "div",
    { class: "run-end-next" },
    h(
      "div",
      { class: "end-buttons" },
      newRun,
      !onCity &&
        button(
          "keep",
          "Keep this party",
          "Save the party as it is now (new gear, levels gained) as your own builds, and use it for the next run. Spend the new job points in Edit build.",
          options.onKeepParty,
        ),
      button("back", onCity ? "To the start screen" : "Back to the workshop", "", options.onBack),
    ),
  );
  const element = h(
    "div",
    { class: `play run-end-screen run-end outcome-${summary.outcome ?? "none"}` },
    h("div", { class: "run-end-hearth" }, hearthView, head, next),
    h(
      "div",
      { class: "run-end-account" },
      steps.length > 0 &&
        h(
          "ul",
          { class: "run-end-steps" },
          steps.map((step) => h("li", null, step)),
        ),
      h(
        "section",
        null,
        h("h3", null, "The party"),
        lost &&
          h("p", { class: "run-end-note" }, "What everybody has learned and wears is not lost."),
        h("ul", { class: "run-end-party" }, party),
      ),
      (options.quests?.length ?? 0) > 0 &&
        h(
          "section",
          { class: "run-end-quests" },
          h("h3", null, "Quests"),
          lost &&
            h(
              "p",
              { class: "run-end-note" },
              "Nobody came back to tell: this run counts for none.",
            ),
          h("ul", { class: "quest-lines" }, options.quests?.map(questItem)),
        ),
      worn.length > 0 &&
        h(
          "section",
          { class: "run-end-worn" },
          h("h3", null, "New gear"),
          h(
            "ul",
            { class: "run-end-items" },
            worn.map(({ item, who }) => find(item, who)),
          ),
        ),
      h(
        "section",
        { class: "run-end-loot" },
        h("h3", null, lost ? "Lost with the pack" : "Brought home"),
        !lost &&
          !nothing &&
          options.onCity &&
          h(
            "p",
            { class: "run-end-note" },
            items.length > 0
              ? "It is in your store in town now. To put gear on, open Equipment on your card."
              : "It is in your store in town now.",
          ),
        items.length > 0 &&
          h(
            "ul",
            { class: "run-end-items" },
            items.map((item) => find(item)),
          ),
        materials.length > 0 &&
          h(
            "ul",
            { class: "pack-materials" },
            materials.map((m) => h("li", null, h("b", null, m.count), ` ${m.name}`)),
          ),
        supplies && h("p", null, `Supplies: ${supplies}`),
        pack.surveys > 0 && h("p", null, `Survey data: ${surveysText(pack.surveys)}`),
        nothing && h("p", { class: "muted" }, "The pack was empty."),
      ),
      h(
        "section",
        { class: "run-end-way", attrs: { "data-run-legs": "" } },
        h("h3", null, "The way to the boss"),
        legsDrawing(summary),
        h(
          "div",
          null,
          h("p", null, legsText(summary.legs)),
          h(
            "p",
            { class: "muted" },
            `${territory?.name ?? options.territory} · dungeon time ${clockText(summary.minutes)} · ${summary.roomsVisited} of ${count(summary.roomsTotal, "room")} visited`,
          ),
          summary.secrets.of > 0 &&
            h(
              "p",
              { class: "muted", attrs: { "data-run-secrets": "" } },
              `${summary.secrets.found} of ${count(summary.secrets.of, "hidden thing")} found`,
            ),
        ),
      ),
    ),
  );
  const hearth = lightHearth({
    content,
    territory: options.territory,
    scene: options.scene,
    host: hearthView,
    covered: () => ({ top: head.offsetHeight, bottom: next.offsetHeight }),
    // They sit with lowered heads, and whoever is hurt nurses it.
    ...((lost || territory?.endings.quiet) && {
      beaten: summary.party.map((member) => lost && member.injuries.length > 0),
    }),
    together: true,
    onFace: (i, face) => face && faces[i]?.replaceChildren(face),
  });
  replace(options.root, element);
  hearth.show(options.party);
  newRun.focus({ preventScroll: true });
  return {
    close() {
      hearth.close();
      element.remove();
    },
  };
}
