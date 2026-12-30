/**
 * The map of the town, drawn from its plan as it is walked: up is away from the camera. Large on a page of its own
 * (`openMap`), with every place marked and listed, and small in the corner, round the party (`cornerMap`).
 */
import type { Town } from "@dungeonsurge/content";
import { h } from "../dom.ts";
import { byTouch } from "../fight/input.ts";
import { layLabels, nearestDot, spread, type Dot, type MapPlace } from "./places.ts";
import { openSheet } from "./sheet.ts";
import { footprint, type Spot } from "./walk.ts";

export const MAP_CODE = "Tab";

const SVG = "http://www.w3.org/2000/svg";
/** What of the plan is on the map: from the left, from above, wide, high. */
const VIEW = { left: -102, top: -17, wide: 204, high: 120 };
/** Pixels between the middles of two marks on the large map, and how far off a mouse or a finger may point. */
const MARK = { mouse: 31, touch: 25 };
const REACH = { mouse: 20, touch: 30 };
/** How many pixels of the small map a step of the plan is: a phone has a smaller one. */
const CORNER = { mouse: 2.6, touch: 2 };

const n = (value: number): string => String(Math.round(value * 100) / 100);

function s(
  tag: string,
  attrs: Record<string, string | number>,
  ...children: Element[]
): SVGElement {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, String(value));
  element.append(...children);
  return element;
}

const circle = ([x, y]: readonly [number, number], r: number): string =>
  `M${n(x - r)} ${n(-y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0z`;

/** What a building or a wall stands on. */
function outline(id: string, [x, y]: Spot, turn: number): string {
  const size = footprint(id);
  if (!size) return "";
  const a = (turn * Math.PI) / 180;
  const corner = (u: number, v: number): string =>
    `${n(x + u * Math.cos(a) - v * Math.sin(a))} ${n(-(y + u * Math.sin(a) + v * Math.cos(a)))}`;
  const [w, d] = size;
  return `M${corner(-w, -d)}L${corner(w, -d)}L${corner(w, d)}L${corner(-w, d)}z`;
}

/** The ground, the ways, the walls and the houses. */
function drawTown(town: Town): SVGElement {
  const all = (of: readonly { id: string; at: Spot; turn: number }[]): string =>
    of.map(({ id, at, turn }) => outline(id, at, turn)).join("");
  const background = town.background.map(({ model: id, at, turn }) => ({ id, at, turn }));
  const some = (is: RegExp): string => all(background.filter(({ id }) => is.test(id)));
  const [x, y] = town.entrance.at;
  const { round } = town.edge;
  const trees = town.props.filter(({ model }) => model === "tree");
  // The mountain's foot, a little uneven.
  const foot = [-102, -84, -66, -49, -33, -19, -11, 11, 19, 34, 48, 67, 83, 102];
  const rock = foot.map((u, i) => {
    const forward = Math.abs(u) === 11 ? 1 : Math.abs(u) === 19 ? 7 : i % 2 ? 1.5 : 4;
    return `L${n(x + u)} ${n(-y + forward)}`;
  });
  return s(
    "svg",
    {
      viewBox: `${VIEW.left} ${VIEW.top} ${VIEW.wide} ${VIEW.high}`,
      class: "town-plan",
      "aria-hidden": "true",
    },
    s("path", { class: "plan-city", d: circle(town.entrance.at, round + 3) }),
    s("path", {
      class: "plan-lawn",
      d: town.lawns.map(([u, v, wide]) => circle([u, v], wide)).join(""),
    }),
    ...town.paths.map(({ way, wide }) =>
      s("polyline", {
        class: "plan-way",
        points: way.map(([u, v]) => `${n(u)},${n(-v)}`).join(" "),
        "stroke-width": n(wide * 2),
      }),
    ),
    s("path", { class: "plan-tree", d: trees.map(({ at }) => circle(at, 1.7)).join("") }),
    s("path", { class: "plan-house", d: some(/^house-/) }),
    s("path", { class: "plan-wall", d: some(/^(guild-|rampart|tower)/) }),
    s("path", {
      class: "plan-hall",
      d: all([...town.buildings, ...town.stalls]) + some(/^smiths-/),
    }),
    s("path", { class: "plan-rock", d: `M-140 -60L-140 4${rock.join("")}L140 4L140 -60z` }),
  );
}

