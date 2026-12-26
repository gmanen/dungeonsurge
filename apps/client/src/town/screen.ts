/**
 * The town screen: the party walks about the square, seen as in the dungeon.
 * For now it is a place to look at: no trade and no crafts yet, only the names
 * of the houses one stands before, and the way down.
 */
import type { CharacterBuild, Content, Town } from "@dungeonsurge/content";
import { h, replace } from "../dom.ts";
import { ANY_WALK_KEYS, askWalkKeys, isWalkKey, walkDirection } from "../fight/input.ts";
import type { FightRenderer } from "../fight/renderer.ts";
import { clampZoom, followCamera, ZOOM_START, zoomCamera, type Camera } from "../run/camera.ts";
import { memberKey } from "../run/keys.ts";
import { characterFigure } from "../scene/appearance.ts";
import { WORLD_HEX } from "../scene/iso.ts";
import { sceneToTown, townToScene, type TownModels, type TownPlace } from "../scene/town.ts";
import { standStill, type Bystander } from "../scene/bystander.ts";
import { folkFigure, gatherFolk, moveFolk, peopled, settled } from "./folk.ts";
import {
  atDoor,
  before,
  clear,
  doorstep,
  gather,
  heightAt,
  seenAt,
  walk,
  type Spot,
  type Walker,
} from "./walk.ts";
import { Ground, route } from "./way.ts";

export interface TownScreen {
  /** Which of the town's lights it is seen in. */
  light: string;
  /** Which way down is built (town.json), to compare them. */
  entrance: Town["entrance"]["model"];
  /** Puts the party's first somewhere, for scripted pictures; the others gather behind. */
  stand(at: Spot): void;
  /** Where the first of the party is. */
  readonly at: Spot;
  zoom(zoom: number): void;
  close(): void;
}

export interface TownScreenOptions {
  content: Content;
  root: HTMLElement;
  renderer: FightRenderer;
  town: Town;
  models: TownModels;
  party: readonly CharacterBuild[];
  light?: string;
  onDungeon(): void;
  onBack(): void;
}

/** Seconds until somebody who came into view has settled. */
const SETTLED = 2.5;
const LONGEST = 0.1;
/**
 * Whom nobody sees yet is got ready one by one, so many seconds apart. A frame takes long for each (a tenth of a second
 * on a fast machine). So it waits until the party stands still, but for those who are so near that they will soon be seen.
 */
const APART = 0.4;
const SOON = 32;
/** So near to the party a tap means the ground, whatever stands before it. */
const BESIDE = 3;
/** Milliseconds of a frame for finding out where one can walk, until that is known. */
const FINDS_OUT = 3;
/** The nearest to a place of all that `is` true for. */
function nearestOf<T extends { at: Spot }>(
  [x, y]: Spot,
  all: readonly T[],
  is: (one: T, i: number) => boolean,
): T | null {
  let [best, least]: [T | null, number] = [null, Infinity];
  all.forEach((one, i) => {
    const far = Math.hypot(one.at[0] - x, one.at[1] - y);
    if (far < least && is(one, i)) [best, least] = [one, far];
  });
  return best;
}
/** The view is a little ahead of the party: houses show their fronts to it. Before the mountain it looks up. */
const ahead = (town: Town, [right, away]: Spot): Spot => {
  const [x, y] = town.entrance.at;
  const near = Math.max(0, 1 - Math.hypot(right - x, away - y) / LOOKS_UP.from);
  return [right, away + 2.4 + (town.entrance.model === "cliff" ? LOOKS_UP.by * near : 0)];
};
const LOOKS_UP = { from: 22, by: 5 };
/** How much of the town is seen at first, in pixels of the page at a zoom of 1: from the square to the door. */
const FIRST_SIGHT = 900;

