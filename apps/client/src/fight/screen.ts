/**
 * One fight on its own: an encounter in a room of its own, with its clock,
 * pause and end. It holds no rules.
 */
import type { CharacterBuild, Content } from "@dungeonsurge/content";
import {
  hexDistance,
  hexesWithin,
  hexFromKey,
  hexKey,
  type Hex,
  type HexKey,
} from "@dungeonsurge/core";
import type { Mixer } from "../audio/mixer.ts";
import { h, replace } from "../dom.ts";
import { rockAround } from "../scene/dungeon.ts";
import { arenaZoom } from "../scene/iso.ts";
import type { Stage } from "../scene/stage.ts";
import type { FightChoice } from "../setup/model.ts";
import { createCard, partyOf } from "./cards.ts";
import { endScreen } from "./end.ts";
import { encounterFight, startFight, type Fight } from "./fight.ts";
import { isPauseKey } from "./input.ts";
import { createPausePanel } from "./pause.ts";
import { monsterLooks, type FightRenderer } from "./renderer.ts";
import { createFightView } from "./view.ts";
import { clockText } from "./words.ts";

export interface FightScreen {
  readonly fight: Fight;
  close(): void;
}

export interface FightScreenOptions {
  content: Content;
  root: HTMLElement;
  renderer: FightRenderer;
  mixer: Mixer;
  choice: FightChoice;
  auto: boolean;
  onAuto(auto: boolean): void;
  onRetry(): void;
  onNewSeed(): void;
  onBack(): void;
}

/** The camera is this much closer than the whole arena, and follows the player this far. */
const CLOSER = 1.3;
const FOLLOW = 0.75;
const CENTRE: Hex = { q: 0, r: 0 };
const ROOM = { floorColor: 0xa89d94, wallColor: 0xa0958e };

/** The arena as a room: walls round its floor, and a brazier in an alcove at each corner. */
function buildRoom(stage: Stage, arena: readonly HexKey[], radius: number) {
  const r = radius + 1;
  const corners: Hex[] = [
    { q: r, r: 0 },
    { q: 0, r },
    { q: -r, r },
    { q: -r, r: 0 },
    { q: 0, r: -r },
    { q: r, r: -r },
  ];
  const floor = new Set([...arena, ...corners.map(hexKey)]);
  const rock = rockAround(floor);
  for (const at of hexesWithin(CENTRE, radius)) if (!floor.has(hexKey(at))) rock.add(hexKey(at));
  const place = stage.buildPlace(floor, rock, ROOM);
  place.setProps(corners.map((hex) => ({ model: "brazier", hex })));
  stage.fog.setOn(false);
  return place;
}

export function openFightScreen(options: FightScreenOptions): FightScreen {
  const { content, root, renderer, mixer, choice } = options;
  const { stage } = renderer;
  const fight = startFight(content, encounterFight(content, choice), options.auto);
  const { arena, reserve, units } = fight.state;
  const radius = Math.max(...arena.floor.map((key) => hexDistance(CENTRE, hexFromKey(key))));
  const room = buildRoom(stage, arena.floor, radius);
  const party: readonly CharacterBuild[] = choice.party;

  const host = h("div", { class: "arena-host" });
  const cards = new Map(
    Object.values(units)
      .filter((u) => u.team === "players")
      .map((u) => [u.id, createCard(u.name, u.role === "leader")]),
  );
  const view = createFightView({ content, renderer, mixer, host, fight, party, cards });
  const clock = h("span", { class: "fight-clock" }, "0:00");
  const pause = createPausePanel({
    mixer,
    auto: options.auto,
    onAuto: (auto) => {
      fight.auto = auto;
      options.onAuto(auto);
    },
    onResume: togglePause,
  });
  const button = (id: string, text: string, click: () => void) =>
    h("button", { attrs: { type: "button", tabindex: -1, "data-fight": id }, on: { click } }, text);
  const element = h(
    "div",
    { class: "play fight-screen" },
    host,
    view.flash,
    partyOf(cards.values()),
    h(
      "div",
      { class: "fight-top" },
      clock,
      button("pause", "Pause", togglePause),
      button("leave", "Leave", options.onBack),
    ),
    view.opening,
    view.bar,
    pause,
  );

  function togglePause(): void {
    if (fight.over) return;
    fight.paused = !fight.paused;
    view.release();
    pause.hidden = !fight.paused;
    mixer.setPaused(fight.paused);
  }
  const onKeyDown = (e: KeyboardEvent): void => {
    if (isPauseKey(e.code) && !e.repeat) togglePause();
  };
  window.addEventListener("keydown", onKeyDown);

  const eye = { x: 0, y: 0 };
  let ended = false;
  const stopFrames = renderer.onFrame((deltaMs) => {
    view.frame(deltaMs);
    for (const [id, card] of cards) card.face(stage, `unit:${id}`, id);
    const at = view.leaderPoint();
    const ease = 1 - Math.exp(-deltaMs / 160);
    eye.x += (at.x * FOLLOW - eye.x) * ease;
    eye.y += (at.y * FOLLOW - eye.y) * ease;
    const jolt = view.jolt();
    const { width, height } = renderer.screenSize();
    renderer.setCamera({
      x: eye.x + jolt.x,
      y: eye.y + jolt.y,
      zoom: arenaZoom(width, height, radius) * CLOSER,
    });
    for (const { at: flameAt, flame } of room.flames)
      stage.fire({ ...flame, at: flameAt, radius: 5, weight: 1 });
    for (const { at: holeAt, radius: wide } of room.holes) stage.shaft(holeAt, wide);
    const time = clockText(fight.state.time);
    if (clock.textContent !== time) clock.textContent = time;
    if (fight.over && !ended) {
      ended = true;
      element.append(
        endScreen(fight.state, choice.seed, {
          retry: options.onRetry,
          newSeed: options.onNewSeed,
          back: options.onBack,
        }),
      );
    }
  });

  replace(root, element);
  renderer.mount(host);
  void renderer.prepare(
    party,
    monsterLooks([...Object.values(units), ...reserve.flatMap((w) => w.units.map((u) => u.unit))]),
  );

  return {
    fight,
    close() {
      stopFrames();
      mixer.stop();
      window.removeEventListener("keydown", onKeyDown);
      view.close();
      room.dispose();
      element.remove();
    },
  };
}