/** What each kind of place is marked with, drawn on 24 by 24. */
const SIGNS: Readonly<Record<string, string>> = {
  dungeon: "M4 21V11a8 8 0 0 1 16 0v10h-4v-9a4 4 0 0 0-8 0v9z",
  guild: "M5 3h14v13l-7 5-7-5z",
  shop: "M9 3h6l-1.6 3.4C17.500 8.200 20 12 20 15.500 20 19.400 17 21 12 21s-8-1.600-8-5.500C4 12 6.500 8.200 10.600 6.400z",
  quests: "M5 3h14v18l-3.500-2-3.500 2-3.500-2L5 21zM8 7v2h8V7zM8 11.500v2h8v-2z",
  craft: "M4 3h11l5 4.500-3 1.500-2-1h-2v13H9V8H4z",
  market: "M3 4h18l1 6a3 3 0 0 1-3 2v8H5v-8a3 3 0 0 1-3-2zM8 13v4h8v-4z",
  house: "M12 3l10 9h-3v9h-5v-6h-4v6H5v-9H2z",
  inn: "M4 6h12v3h2.500A2.500 2.500 0 0 1 21 11.500v3a2.500 2.500 0 0 1-2.500 2.500H16v3H4zM16 11v4h2.500v-4z",
  "city-bank": "M12 2l10 6v2H2V8zM4 11h3v7H4zM10.500 11h3v7h-3zM17 11h3v7h-3zM2 19h20v3H2z",
};

function markOf({ id, sort }: MapPlace): HTMLElement {
  const picture = s(
    "svg",
    { viewBox: "0 0 24 24", "aria-hidden": "true" },
    s("path", { d: SIGNS[id] ?? SIGNS[sort]!, "fill-rule": "evenodd" }),
  );
  return h("i", { class: `map-mark is-${sort}` }, picture);
}

/** Where on the plan's picture a place is, as shares of its width and height. */
const share = ([x, y]: Spot): Dot => ({
  x: (x - VIEW.left) / VIEW.wide,
  y: (-y - VIEW.top) / VIEW.high,
});
const partyMark = (): HTMLElement =>
  h("i", { class: "map-party", attrs: { "aria-hidden": "true" } });
const turned = ([x, y]: Spot): string => `rotate(${n((Math.atan2(x, y) * 180) / Math.PI)}deg)`;

export interface MapState {
  at: Spot;
  facing: Spot;
  /** The places they walk to, one after the other. */
  way: readonly Spot[];
}

/** Where whoever has something to do is to go. */
export interface MapGoal {
  place: MapPlace;
  text: string;
}

export interface OpenMap {
  show(state: MapState): void;
  close(): void;
}

