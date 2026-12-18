/**
 * The run screen (M2): the auto-map of the dungeon, the room the party is
 * in, the party, its supplies and its pack, and the run log. Plain HTML and
 * SVG. It holds no rules: every button sends a `RunCommand` through the
 * session, and a refusal shows as the core's sentence.
 */
import { indexContent, type Content, type ItemInstance } from "@dungeonsurge/content";
import { memberMaxHp, roomKnown, type RunCommand, type RunState } from "@dungeonsurge/core";
import { h, replace, type Child } from "../dom.ts";
import { MODE_NAMES } from "../setup/model.ts";
import type { CombatMode } from "../params.ts";
import { count } from "../text.ts";
import { memberName, roomName } from "./log.ts";
import { mapLayout, roomHolds, ROOM_H, ROOM_W, type MapLayout } from "./map.ts";
import type { RunSession } from "./session.ts";
import { clockText, itemLabel, materialLines, surveysText } from "./text.ts";

export interface RunScreenOptions {
  content: Content;
  root: HTMLElement;
  session: RunSession;
  mode: CombatMode;
  /** Sends a command; the caller opens a fight or the end of the run when the state says so. */
  send(command: RunCommand): void;
  /** Leaves the run for the setup screen: nothing is banked. */
  onAbandon(): void;
}

export interface RunScreen {
  /** Draws the run as the session has it now. */
  refresh(): void;
  close(): void;
}

const SVG = "http://www.w3.org/2000/svg";

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
  ...children: Array<SVGElement | string>
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
  for (const child of children) {
    el.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return el;
}

