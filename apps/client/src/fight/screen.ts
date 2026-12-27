/**
 * One fight on its own: an encounter in a room of its own, with its clock,
 * pause and end. It holds no rules.
 */
import { indexContent, type CharacterBuild, type Content } from "@dungeonsurge/content";
import { hexDistance, hexFromKey, hexKey, worldToHex, type Hex } from "@dungeonsurge/core";
import type { Mixer } from "../audio/mixer.ts";
import { h, replace } from "../dom.ts";
import { createFeedbackMode } from "../feedback/mode.ts";
import type { Notes } from "../feedback/notes.ts";
import { fightSubjects } from "../feedback/subjects.ts";
import { towardsBoss } from "../run/camera.ts";
import { arenaZoom } from "../scene/iso.ts";
import type { FightChoice } from "../setup/model.ts";
import { createCard, partyOf } from "./cards.ts";
import { createClearing } from "./clear.ts";
import { endScreen } from "./end.ts";
import { encounterFight, startFight, type Fight } from "./fight.ts";
import { byTouch, isPauseKey } from "./input.ts";
import { createStick } from "./stick.ts";
import { createPausePanel } from "./pause.ts";
import { buildSetting, settingOf } from "./place.ts";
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
  notes: Notes;
  auto: boolean;
  onAuto(auto: boolean): void;
  onRetry(): void;
  onNewSeed(): void;
  onBack(): void;
}

/** The camera is this much closer than the whole arena, and follows the player this far. */
const CLOSER = 1.3;
const FOLLOW = 0.75;
/** And closer still to a boss who comes in. */
const ON_BOSS = 1.25;
const CENTRE: Hex = { q: 0, r: 0 };

export function openFightScreen(options: FightScreenOptions): FightScreen {
  const { content, root, renderer, mixer, choice } = options;
  const { stage } = renderer;
  const fight = startFight(content, encounterFight(content, choice), options.auto);
  const { arena, reserve, units } = fight.state;
  const radius = Math.max(...arena.floor.map((key) => hexDistance(CENTRE, hexFromKey(key))));
  const index = indexContent(content);
  const encounter = index.encounters.get(choice.encounter)!;
  const place = index.arenas.get(encounter.arena)!;
  const modelOf = (prop: string) => index.props.get(prop)?.model ?? "";
  const room = buildSetting(stage, modelOf, encounter, place, index.biomes.get(place.biome)!);
  const party: readonly CharacterBuild[] = choice.party;

  const host = h("div", { class: "arena-host" });
  const cards = new Map(
    Object.values(units)
      .filter((u) => u.team === "players")
      .map((u) => [u.id, createCard(u.name, u.role === "leader")]),
  );
  const stick = byTouch() ? createStick() : null;
  const view = createFightView({ content, renderer, mixer, host, fight, stick, party, cards });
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
  const { props } = settingOf(encounter, place);
  const feedback = createFeedbackMode({
    notes: options.notes,
    renderer,
    host,
    freeze(on) {
      if (on && !pause.hidden) togglePause();
      freeze(on);
    },
    subjects: (spot) => fightSubjects(content, fight.state, party, props, choice.encounter, spot),
    where({ hex }) {
      const { width, height, zoom } = stage.view;
      const leader = Object.values(fight.state.units).find((u) => u.role === "leader");
      const at = leader && fight.state.bodies[leader.id]?.pos;
      return {
        screen: "fight",
        encounter: choice.encounter,
        seed: choice.seed,
        ...(hex && { hex: hexKey(hex) }),
        ...(at && { leader: hexKey(worldToHex(at)) }),
        time: Math.round(fight.state.time),
        fighting: !fight.over,
        party: party.map((b) => b.id),
        view: { width, height, zoom },
      };
    },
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
      feedback.button,
      button("pause", "Pause", togglePause),
      button("leave", "Leave", options.onBack),
    ),
    view.boss,
    view.opening,
    view.bar,
    stick?.element,
    pause,
    feedback.element,
  );

  function freeze(on: boolean): void {
    fight.paused = on;
    view.release();
    mixer.setPaused(on);
  }
  function togglePause(): void {
    if (fight.over) return;
    freeze(!fight.paused);
    pause.hidden = !fight.paused;
  }
  const onKeyDown = (e: KeyboardEvent): void => {
    if (isPauseKey(e.code) && !e.repeat) togglePause();
  };
  window.addEventListener("keydown", onKeyDown);

  const eye = { x: 0, y: 0 };
  const clearing = createClearing(element);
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
    const zoom = arenaZoom(width, height, radius) * CLOSER;
    const give = clearing.next(
      { ...eye, width, height, zoom },
      view.partyPoints(),
      fight.paused ? 0 : deltaMs / 1000,
      view.aiming(),
      view.foe(),
      view.otherFoes(),
    );
    const coming = view.coming();
    element.classList.toggle("is-boss-coming", coming !== null);
    const seen = towardsBoss({ x: eye.x + give.x, y: eye.y + give.y, zoom }, coming, ON_BOSS);
    renderer.setCamera({ ...seen, x: seen.x + jolt.x, y: seen.y + jolt.y });
    for (const { at: flameAt, flame } of room.flames)
      stage.fire({
        ...flame,
        at: flameAt,
        radius: flame.reach ?? 2 + flame.size * 2.4,
        weight: 0.4 + flame.size * 0.65,
      });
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
      feedback.close();
      mixer.stop();
      window.removeEventListener("keydown", onKeyDown);
      view.close();
      room.dispose();
      element.remove();
    },
  };
}
