/**
 * The town screen: the party walks about the square, seen as in the dungeon.
 * For now it is a place to look at: no trade and no crafts yet, only the names
 * of the houses one stands before, and the way down.
 */
import type { CharacterBuild, Content, Opens, Town } from "@dungeonsurge/content";
import { createRng } from "@dungeonsurge/core";
import { h, replace } from "../dom.ts";
import {
  ANY_WALK_KEYS,
  askWalkKeys,
  byTouch,
  isWalkKey,
  pressed,
  USE_CODE,
  walkDirection,
} from "../fight/input.ts";
import { panelsOver, type Box } from "../fight/clear.ts";
import type { CardGear } from "../guild/equipment.ts";
import { pointsLeft } from "../guild/spend.ts";
import { CARD_FACE, CARD_SITTING, viewCard, type CardView } from "../guild/view.ts";
import { count } from "../text.ts";
import type { FightRenderer } from "../fight/renderer.ts";
import { createStick } from "../fight/stick.ts";
import { clampZoom, followCamera, ZOOM_START, zoomCamera, type Camera } from "../run/camera.ts";
import { memberKey } from "../run/keys.ts";
import { characterFigure } from "../scene/appearance.ts";
import { activityOf } from "../scene/idles.ts";
import { WORLD_HEX } from "../scene/iso.ts";
import { bubble } from "../scene/speech.ts";
import { sceneToTown, townToScene, type TownModels, type TownPlace } from "../scene/town.ts";
import { standStill, type Bystander } from "../scene/bystander.ts";
import { Company } from "./company.ts";
import { folkFigure, gatherFolk, moveFolk, peopled, settled, settledAfter } from "./folk.ts";
import {
  atDoor,
  before,
  clear,
  doorstep,
  gather,
  walk,
  wayOut,
  type Spot,
  type Walker,
} from "./walk.ts";
import { leaving } from "./leave.ts";
import { cornerMap, MAP_CODE, openMap, type OpenMap } from "./map.ts";
import { placesOf, type MapPlace } from "./places.ts";
import { signTo } from "./sign.ts";
import { Hand, type Usable } from "./use.ts";
import { Ground, route } from "./way.ts";

export interface TownScreen {
  /** Which of the town's lights it is seen in. */
  light: string;
  /** Puts the party's first somewhere, for scripted pictures; the others gather behind. */
  stand(at: Spot): void;
  /** Where the first of the party is. */
  readonly at: Spot;
  /** The party wears or knows something else now. */
  dress(party: readonly CharacterBuild[]): void;
  zoom(zoom: number): void;
  /** Where on the page a place is, or somebody of the town, for scripted taps. */
  page(at: Spot | string): { x: number; y: number };
  /** Somebody is still on their way out of a door, and not yet the player's to lead. */
  readonly leaving: boolean;
  /** What a panel of the city lies over. */
  readonly element: HTMLElement;
  close(): void;
}

/** What can lie open over the city. */
export type TownPage = Opens | { panel: "store" };

/** A sign that points somewhere: to a guild's quest board, or without one to the dungeon's door. */
export interface TownSign {
  text: string;
  board?: string;
}

export interface TownScreenOptions {
  content: Content;
  root: HTMLElement;
  renderer: FightRenderer;
  town: Town;
  models: TownModels;
  /** The player's character first. Everybody has their page on the card; as many as fit in a party walk about. */
  party: readonly CharacterBuild[];
  light?: string;
  /** The building the first of the party comes out of; without one they stand in the square. */
  from?: string | undefined;
  /** Somebody has learned something, on the card: `at` is their place in the party. Without it the card can only be looked at. */
  onBuild?: ((build: CharacterBuild, at: number) => void) | undefined;
  /** What the first of the party has on hand and can put on, on the card. Without it the card has no such page. */
  gear?: CardGear | undefined;
  /**
   * Shows a page over the city, in `host`, and says when it is `done`. Without it nothing opens: there is only the city
   * to look at. `face`: a portrait of somebody of the party.
   */
  onOpen?:
    | ((
        page: TownPage,
        host: HTMLElement,
        done: () => void,
        face: (member: number) => Node | null,
      ) => { close(): void } | null)
    | undefined;
  /** The sign for whoever is to go somewhere now; none without it. */
  sign?: (() => TownSign | null) | undefined;
  onDungeon(): void;
  onBack(): void;
}