export function openRunScreen(options: RunScreenOptions): RunScreen {
  const { content, session } = options;
  const index = indexContent(content);
  const territory = index.territories.get(session.state.territory);

  const clock = h("span", { class: "run-clock", attrs: { "data-run-clock": "" } });
  const mapHost = h("div", { class: "run-map", attrs: { "data-run-map": "" } });
  const notice = h("div", {
    class: "run-notice",
    attrs: { role: "status", "data-run-notice": "" },
  });
  const found = h("div", { class: "run-found", attrs: { "data-run-found": "" } });
  const roomPanel = h("section", { class: "panel run-room" });
  const partyPanel = h("section", { class: "panel run-party" });
  const suppliesPanel = h("section", { class: "panel run-supplies" });
  const packPanel = h("section", { class: "panel run-pack" });
  const logList = h("div", { class: "log-lines", attrs: { role: "log" } });
  const logPanel = h("section", { class: "panel run-log" }, h("h3", null, "Run log"), logList);
  let shownLog = 0;
  /** A sentence of the screen's own (a room the party cannot walk to), shown until the next change. */
  let said: string | null = null;

  const element = h(
    "div",
    { class: "run-screen" },
    h(
      "header",
      { class: "top-bar" },
      h(
        "button",
        {
          class: "back",
          attrs: { type: "button", "data-run": "abandon" },
          title: "Back to the setup screen. The run is abandoned: nothing is banked.",
          on: { click: options.onAbandon },
        },
        "← Abandon run",
      ),
      h(
        "div",
        { class: "fight-title" },
        h("b", null, territory?.name ?? session.state.territory),
        h(
          "span",
          { class: "muted" },
          `seed ${session.state.seed} · ${MODE_NAMES[options.mode].toLowerCase()}`,
        ),
      ),
      clock,
    ),
    h("main", { class: "run-main" }, mapHost, found),
    h("aside", { class: "run-side" }, notice, roomPanel, partyPanel, suppliesPanel),
    h("div", { class: "run-bottom" }, packPanel, logPanel),
  );
  replace(options.root, element);

  function send(command: RunCommand): void {
    said = null;
    options.send(command);
  }

  // --- the map ----------------------------------------------------------------

  function drawMap(layout: MapLayout): SVGSVGElement {
    const doors = layout.doors.map((door) =>
      svg("line", {
        class: "map-door",
        x1: door.x1,
        y1: door.y1,
        x2: door.x2,
        y2: door.y2,
      }),
    );
    const rooms = layout.rooms.map((room) => {
      const walkable = room.blocked === null;
      const lines = room.holds.slice(0, 2);
      const group = svg(
        "g",
        {
          class: [
            "map-room",
            `is-${room.status}`,
            walkable ? "is-walkable" : "",
            room.known ? "is-known" : "is-unknown",
            room.boss ? "is-boss" : "",
          ]
            .filter(Boolean)
            .join(" "),
          "data-room": room.id,
          transform: `translate(${room.x - ROOM_W / 2} ${room.y - ROOM_H / 2})`,
          role: walkable ? "button" : "img",
          tabindex: walkable ? 0 : -1,
        },
        svg(
          "title",
          {},
          room.known
            ? `${room.name}: ${room.holds.join(", ")}${walkable ? ". Click to walk there." : ""}`
            : `A room the party has not been to${walkable ? ". Click to walk there." : "."}`,
        ),
        svg("rect", { width: ROOM_W, height: ROOM_H, rx: 8 }),
        svg(
          "text",
          { class: "map-name", x: ROOM_W / 2, y: room.known ? 20 : ROOM_H / 2 + 7 },
          room.name,
        ),
        ...lines.map((line, i) =>
          svg("text", { class: "map-holds", x: ROOM_W / 2, y: 38 + i * 14 }, line),
        ),
      );
      const go = (): void => {
        if (room.blocked) {
          if (room.status !== "here") say(room.blocked);
          return;
        }
        send({ type: "move", to: room.id });
      };
      group.addEventListener("click", go);
      group.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          go();
        }
      });
      return group;
    });
    return svg(
      "svg",
      {
        class: "map-svg",
        width: layout.width,
        height: layout.height,
        viewBox: `0 0 ${layout.width} ${layout.height}`,
        role: "group",
        "aria-label": "Dungeon map",
      },
      ...doors,
      ...rooms,
    );
  }

  // --- panels -----------------------------------------------------------------

  const button = (
    label: string,
    attrs: Record<string, string | number | boolean>,
    title: string,
    command: RunCommand,
    primary = false,
  ): HTMLButtonElement =>
    h(
      "button",
      {
        class: primary ? "primary" : "",
        attrs: { type: "button", ...attrs },
        title,
        on: { click: () => send(command) },
      },
      label,
    );

  /** The supplies of one kind of use (heal, rest, survey) the party has left, in data order. */
  function suppliesOfKind(
    state: RunState,
    kind: string,
  ): Array<{ id: string; name: string; left: number }> {
    return content.supplies
      .filter((supply) => supply.use.kind === kind)
      .map((supply) => ({
        id: supply.id,
        name: supply.name,
        left: state.supplies[supply.id] ?? 0,
      }));
  }

  function renderRoom(state: RunState): void {
    const room = state.rooms[state.at];
    if (!room) {
      replace(roomPanel, h("p", { class: "muted" }, "The party is nowhere."));
      return;
    }
    const template = index.rooms.get(room.template);
    const surveys = suppliesOfKind(state, "survey");
    const survey = surveys.find((s) => s.left > 0) ?? surveys[0];
    replace(
      roomPanel,
      h("h3", null, roomName(content, state, room.id)),
      template && h("p", { class: "room-description" }, template.description),
      h(
        "ul",
        { class: "room-holds" },
        roomHolds(content, room).map((line) => h("li", null, line)),
        room.surveyed && h("li", { class: "muted" }, "Surveyed"),
      ),
      h(
        "div",
        { class: "room-buttons" },
        room.chest &&
          !room.chest.opened &&
          button(
            "Open chest",
            { "data-run": "chest" },
            "Open the chest and put what it holds in the pack",
            { type: "openChest" },
          ),
        template?.camp &&
          !room.campUsed &&
          button(
            "Rest at camp",
            { "data-run": "camp" },
            `A free rest, once: everyone standing gets health back (${count(content.rules.run.minutes.rest, "minute")})`,
            { type: "camp" },
          ),
        survey &&
          button(
            `Survey (${survey.name}, ${survey.left} left)`,
            { "data-run": "survey", disabled: survey.left <= 0 },
            index.supplies.get(survey.id)?.description ?? "",
            { type: "useSupply", supply: survey.id },
          ),
        button(
          "Leave the dungeon",
          { "data-run": "extract" },
          "Extract now: the pack is banked and the run ends. No penalty out of combat.",
          { type: "extract" },
          true,
        ),
      ),
    );
  }

  function equipmentLine(memberIndex: number, item: ItemInstance, slot: number): HTMLElement {
    const label = itemLabel(content, item);
    return h(
      "li",
      { class: "gear-line" },
      itemName(label),
      h(
        "button",
        {
          class: "small-button",
          attrs: { type: "button", "data-unequip": `${memberIndex}:${slot}` },
          title: "Take it off and put it in the pack",
          on: { click: () => send({ type: "unequip", member: memberIndex, item: slot }) },
        },
        "Take off",
      ),
    );
  }

  function itemName(label: ReturnType<typeof itemLabel>): Child {
    return h(
      "span",
      { class: "item-label", title: [label.rarity, ...label.details].join("\n") },
      h("span", { class: "item-name", style: { color: label.color } }, label.name),
      h("span", { class: "muted small" }, ` ${label.rarity}`),
      label.affixes.length > 0 &&
        h("span", { class: "affix-name small" }, ` · ${label.affixes.join(", ")}`),
    );
  }

  function renderParty(state: RunState): void {
    const heals = suppliesOfKind(state, "heal").filter((s) => s.left > 0);
    replace(
      partyPanel,
      h("h3", null, "Party"),
      state.party.map((member, i) => {
        const max = Math.max(1, memberMaxHp(content, member.build));
        const share = Math.max(0, Math.min(1, member.hp / max));
        return h(
          "div",
          { class: `run-member${member.downed ? " is-downed" : ""}`, attrs: { "data-member": i } },
          h(
            "div",
            { class: "member-head" },
            h("b", null, memberName(state, i)),
            i === 0 && h("span", { class: "muted small" }, " · you"),
            h("span", { class: "muted small" }, ` · level ${member.build.level}`),
            h("span", { class: "member-xp small" }, ` · ${member.xp} XP this run`),
          ),
          h(
            "div",
            {
              class: "hp-bar",
              title: `${member.hp} / ${max} HP`,
              attrs: { "data-hp": member.hp, "data-max-hp": max },
            },
            h("div", { class: "hp-fill", style: { width: `${Math.round(share * 100)}%` } }),
            h(
              "span",
              { class: "hp-text" },
              member.downed ? `Down · ${member.hp} / ${max} HP` : `${member.hp} / ${max} HP`,
            ),
          ),
          member.injuries.length > 0 &&
            h(
              "ul",
              { class: "injuries" },
              member.injuries.map((injury) =>
                h("li", null, `Injured (${count(injury.runs, "run")}): ${injury.cause}`),
              ),
            ),
          heals.map((supply) =>
            h(
              "button",
              {
                class: "small-button",
                attrs: { type: "button", "data-heal": `${i}:${supply.id}` },
                title: index.supplies.get(supply.id)?.description ?? "",
                on: { click: () => send({ type: "useSupply", supply: supply.id, member: i }) },
              },
              `${supply.name} (${supply.left})`,
            ),
          ),
          member.build.equipment.length > 0 &&
            h(
              "ul",
              { class: "member-gear" },
              member.build.equipment.map((item, slot) => equipmentLine(i, item, slot)),
            ),
        );
      }),
    );
  }

  function renderSupplies(state: RunState): void {
    replace(
      suppliesPanel,
      h("h3", null, "Supplies"),
      h(
        "ul",
        { class: "supply-list" },
        content.supplies.map((supply) => {
          const left = state.supplies[supply.id] ?? 0;
          let use: Child;
          if (supply.use.kind === "heal") {
            const picker = h(
              "select",
              {
                attrs: {
                  "aria-label": `${supply.name}: who drinks it`,
                  "data-supply": supply.id,
                  disabled: left <= 0,
                },
                on: {
                  change: () => {
                    const member = Number(picker.value);
                    picker.value = "";
                    if (Number.isInteger(member)) {
                      send({ type: "useSupply", supply: supply.id, member });
                    }
                  },
                },
              },
              h("option", { attrs: { value: "", selected: true } }, "Use on..."),
              state.party.map((_, i) => h("option", { attrs: { value: i } }, memberName(state, i))),
            );
            use = picker;
          } else {
            use = h(
              "button",
              {
                class: "small-button",
                attrs: { type: "button", "data-supply": supply.id, disabled: left <= 0 },
                title: supply.description,
                on: { click: () => send({ type: "useSupply", supply: supply.id }) },
              },
              supply.use.kind === "rest" ? "Rest (everyone)" : "Use",
            );
          }
          return h(
            "li",
            { class: left > 0 ? "" : "is-empty", title: supply.description },
            h("span", { class: "supply-name" }, supply.name),
            h("b", { class: "supply-count" }, ` × ${left}`),
            use,
          );
        }),
      ),
    );
  }

  function renderPack(state: RunState): void {
    const { pack } = state;
    const materials = materialLines(content, pack.materials);
    replace(
      packPanel,
      h(
        "h3",
        null,
        "Pack",
        h(
          "span",
          { class: "muted small" },
          " · lost if your character goes down, kept if you leave",
        ),
      ),
      pack.items.length === 0
        ? h("p", { class: "muted" }, "No gear yet.")
        : h(
            "ul",
            { class: "pack-items" },
            pack.items.map((item, i) => {
              const picker = h(
                "select",
                {
                  attrs: { "aria-label": "Equip on", "data-equip": i },
                  on: {
                    change: () => {
                      const member = Number(picker.value);
                      picker.value = "";
                      if (Number.isInteger(member)) send({ type: "equip", item: i, member });
                    },
                  },
                },
                h("option", { attrs: { value: "", selected: true } }, "Equip on..."),
                state.party.map((_, m) =>
                  h("option", { attrs: { value: m } }, memberName(state, m)),
                ),
              );
              return h(
                "li",
                { class: "pack-item" },
                itemName(itemLabel(content, item)),
                picker,
                h(
                  "button",
                  {
                    class: "small-button",
                    attrs: { type: "button", "data-disassemble": i },
                    title: "Break it down into crafting materials. It is gone for good.",
                    on: { click: () => send({ type: "disassemble", item: i }) },
                  },
                  "Disassemble",
                ),
              );
            }),
          ),
      h(
        "div",
        { class: "pack-materials" },
        h("b", null, "Materials: "),
        materials.length > 0
          ? materials.map((m, i) =>
              h(
                "span",
                { title: index.materials.get(m.id)?.description ?? "" },
                `${i > 0 ? ", " : ""}${m.count} ${m.name}`,
              ),
            )
          : h("span", { class: "muted" }, "none"),
      ),
      h(
        "div",
        { class: "pack-surveys" },
        h("b", null, "Survey data: "),
        pack.surveys > 0 ? surveysText(pack.surveys) : h("span", { class: "muted" }, "none"),
      ),
    );
  }

  function renderFound(): void {
    const loot = session.last.filter((event) => event.type === "lootFound");
    const lines = session.log.filter((line) => line.type === "lootFound").slice(-loot.length);
    replace(
      found,
      loot.length > 0 &&
        h(
          "div",
          { class: "found-card" },
          h("b", null, "Found"),
          lines.map((line) => h("p", null, line.text)),
        ),
    );
  }

  function renderLog(): void {
    const log = session.log;
    const newest = log[log.length - 1]?.id ?? 0;
    if (newest === shownLog) return;
    for (const line of log) {
      if (line.id <= shownLog) continue;
      logList.appendChild(h("div", { class: `log-line run-${line.type}` }, line.text));
    }
    shownLog = newest;
    while (logList.childElementCount > log.length) logList.firstElementChild?.remove();
    logList.scrollTop = logList.scrollHeight;
  }

  function say(text: string): void {
    said = text;
    notice.textContent = text;
    notice.classList.add("is-on");
  }

  function refresh(): void {
    const state = session.state;
    const baseline = content.rules.run.minutes.baseline;
    clock.textContent = `Dungeon time ${clockText(state.minutes)} · a run takes about ${clockText(baseline)}`;
    clock.title = `${count(Math.round(state.minutes), "minute")} in the dungeon. The baseline is not a limit.`;
    replace(mapHost, drawMap(mapLayout(content, state, (id) => roomKnown(state, id))));
    renderRoom(state);
    renderParty(state);
    renderSupplies(state);
    renderPack(state);
    renderFound();
    renderLog();
    const text = said ?? session.refusal ?? "";
    notice.textContent = text;
    notice.classList.toggle("is-on", text !== "");
  }

  refresh();

  return {
    refresh,
    close() {
      element.remove();
    },
  };
}
