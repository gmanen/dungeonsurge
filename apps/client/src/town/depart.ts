/**
 * At the dungeon's door: who comes along, and how hard it is to be (Guillaume, 28 Dec 2026). How the
 * dungeon fits itself to the party is a rule of the core; this only says what it comes to.
 */
import { indexContent, type CharacterBuild, type Content } from "@dungeonsurge/content";
import { fitRun, usualDifficulty } from "@dungeonsurge/core";
import { jobName } from "../describe.ts";
import { h, replace } from "../dom.ts";
import { isWalkKey, USE_CODE } from "../fight/input.ts";
import { guildStar } from "../guild/card.ts";
import { count } from "../text.ts";

export interface Departure {
  /** Ids of the companions who come along. */
  companions: string[];
  /** Id in difficulties.json. */
  difficulty: string;
}

export interface DepartOptions {
  content: Content;
  /** What it lies over. */
  host: HTMLElement;
  /** The territory behind the door. */
  territory: string;
  me: CharacterBuild;
  /** Every companion there is, whoever came along last first. */
  companions: readonly CharacterBuild[];
  /** What is chosen as it opens. */
  chosen: Departure;
  /** What the party has set out to do, a sentence each. */
  quests?: readonly string[] | undefined;
  onGo(chosen: Departure): void;
  onClose?(): void;
}

/** What this many companions make of the dungeon, in a sentence. */
export function companyText(content: Content, companions: number): string {
  const most = content.rules.party.size - 1;
  const finds = "Companions pick up materials for their own craft on the way.";
  if (companions >= most) return `A full party. The dungeon is at its fullest too. ${finds}`;
  if (companions === 0) return "You go alone: fewer monsters, and weaker ones.";
  return `You go with ${count(companions, "companion")}: fewer monsters, and weaker ones. ${finds}`;
}

/** Companions with one more, or one less. Nobody more once the party is full. */
export function toggled(content: Content, chosen: readonly string[], id: string): string[] {
  if (chosen.includes(id)) return chosen.filter((one) => one !== id);
  return chosen.length < content.rules.party.size - 1 ? [...chosen, id] : [...chosen];
}

export function openDepart(options: DepartOptions): { close(): void } {
  const { content, host, me, companions } = options;
  const index = indexContent(content);
  const territory = index.territories.get(options.territory);
  const most = content.rules.party.size - 1;
  const before = document.activeElement;
  let { difficulty } = options.chosen;
  if (!index.difficulties.has(difficulty)) difficulty = usualDifficulty(content).id;
  let going = options.chosen.companions
    .filter((id) => companions.some((c) => c.id === id))
    .slice(0, most);

  const people = h("div", {
    class: "depart-people",
    attrs: { role: "group", "aria-label": "Who comes along" },
  });
  const company = h("p", { class: "depart-note", attrs: { role: "status" } });
  const levels = h("div", {
    class: "depart-levels",
    attrs: { role: "radiogroup", "aria-label": "How hard" },
  });

  /** Draws it anew, and leaves the focus where it was. */
  function draw(): void {
    const focused = document.activeElement?.getAttribute("data-depart");
    replace(
      people,
      companions.map((one) => {
        const comes = going.includes(one.id);
        const craft = index.crafts.get(one.craft ?? "")?.name.toLowerCase();
        const trades = [jobName(content, one.jobs[0] ?? ""), craft].filter(Boolean).join(" and ");
        return h(
          "button",
          {
            class: "depart-choice",
            title: comes || going.length < most ? "" : `Only ${most} can come along.`,
            attrs: {
              type: "button",
              role: "checkbox",
              "aria-checked": String(comes),
              "data-depart": one.id,
              disabled: !comes && going.length >= most,
            },
            on: {
              click: () => {
                going = toggled(content, going, one.id);
                draw();
              },
            },
          },
          h("b", null, one.name),
          h("small", null, `${trades}, level ${one.level}`),
          h("span", null, comes ? "Comes along" : "Stays in the city"),
        );
      }),
    );
    company.textContent = companyText(content, going.length);
    replace(
      levels,
      content.difficulties.map((one) => {
        const party = [me, ...companions.filter((c) => going.includes(c.id))];
        const fit = fitRun(content, { territory: options.territory, party, difficulty: one.id });
        return h(
          "button",
          {
            class: "depart-choice",
            attrs: {
              type: "button",
              role: "radio",
              "aria-checked": String(one.id === difficulty),
              "data-depart": one.id,
            },
            on: {
              click: () => {
                difficulty = one.id;
                draw();
              },
            },
          },
          h("b", null, one.name),
          fit && h("small", null, `Level ${fit.scale.level}`),
          h("span", null, one.description),
        );
      }),
    );
    if (focused)
      element.querySelector<HTMLElement>(`[data-depart="${CSS.escape(focused)}"]`)?.focus();
  }

  const go = h(
    "button",
    {
      class: "primary",
      attrs: { type: "button", "data-depart": "go" },
      on: {
        click: () => {
          go.disabled = true;
          options.onGo({ companions: going, difficulty });
        },
      },
    },
    "Into the dungeon",
  );
  const quests = options.quests ?? [];
  const element = h(
    "div",
    {
      class: "card-view",
      attrs: { role: "dialog", "aria-modal": "true", "aria-label": "Before you go in" },
      on: {
        click: (e) => {
          if (e.target === element) close();
        },
        // What lies below is not walked on.
        pointerdown: (e) => e.stopPropagation(),
      },
    },
    h(
      "article",
      { class: "guild-card depart-page" },
      h(
        "header",
        { class: "pass-head" },
        h("span", { class: "pass-star" }, guildStar()),
        h("span", { class: "pass-guild" }, territory?.name ?? "The dungeon"),
      ),
      h(
        "div",
        { class: "depart-body" },
        territory && h("p", null, territory.description),
        quests.length > 0 && [
          h("h3", null, "Your quests"),
          h(
            "ul",
            { class: "depart-quests" },
            quests.map((quest) => h("li", null, quest)),
          ),
        ],
        companions.length > 0 && [
          h(
            "h3",
            null,
            companions.length > most ? `Who comes along? ${most} at most` : "Who comes along?",
          ),
          people,
          company,
        ],
        h("h3", null, "How hard?"),
        levels,
      ),
    ),
    h(
      "div",
      { class: "card-buttons" },
      go,
      h(
        "button",
        { attrs: { type: "button", "data-depart": "stay" }, on: { click: close } },
        "Not yet",
      ),
    ),
  );

  /** Before the city hears of it: nobody walks about below. */
  function onKey(e: KeyboardEvent): void {
    // The dungeon took the city's place, and this went with it: the keys are the dungeon's now.
    if (!element.isConnected) return window.removeEventListener("keydown", onKey, true);
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    } else if (isWalkKey(e.code) || e.code === USE_CODE) e.stopImmediatePropagation();
  }
  function close(): void {
    if (!element.isConnected) return;
    window.removeEventListener("keydown", onKey, true);
    element.remove();
    if (before instanceof HTMLElement) before.focus();
    options.onClose?.();
  }
  window.addEventListener("keydown", onKey, true);
  draw();
  host.append(element);
  go.focus();
  return { close };
}