const LONGEST = 0.1;
/** Pixels of a portrait on a page. */
const PAGE_FACE = 96;
/**
 * Whom nobody sees yet is got ready one by one, so many seconds apart. A frame takes long for each (a tenth of a second
 * on a fast machine). So it waits until the party stands still, but for those who are so near that they will soon be seen.
 */
const APART = 0.4;
const SOON = 32;
/** On their way they see further than that on a wide screen (38), and a model takes a moment to come. */
const SOON_ON_THE_WAY = 48;
const distance = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** So near to the party a tap means the ground, whatever stands before it. */
const BESIDE = 3;
/** Milliseconds of a frame for finding out where one can walk, until that is known. */
const FINDS_OUT = 3;
/** So near to a quest board nobody needs a sign to it, and so much higher up in the picture is its upper edge. */
const AT_BOARD = 4;
const BOARD_TALL = 3;
/** Seconds between two looks at where the panels lie. */
const MEASURED = 0.5;
/** The nearest to a place of all that `is` true for. */
function nearestOf<T extends { at: Spot }>(
  from: Spot,
  all: readonly T[],
  is: (one: T, i: number) => boolean,
): T | null {
  let [best, least]: [T | null, number] = [null, Infinity];
  all.forEach((one, i) => {
    const far = distance(one.at, from);
    if (far < least && is(one, i)) [best, least] = [one, far];
  });
  return best;
}
/** The view is a little ahead of the party: houses show their fronts to it. Before the mountain it looks up. */
const ahead = (town: Town, [right, away]: Spot): Spot => {
  const [x, y] = town.entrance.at;
  const near = Math.max(0, 1 - Math.hypot(right - x, away - y) / LOOKS_UP.from);
  return [right, away + 2.4 + LOOKS_UP.by * near];
};
const LOOKS_UP = { from: 22, by: 5 };
/** Whoever comes out of a house walks so far, seen from so much nearer at first. */
const OUT = 5.5;
const NEAR = 2.4;
/** How much of the town is seen at first, in pixels of the page at a zoom of 1: from the square to the door. */
const FIRST_SIGHT = 900;