export function openTownScreen(options: TownScreenOptions): TownScreen {
  const { content, renderer, models } = options;
  let { town } = options;
  const { stage } = renderer;
  const built = new Set(models.keys());
  const names = Object.keys(town.lights);
  let light = options.light && town.lights[options.light] ? options.light : town.light;

  const together = (at: Spot): Walker[] => gather(town, built, at, options.party.length);
  let party = together(town.start);
  let folk = gatherFolk(town);
  /** Those who stand have been made still, once hair and arms had come to rest. */
  const still = new Map<string, Bystander>();
  const shown = new Map<string, number>();
  let time = 0;
  const point = (at: Spot): { x: number; y: number } => {
    const [x, z] = townToScene(at);
    return { x: x * WORLD_HEX, y: z * WORLD_HEX };
  };
  let camera: Camera = { ...point(ahead(town, town.start)), zoom: ZOOM_START };
  /** Where the first walks to, one place after the other. */
  let way: Spot[] = [];
  /** Where one can walk. It is found out a little in every frame, so that no tap has to wait for it. */
  let ground = new Ground(settled(town), built);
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
  const lightButton = h("button", {
    attrs: { type: "button", "data-town": "light", tabindex: -1 },
    title: "See the town at another hour",
    on: { click: () => setLight(names[(names.indexOf(light) + 1) % names.length]!) },
  });
  const back = h(
    "button",
    { attrs: { type: "button", "data-town": "back" }, on: { click: options.onBack } },
    "Back",
  );
  const element = h(
    "div",
    { class: "play world-screen" },
    host,
    h(
      "div",
      { class: "world-right" },
      h("div", { class: "run-place" }, where),
      h("div", { class: "world-buttons" }, lightButton, back),
    ),
    h("div", { class: "world-bottom" }, near, h("div", { class: "world-offers" }, down), hint),
  );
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
  const dwellers = town.folk.map(folkFigure);
  /** Whether somebody here may be in the picture. Shadows are long. */
  const inView = (at: Spot): boolean => {
    const view = host.getBoundingClientRect();
    const room = 4 * WORLD_HEX * camera.zoom;
    const { x, y } = renderer.pagePoint(point(at));
    return (
      x > view.left - room && x < view.right + room && y > view.top - room && y < view.bottom + room
    );
  };
  // Only who is seen on arrival is waited for. The others come afterwards, one by one.
  renderer.setCamera(camera);
  void stage.prepare([
    ...options.party.map((build) => characterFigure(content, build)),
    ...dwellers.filter((_, i) => inView(folk[i]!.at)),
  ]);
  /** Those nobody sees yet, who are being got ready, and for how long they have been. */
  const early = new Map<string, number>();
  /** Who has been shown once is quick to show again. */
  const met = new Set<string>();
  void askWalkKeys().then((keys) => {
    hint.textContent = matchMedia("(pointer: coarse)").matches
      ? "Tap to walk · two fingers to zoom"
      : `${keys || ANY_WALK_KEYS} or a click to walk · mouse wheel to zoom`;
  });

  function onKeyDown(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey || !isWalkKey(e.code)) return;
    held.add(e.code);
    way = [];
    wanted = null;
    e.preventDefault();
  }
  const onKeyUp = (e: KeyboardEvent): void => void held.delete(e.code);
  const onBlur = (): void => held.clear();
  function onPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    if (e.pointerType === "touch") fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size > 1) {
      way = [];
      wanted = null;
      return;
    }
    const at = renderer.groundAt(e.clientX, e.clientY);
    const tapped = sceneToTown(at.x / WORLD_HEX, at.y / WORLD_HEX);
    const first = party[0]?.at;
    // Right beside the party the ground is meant: a roof before them is open there.
    const beside = first && Math.hypot(tapped[0] - first[0], tapped[1] - first[1]) < BESIDE;
    const house = beside ? null : (place?.fronts.over(tapped) ?? null);
    const goal = house ? doorstep(town, built, house) : clear(town, built, seenAt(town, tapped));
    stuck = 0;
    // Before all the ground is known: straight there, and the way as soon as it is.
    wanted = ground.ready ? null : goal;
    if (party[0]) way = ground.ready ? route(ground, party[0].at, goal) : [goal];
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

  const specs = options.party.map((build) => characterFigure(content, build));
  const stopFrames = renderer.onFrame((deltaMs) => {
    const seconds = Math.min(deltaMs / 1000, LONGEST);
    const pressed = walkDirection(held);
    // On screen y goes down; in the plan it goes away.
    // On the weakest machines nobody strolls.
    if (stage.lively)
      folk = moveFolk(town, folk, party, seconds).map((who, i) =>
        still.has(who.id) ? folk[i]! : who,
      );
    time += seconds;
    if (!ground.ready && ground.work(FINDS_OUT) && wanted && party[0]) {
      way = route(ground, party[0].at, wanted);
      wanted = null;
    }
    const was = party[0]?.at;
    party = walk(
      peopled(town, folk),
      built,
      party,
      pressed && [pressed.x, -pressed.y],
      way[0] ?? null,
      seconds,
    );
    const first = party[0];
    if (first) {
      const next = way[0];
      const near_ = way.length > 1 ? 0.4 : 0.1;
      if (next && Math.hypot(next[0] - first.at[0], next[1] - first.at[1]) < near_)
        way = way.slice(1);
      // Somebody stands there, or one does not get that near.
      const moved = was ? Math.hypot(first.at[0] - was[0], first.at[1] - was[1]) : 0;
      stuck = next && moved < seconds ? stuck + seconds : 0;
      if (stuck > 1) way = [];
      camera = followCamera(camera, point(ahead(town, first.at)), deltaMs / 1000);
      near.textContent = before(town, built, first.at)?.name ?? "";
      down.hidden = !atDoor(town, first.at);
    }
    renderer.setCamera(camera);
    renderer.setTimeScale(1);
    party.forEach((walker, i) => {
      const [x, z] = townToScene(walker.facing);
      stage.figure(memberKey(i), specs[i]!, {
        ...point(walker.at),
        high: heightAt(town, walker.at) * WORLD_HEX,
        angle: Math.atan2(z, x),
        guard: false,
        free: true,
        down: false,
      });
    });
    // Whoever is well out of view costs nothing, once they are ready.
    const seen = folk.map((who) => inView(who.at));
    if (first && ![...early.values()].some((since) => since < APART)) {
      const next = nearestOf(first.at, folk, (who, i) => !seen[i] && !met.has(who.id));
      const walks = pressed || way.length > 0;
      if (
        next &&
        (!walks || Math.hypot(next.at[0] - first.at[0], next.at[1] - first.at[1]) < SOON)
      ) {
        met.add(next.id);
        early.set(next.id, 0);
      }
    }
    let busy = false;
    folk.forEach((who, i) => {
      const stands = still.get(who.id);
      if (stands) return stands.breathe(time);
      if (seen[i]) early.delete(who.id);
      else if (!early.has(who.id)) return void shown.delete(who.id);
      met.add(who.id);
      const [x, z] = townToScene(who.facing);
      const figure = stage.figure(`folk:${who.id}`, dwellers[i]!, {
        ...point(who.at),
        angle: Math.atan2(z, x),
        guard: false,
        free: true,
        down: false,
        doing: town.folk[i]?.doing ?? null,
      });
      if (!figure.loaded) return;
      if (early.has(who.id)) early.set(who.id, early.get(who.id)! + seconds);
      if (town.folk[i]?.way && stage.lively) return void early.delete(who.id);
      const since = (shown.get(who.id) ?? 0) + deltaMs / 1000;
      shown.set(who.id, since);
      // One a frame: it takes a moment.
      if (since < SETTLED || busy) return;
      busy = true;
      early.delete(who.id);
      still.set(who.id, standStill(figure.root));
    });
    place?.show(
      party.map(({ at }) => {
        const [x, z] = townToScene(at);
        return [x, heightAt(town, at), z] as const;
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
    get light() {
      return light;
    },
    set light(next) {
      setLight(next);
    },
    get entrance() {
      return town.entrance.model;
    },
    set entrance(model) {
      town = { ...town, entrance: { ...town.entrance, model } };
      ground = new Ground(settled(town), built);
      setLight(light);
    },
    get at() {
      return party[0]?.at ?? town.start;
    },
    stand(at) {
      party = together(at);
      way = [];
      wanted = null;
      camera = { ...camera, ...point(ahead(town, at)) };
    },
    zoom(zoom) {
      camera = { ...camera, zoom };
    },
    close() {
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