export function openMap(
  host: HTMLElement,
  options: {
    town: Town;
    places: readonly MapPlace[];
    guilds: readonly { id: string; name: string }[];
    goal: MapGoal | null;
    onGo(place: MapPlace): void;
    onClose(): void;
  },
): OpenMap {
  const { town, places, guilds, goal } = options;
  const touch = byTouch();
  const sheet = openSheet(host, {
    title: `Map of ${town.name.toLowerCase()}`,
    onClose: () => {
      window.removeEventListener("keydown", onKey, true);
      sized.disconnect();
      options.onClose();
    },
  });
  function onKey(e: KeyboardEvent): void {
    // With Shift it goes from one button to the other, as everywhere.
    if (e.code !== MAP_CODE || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) sheet.close();
  }
  window.addEventListener("keydown", onKey, true);

  function go(place: MapPlace): void {
    sheet.close();
    options.onGo(place);
  }

  let picked = -1;
  const marks = places.map((place, i) => {
    const mark =
      place.sort === "guild" ? h("b", { class: "map-guild" }, place.name) : markOf(place);
    if (goal?.place === place) mark.classList.add("is-goal");
    mark.dataset["place"] = String(i);
    return mark;
  });
  const row = (place: MapPlace): HTMLElement =>
    h(
      "button",
      {
        class: "map-row",
        attrs: { type: "button", "data-map-go": place.id },
        on: {
          click: () => go(place),
          pointerenter: (e) => e.pointerType === "mouse" && pick(places.indexOf(place)),
          focus: () => pick(places.indexOf(place)),
        },
      },
      markOf(place),
      h(
        "span",
        null,
        place.sort === "guild" ? "Hall" : place.name,
        goal?.place === place && !place.name.startsWith(goal.text) && h("em", null, goal.text),
      ),
    );
  const rows = places.map(row);
  const group = (name: string, guild: string | null): HTMLElement =>
    h(
      "section",
      null,
      h("h3", null, name),
      rows.filter((_, i) => places[i]!.guild === guild),
    );

  const name = h("strong");
  const walkThere = h(
    "button",
    {
      class: "primary",
      attrs: { type: "button", "data-map": "go" },
      on: {
        click: () => {
          const place = places[picked];
          if (place) go(place);
        },
      },
    },
    "Walk there",
  );
  const hint = h(
    "span",
    { class: "muted" },
    touch
      ? "Tap a mark to see what it is, or a name to walk there."
      : "Click a mark or a name to walk there.",
  );
  const does = h("span", { class: "muted" });
  const said = h("p", { class: "map-said" }, h("span", null, name, " ", does), walkThere, hint);
  function pick(i: number): void {
    marks[picked]?.classList.remove("is-picked");
    rows[picked]?.classList.remove("is-picked");
    picked = i;
    marks[i]?.classList.add("is-picked");
    rows[i]?.classList.add("is-picked");
    const place = places[i];
    const guild = place?.sort !== "guild" && guilds.find(({ id }) => id === place?.guild);
    name.textContent = place ? place.name + (guild ? `, ${guild.name}` : "") : "";
    does.textContent = place?.does ?? "";
    walkThere.hidden = !place || !touch;
    hint.hidden = place !== undefined;
  }
  pick(-1);

  /** Those with a mark of their own; the halls have their guild's name. */
  const marked = places.flatMap(({ sort }, i) => (sort === "guild" ? [] : [i]));
  const named = places.flatMap(({ sort }, i) => (sort === "guild" ? [i] : []));
  let dots: Dot[] = [];
  const pointed = (e: PointerEvent | MouseEvent, reach: number): number => {
    const on = e.target instanceof Element && e.target.closest<HTMLElement>("[data-place]");
    if (on) return Number(on.dataset["place"]);
    const box = map.getBoundingClientRect();
    const at = { x: e.clientX - box.left, y: e.clientY - box.top };
    return marked[nearestDot(dots, at, reach)] ?? -1;
  };
  /** What was pressed with last: a finger picks first, and walks there with the second tap. */
  let kind = "mouse";
  const me = partyMark();
  const plan = drawTown(town);
  const line = s("polyline", { class: "plan-route" });
  plan.append(line);
  const map = h(
    "div",
    {
      class: "town-map",
      attrs: { "data-town-map": "" },
      on: {
        pointerdown: (e) => (kind = e.pointerType),
        pointermove: (e) => {
          if (e.pointerType !== "mouse") return;
          const i = pointed(e, REACH.mouse);
          map.classList.toggle("is-on", i >= 0);
          if (i !== picked) pick(i);
        },
        click: (e) => {
          const finger = kind === "touch";
          const i = pointed(e, finger ? REACH.touch : REACH.mouse);
          if (i >= 0 && (!finger || i === picked)) go(places[i]!);
          else pick(i);
        },
      },
    },
    plan,
    marks,
    me,
  );
  sheet.body.classList.add("map-body");
  sheet.body.append(
    h("div", { class: "map-side" }, map, said),
    h(
      "nav",
      { class: "map-list", attrs: { "aria-label": "Places" } },
      group("Around the square", null),
      guilds.map(({ id, name }) => group(name, id)),
    ),
  );

  function lay(): void {
    const size = { wide: map.clientWidth, high: map.clientHeight };
    const middle = (i: number): Dot => {
      const { x, y } = share(places[i]!.at);
      return { x: x * size.wide, y: y * size.high };
    };
    const least = touch ? MARK.touch : MARK.mouse;
    dots = spread(marked.map(middle), least);
    const labels = named.map((i) => {
      const { offsetWidth: wide, offsetHeight: high } = marks[i]!;
      return { ...middle(i), wide, high };
    });
    const put = (i: number, { x, y }: Dot): void => {
      marks[i]!.style.left = `${n(x)}px`;
      marks[i]!.style.top = `${n(y)}px`;
    };
    dots.forEach((dot, k) => put(marked[k]!, dot));
    layLabels(labels, dots, least / 2, size).forEach((at, k) => put(named[k]!, at));
  }
  const sized = new ResizeObserver(lay);
  sized.observe(map);
  lay();

  return {
    show({ at, facing, way }) {
      const { x, y } = share(at);
      me.style.left = `${n(x * 100)}%`;
      me.style.top = `${n(y * 100)}%`;
      me.style.transform = turned(facing);
      const route =
        way.length > 0 ? [at, ...way].map(([u, v]) => `${n(u)},${n(-v)}`).join(" ") : "";
      if (line.getAttribute("points") !== route) line.setAttribute("points", route);
    },
    close: sheet.close,
  };
}