export function openTownScreen(options: TownScreenOptions): TownScreen {
  const { content, renderer, models } = options;
  const { town } = options;
  const { stage } = renderer;
  const walking = options.party.slice(0, content.rules.party.size);
  const built = new Set(models.keys());
  const names = Object.keys(town.lights);
  let light = options.light && town.lights[options.light] ? options.light : town.light;

  const home = town.buildings.find(({ id }) => id === options.from);
  const exit = home ? wayOut(town, built, home, OUT) : null;
  /** Seconds since the door opened; null: nobody is coming out of one, or no longer. */
  let out: number | null = exit ? 0 : null;
  let folk = gatherFolk(town);
  /** Those who stand have been made still, once hair and arms had come to rest. */
  const still = new Map<string, Bystander>();
  const shown = new Map<string, number>();
  let time = 0;
  const point = (at: Spot): { x: number; y: number } => {
    const [x, z] = townToScene(at);
    return { x: x * WORLD_HEX, y: z * WORLD_HEX };
  };
  let camera: Camera = { ...point(ahead(town, exit?.to ?? town.start)), zoom: ZOOM_START };
  /** Where the first walks to, one place after the other. */
  let way: Spot[] = [];
  /** Where one can walk. It is found out a little in every frame, so that no tap has to wait for it. */
  const ground = new Ground(settled(town), built);
  const rng = createRng(Math.floor(Math.random() * 2 ** 31));
  const likes = walking.slice(1).map((build) => build.personality);
  /** The first, who is led by hand, and the others, who come along as they like. */
  let leader: Walker[];
  let company: Company;
  /** What the first does with things and people, when the player asks. */
  let hand: Hand;
  let party: readonly Walker[];
  function arrive(at: Spot): void {
    const all = gather(town, built, at, walking.length);
    leader = all.slice(0, 1);
    company = new Company(settled(town), built, ground, content, all, likes, rng);
    hand = new Hand(town, built, company, options.onOpen !== undefined);
    party = all;
  }
  arrive(exit?.to ?? town.start);
  let wanted: Spot | null = null;
  /** How long nothing has come of it. */
  let stuck = 0;
  /** The fingers on the ground: one walks, two draw the view nearer or farther. */
  const fingers = new Map<number, readonly [number, number]>();
  const apart = (): number => {
    const [a, b] = [...fingers.values()];
    return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
  };
  const held = new Set<string>();
  const stick = byTouch() ? createStick() : null;

  const host = h("div", { class: "world-host arena-host" });
  const where = h("span", { class: "run-where" }, town.name);
  const hint = h("p", { class: "world-hint muted small" });
  const near = h("div", { class: "run-line" });
  const down = h(
    "button",
    {
      class: "primary",
      attrs: { type: "button", "data-town": "dungeon", hidden: true },
      on: { click: options.onDungeon },
    },
    "Enter the dungeon",
  );
  /** Where the dungeon is, for whoever has yet to find it: a tap walks there. */
  const arrow = h("i", { class: "town-arrow", attrs: { "aria-hidden": "true" } });
  const signText = h("span");
  const sign = h(
    "button",
    {
      class: "town-sign",
      attrs: { type: "button", "data-town": "sign", hidden: true, tabindex: -1 },
      title: "The way there",
      on: {
        click: () => {
          const board = signBoard();
          if (board) use(board.what);
          else {
            hand.stop();
            goTo(clear(town, built, town.entrance.at));
          }
          sign.blur();
        },
      },
    },
    signText,
    arrow,
  );
  let pointing: TownSign | null = null;
  const signBoard = (): ReturnType<Hand["board"]> =>
    pointing?.board && party[0] ? hand.board(pointing.board, party[0].at) : null;
  /** Measuring the page is slow, and its panels hardly change. */
  let panels: Box[] = [];
  let signSize = { width: 0, height: 0 };
  let measured = -Infinity;
  function showSign(): void {
    pointing = options.sign?.() ?? null;
    const board = signBoard();
    const goal = board?.at ?? town.entrance.at;
    const there = board ? distance(goal, party[0]!.at) < AT_BOARD : !down.hidden;
    sign.hidden = !pointing || card !== null || out !== null || there;
    if (sign.hidden || !pointing) return;
    if (signText.textContent !== pointing.text) {
      signText.textContent = pointing.text;
      measured = -Infinity;
    }
    const screen = host.getBoundingClientRect();
    if (time - measured > MEASURED) {
      measured = time;
      panels = panelsOver(element);
      signSize = { width: sign.offsetWidth, height: sign.offsetHeight };
    }
    // Over a board, not on it.
    const door = renderer.pagePoint(point(board ? [goal[0], goal[1] + BOARD_TALL] : goal));
    const { at, angle } = signTo(
      { x: door.x - screen.left, y: door.y - screen.top },
      signSize,
      screen,
      panels,
    );
    sign.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
    arrow.style.transform = `rotate(${angle.toFixed(3)}rad)`;
  }
  /** What it does is what the first stands beside. */
  let usable: Usable | null = null;
  const useLabel = h("span");
  const useButton = h(
    "button",
    {
      class: "town-use",
      attrs: { type: "button", "data-town": "use", hidden: true, tabindex: -1 },
      on: pressed(() => usable && use(usable)),
    },
    useLabel,
    byTouch() ? null : h("kbd", null, USE_CODE.slice(-1)),
  );
  const lightButton = h("button", {
    attrs: { type: "button", "data-town": "light", tabindex: -1 },
    title: "See the town at another hour",
    on: { click: () => setLight(names[(names.indexOf(light) + 1) % names.length]!) },
  });
  /** The card or a page lies open: nobody walks meanwhile. */
  let card: CardView | null = null;
  /** The map, while it is what lies open. They walk on under it. */
  let map: OpenMap | null = null;
  /** The party as it is after what happened here, the card's owner first. */
  const people = [...options.party];
  /** Points wait to be spent: the button says so. */
  const cardPoints = h("b", { class: "card-points" });
  function showPoints(): void {
    const points = options.onBuild
      ? people.reduce((all, build) => all + pointsLeft(content, build), 0)
      : 0;
    cardPoints.hidden = points === 0;
    cardPoints.textContent = String(points);
    cardPoints.setAttribute("aria-label", `, ${count(points, "point")} to spend`);
  }
  showPoints();
  const cardButton = h(
    "button",
    {
      attrs: { type: "button", "data-town": "card", tabindex: -1 },
      title: "Your adventurer card: who you are and what you can do",
      on: {
        click: () => {
          const [owner, ...company] = people;
          if (!owner || card) return;
          onBlur();
          way = [];
          card = viewCard(element, content, owner, {
            face: () => stage.portrait(memberKey(0), CARD_FACE, CARD_SITTING),
            ...(options.gear && { gear: options.gear }),
            ...(options.onBuild && {
              company,
              onBuild: (build: CharacterBuild, at: number) => {
                people[at] = build;
                options.onBuild?.(build, at);
                showPoints();
              },
            }),
            onClose: () => (card = null),
          });
        },
      },
    },
    "Card",
    cardPoints,
  );
  /** The last portrait taken of each of the party: whoever is changing clothes has none meanwhile. */
  const faces = new Map<number, HTMLCanvasElement>();
  function face(member: number): Node | null {
    const now = stage.portrait(memberKey(member), PAGE_FACE);
    if (now) faces.set(member, now);
    const last = faces.get(member);
    if (now || !last) return now;
    const copy = h("canvas");
    [copy.width, copy.height] = [last.width, last.height];
    copy.getContext("2d")?.drawImage(last, 0, 0);
    return copy;
  }
  function open(page: TownPage): void {
    if (card || !options.onOpen) return;
    onBlur();
    way = [];
    wanted = null;
    card = options.onOpen(
      page,
      element,
      () => {
        card = null;
        hand.stop();
      },
      face,
    );
  }
  const places = placesOf(town, content);
  /** The place the sign points to, on the map. */
  function goalPlace(): MapPlace | null {
    if (!pointing) return null;
    const { board } = pointing;
    const from = party[0]?.at ?? town.start;
    return nearestOf(from, places, (p) => (board ? p.board === board : p.sort === "dungeon"));
  }
  function walkTo(place: MapPlace): void {
    const first = party[0];
    if (!first) return;
    const what = hand.marked(place, first.at);
    if (what) return use(what);
    hand.stop();
    goTo(
      place.thing ? doorstep(town, built, place.thing) : clear(town, built, [...place.at] as Spot),
    );
  }
  function showMap(): void {
    if (card || out !== null) return;
    onBlur();
    corner.element.blur();
    const place = goalPlace();
    map = openMap(element, {
      town,
      places,
      guilds: content.guilds,
      goal: place && pointing && { place, text: pointing.text },
      onGo: walkTo,
      onClose: () => (card = map = null),
    });
    card = map;
  }
  const corner = cornerMap(town, places, showMap);
  const storeButton = h(
    "button",
    {
      attrs: { type: "button", "data-town": "store", tabindex: -1 },
      title: "What you own in town: gear, supplies, materials and money",
      on: { click: () => open({ panel: "store" }) },
    },
    "Store",
  );
  const back = h(
    "button",
    { attrs: { type: "button", "data-town": "back" }, on: { click: options.onBack } },
    "Back",
  );
  const element = h(
    "div",
    { class: "play world-screen town-screen" },
    host,
    stick?.element,
    sign,
    h(
      "div",
      { class: "world-right" },
      h("div", { class: "run-place" }, where),
      h(
        "div",
        { class: "world-buttons" },
        people.length > 0 && cardButton,
        options.onOpen && storeButton,
        lightButton,
        back,
      ),
      corner.element,
    ),
    h(
      "div",
      { class: "world-bottom" },
      near,
      h("div", { class: "world-offers" }, useButton, down),
      hint,
    ),
  );
  element.classList.toggle("is-leaving", out !== null);
  replace(options.root, element);
  renderer.mount(host);
  // A phone's view is low: from as near as on a desk one would see paving and nothing else.
  camera.zoom = clampZoom(Math.min(ZOOM_START, host.getBoundingClientRect().height / FIRST_SIGHT));

  let place: TownPlace | null = null;
  function setLight(next: string): void {
    const chosen = town.lights[next];
    if (!chosen) return;
    light = next;
    place?.dispose();
    place = stage.buildTown(town, chosen, models);
    lightButton.textContent = next[0]!.toUpperCase() + next.slice(1);
    lightButton.blur();
  }
  setLight(light);
  const dwellers = town.folk.map((who) => folkFigure(who, content.bodies));
  /** Whether somebody here may be in the picture. Shadows are long. */
  const inView = (at: Spot): boolean => {
    const view = host.getBoundingClientRect();
    const room = 4 * WORLD_HEX * camera.zoom;
    const { x, y } = renderer.pagePoint(point(at));
    return (
      x > view.left - room && x < view.right + room && y > view.top - room && y < view.bottom + room
    );
  };
  // Only who is seen on arrival, or after a few steps, is waited for. The others come afterwards, one by one.
  renderer.setCamera(camera);
  let arrived = false;
  const comes = stage.prepare([
    ...walking.map((build) => characterFigure(content, build)),
    ...dwellers.filter(
      (_, i) => inView(folk[i]!.at) || distance(folk[i]!.at, exit?.to ?? town.start) < SOON,
    ),
  ]);
  void comes.then(() => (arrived = true));
  /** Those nobody sees yet, who are being got ready, and for how long they have been. */
  const early = new Map<string, number>();
  /** Who has been shown once is quick to show again. */
  const met = new Set<string>();
  void askWalkKeys().then((keys) => {
    hint.textContent = byTouch()
      ? "Walk with the stick or a tap · two fingers to zoom"
      : `${keys || ANY_WALK_KEYS} or a click to walk · mouse wheel to zoom`;
  });

  function onKeyDown(e: KeyboardEvent): void {
    if (card || e.ctrlKey || e.metaKey || e.altKey) return;
    const writing = e.target instanceof Element && e.target.closest("input, textarea, select");
    if (e.code === MAP_CODE && !e.shiftKey && !writing) {
      e.preventDefault();
      if (!e.repeat) showMap();
      return;
    }
    if (e.code === USE_CODE && !e.repeat && usable) use(usable);
    if (!isWalkKey(e.code)) return;
    held.add(e.code);
    way = [];
    wanted = null;
    e.preventDefault();
  }
  const onKeyUp = (e: KeyboardEvent): void => void held.delete(e.code);
  const onBlur = (): void => {
    held.clear();
    stick?.release();
  };
  /** Whoever still holds a key or the stick when they use something stays there, until they walk anew. */
  let heldOn = false;
  function goTo(goal: Spot): void {
    const first = party[0];
    if (!first) return;
    stuck = 0;
    // Before all the ground is known: straight there, and the way as soon as it is.
    wanted = ground.ready ? null : goal;
    way = ground.ready ? route(ground, hand.from(first.at), goal) : [goal];
  }
  function use(what: Usable): void {
    const first = party[0];
    if (!first) return;
    const goal = hand.use(what, first, folk);
    if (distance(goal, first.at) < 0.1) [way, wanted] = [[], null];
    else goTo(goal);
    heldOn = true;
    useButton.blur();
  }
  function onPointerDown(e: PointerEvent): void {
    if (e.button !== 0 || out !== null) return;
    if (e.pointerType === "touch") fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size > 1) {
      way = [];
      wanted = null;
      return;
    }
    const at = renderer.groundAt(e.clientX, e.clientY);
    const tapped = sceneToTown(at.x / WORLD_HEX, at.y / WORLD_HEX);
    // Right beside the party the ground is meant, or what stands on it: a roof before them is open there.
    const beside = party.some(({ at }) => distance(tapped, at) < BESIDE);
    const on = place?.fronts.over(tapped, beside ? hand.has : undefined) ?? null;
    const what = hand.tapped(tapped, on, folk);
    if (what) return use(what);
    const house = beside ? null : on;
    goTo(house ? doorstep(town, built, house) : clear(town, built, tapped));
    hand.stop();
  }
  function onPointerMove(e: PointerEvent): void {
    if (!fingers.has(e.pointerId)) return;
    const was = apart();
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (was > 0) camera = { ...camera, zoom: clampZoom((camera.zoom * apart()) / was) };
  }
  const onPointerEnd = (e: PointerEvent): void => void fingers.delete(e.pointerId);
  function onWheel(e: WheelEvent): void {
    e.preventDefault();
    camera = zoomCamera(camera, e.deltaY);
  }
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  host.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerEnd);
  window.addEventListener("pointercancel", onPointerEnd);
  host.addEventListener("wheel", onWheel, { passive: false });

  const specs = walking.map((build) => characterFigure(content, build));
  const stopFrames = renderer.onFrame((deltaMs) => {
    const seconds = Math.min(deltaMs / 1000, LONGEST);
    const pushed = out === null && !card ? (walkDirection(held) ?? stick?.way() ?? null) : null;
    heldOn &&= pushed !== null && !hand.idle;
    const pressed = heldOn ? null : pushed;
    if (pressed) {
      hand.stop();
      // Whoever walks by hand has done with where a tap was leading.
      way = [];
      wanted = null;
    }
    // On screen y goes down; in the plan it goes away.
    // On the weakest machines nobody strolls.
    if (stage.lively)
      folk = moveFolk(town, folk, party, seconds).map((who, i) =>
        still.has(who.id) || who.id === company.answer?.who ? folk[i]! : who,
      );
    time += seconds;
    if (!ground.ready && ground.work(FINDS_OUT) && wanted && party[0]) {
      way = route(ground, party[0].at, wanted);
      wanted = null;
    }
    const was = party[0]?.at;
    const people = peopled(town, folk);
    const led = leader[0] && hand.step(leader[0], folk, way.length === 0, seconds);
    leader = led
      ? [led]
      : walk(people, built, leader, pressed && [pressed.x, -pressed.y], way[0] ?? null, seconds);
    const first = leader[0];
    if (first)
      company.step(people, first, was ? distance(first.at, was) > seconds : false, folk, seconds);
    const page = hand.takePage();
    if (page) {
      map?.close();
      open(page);
    }
    party = [...leader, ...company.walkers];
    if (first) {
      const next = way[0];
      const near_ = way.length > 1 ? 0.4 : 0.1;
      if (next && Math.hypot(next[0] - first.at[0], next[1] - first.at[1]) < near_)
        way = way.slice(1);
      // Somebody stands there, or one does not get that near.
      const moved = was ? Math.hypot(first.at[0] - was[0], first.at[1] - was[1]) : 0;
      stuck = next && !led && moved < seconds ? stuck + seconds : 0;
      if (stuck > 1) way = [];
      camera = followCamera(camera, point(ahead(town, first.at)), deltaMs / 1000);
      near.textContent = hand.line ?? before(town, built, first.at)?.name ?? "";
      usable = card || out !== null ? null : hand.near(first.at, folk);
      useButton.hidden = !usable;
      if (usable) useLabel.textContent = usable.label;
      down.hidden = !atDoor(town, first.at);
    }
    let seenOf = 1;
    let view = camera;
    if (out !== null && exit && first) {
      // They wait behind the door until everybody can be seen.
      if (arrived) out += seconds;
      const now = leaving(exit.from, exit.to, out);
      leader = [{ at: now.at, facing: now.facing }];
      party = [...leader, ...company.walkers];
      seenOf = now.seen;
      const near = 1 + (NEAR - 1) * (1 - now.far * now.far * (3 - 2 * now.far));
      camera = { ...camera, ...point(ahead(town, now.at)) };
      view = { ...camera, zoom: camera.zoom * near };
      if (now.far >= 1) {
        out = null;
        element.classList.remove("is-leaving");
      }
    }
    renderer.setCamera(view);
    showSign();
    if (party[0]) {
      const { at, facing } = party[0];
      corner.show({ at, facing, way }, goalPlace());
      map?.show({ at, facing, way });
    }
    renderer.setTimeScale(1);
    const { words, answer } = company;
    const say = (key: string, at: Spot, height: number): void => {
      if (words)
        stage.hud.add(4, (pen) => pen.plates([bubble(stage, key, words.text, point(at), height)]));
    };
    party.forEach((walker, i) => {
      const [x, z] = townToScene(walker.facing);
      const figure = stage.figure(memberKey(i), specs[i]!, {
        ...point(walker.at),
        fade: i === 0 ? seenOf : 1,
        angle: Math.atan2(z, x),
        guard: false,
        free: true,
        down: false,
        doing: activityOf(i === 0 ? hand.doing : company.walkers[i - 1]?.doing),
      });
      if (words?.by === i) say(memberKey(i), walker.at, figure.height);
    });
    // Whoever is well out of view costs nothing, once they are ready.
    const seen = folk.map((who) => inView(who.at));
    if (first && ![...early.values()].some((since) => since < APART)) {
      const next = nearestOf(first.at, folk, (who, i) => !seen[i] && !met.has(who.id));
      const walks = pressed || way.length > 0;
      if (next && (!walks || distance(next.at, first.at) < SOON_ON_THE_WAY)) {
        met.add(next.id);
        early.set(next.id, 0);
      }
    }
    let busy = false;
    folk.forEach((who, i) => {
      const answers = answer?.who === who.id ? answer : null;
      if (answers) {
        // It turns to whoever greets it, and goes back to what it did.
        still.get(who.id)?.dispose();
        still.delete(who.id);
        shown.set(who.id, 0);
      }
      const stands = still.get(who.id);
      if (stands) return stands.breathe(time);
      if (seen[i]) early.delete(who.id);
      else if (!early.has(who.id)) return void shown.delete(who.id);
      met.add(who.id);
      const [x, z] = townToScene(answers?.facing ?? who.facing);
      const figure = stage.figure(`folk:${who.id}`, dwellers[i]!, {
        ...point(who.at),
        angle: Math.atan2(z, x),
        guard: false,
        free: true,
        down: false,
        doing: answers ? answers.doing : (town.folk[i]?.doing ?? null),
        whole: true,
      });
      if (words?.by === who.id) say(who.id, who.at, figure.height);
      if (answers) return;
      // Shown from the frame after: one long frame must not make somebody still whom nobody has seen yet.
      if (!figure.loaded || !figure.root.visible) return;
      if (early.has(who.id)) early.set(who.id, early.get(who.id)! + seconds);
      if (town.folk[i]?.way && stage.lively) return void early.delete(who.id);
      const since = (shown.get(who.id) ?? 0) + deltaMs / 1000;
      shown.set(who.id, since);
      // One a frame: it takes a moment.
      if (since < settledAfter(town.folk[i]!) || busy) return;
      busy = true;
      early.delete(who.id);
      still.set(who.id, standStill(figure.root));
    });
    place?.show(
      party.map(({ at }) => {
        const [x, z] = townToScene(at);
        return [x, 0, z] as const;
      }),
      seconds,
    );
    for (const flame of place?.flames ?? [])
      stage.fire({
        at: flame.at,
        size: flame.size,
        radius: flame.reach,
        weight: 1,
        // Painted light: the town knows no other lamps.
        onWall: [0, 0],
      });
  });

  return {
    element,
    get light() {
      return light;
    },
    set light(next) {
      setLight(next);
    },
    get at() {
      return party[0]?.at ?? town.start;
    },
    stand(at) {
      arrive(at);
      way = [];
      wanted = null;
      camera = { ...camera, ...point(ahead(town, at)) };
    },
    dress(next) {
      next.forEach((build, i) => {
        people[i] = build;
        specs[i] = characterFigure(content, build);
      });
      showPoints();
    },
    zoom(zoom) {
      camera = { ...camera, zoom };
    },
    page(at) {
      const place = typeof at === "string" ? folk.find(({ id }) => id === at)?.at : at;
      return renderer.pagePoint(point(place ?? town.start));
    },
    get leaving() {
      return out !== null;
    },
    close() {
      card?.close();
      stopFrames();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
      for (const who of still.values()) who.dispose();
      place?.dispose();
      element.remove();
    },
  };
}