/** The town round the party, in the corner; a tap opens the large map. */
export function cornerMap(
  town: Town,
  places: readonly MapPlace[],
  onOpen: () => void,
): { element: HTMLElement; show(state: MapState, goal: MapPlace | null): void } {
  const marks = places
    .filter(({ sort }) => sort !== "guild")
    .map((place) => {
      const mark = markOf(place);
      const { x, y } = share(place.at);
      mark.style.left = `${n(x * 100)}%`;
      mark.style.top = `${n(y * 100)}%`;
      return { place, mark };
    });
  const scale = byTouch() ? CORNER.touch : CORNER.mouse;
  const [wide, high] = [VIEW.wide * scale, VIEW.high * scale];
  const layer = h(
    "span",
    { class: "corner-plan", style: { width: `${wide}px`, height: `${high}px` } },
    drawTown(town),
    marks.map(({ mark }) => mark),
  );
  const me = partyMark();
  const element = h(
    "button",
    {
      class: "town-corner",
      attrs: { type: "button", "data-town": "map", "aria-label": "Map of the town", tabindex: -1 },
      title: "Where everything is",
      on: { click: onOpen },
    },
    h("span", { class: "corner-window" }, layer, me),
    h("span", { class: "corner-name" }, "Map", !byTouch() && h("kbd", null, MAP_CODE)),
  );
  let shown = "";
  let marked: MapPlace | null = null;
  return {
    element,
    show({ at, facing }, goal) {
      if (goal !== marked) {
        marked = goal;
        for (const { place, mark } of marks) mark.classList.toggle("is-goal", place === goal);
      }
      const { x, y } = share(at);
      const now = `translate(${(-x * wide).toFixed(1)}px, ${(-y * high).toFixed(1)}px)`;
      const turn = turned(facing);
      if (shown === now + turn) return;
      shown = now + turn;
      layer.style.transform = now;
      me.style.transform = turn;
    },
  };
}
