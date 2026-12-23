/**
 * The action combat test: one fight in the fully action direction, next to
 * the real time with pause it is compared with. First the choice of a fight
 * and three companions, then the fight. It holds no rules.
 */
import { indexContent, voiceFile, type Content } from "@dungeonsurge/content";
import {
  brawlMove,
  type BrawlEvent,
  type CombatEvent,
  type UnitId,
  type Vec,
} from "@dungeonsurge/core";
import {
  isWalkKey,
  skillSlotOf,
  walkDirection,
  walkKeysLabel,
  type LayoutMap,
} from "../action/input.ts";
import { cuesFor } from "../audio/cues.ts";
import { createMixer, type Mixer } from "../audio/mixer.ts";
import { loadSoundSettings, saveSoundSettings } from "../audio/settings.ts";
import { durationText } from "../action/meters.ts";
import { h, replace } from "../dom.ts";
import { monsterLooks, type ArenaRenderer } from "../fight/renderer.ts";
import { NO_HIGHLIGHTS } from "../highlights.ts";
import { createEndScreen } from "../hud/endScreen.ts";
import { unitLabels } from "../labels.ts";
import type { Point } from "../layout.ts";
import { screenToGround } from "../scene/iso.ts";
import { browserStorage } from "../setup/library.ts";
import { randomSeed } from "../setup/model.ts";
import { THEME } from "../theme.ts";
import { startBrawl, type BrawlChoice, type BrawlRun } from "./fight.ts";
import { createBrawlOverlay, SLASH_MS, type Slash, type Speech } from "./overlay.ts";
import { controls, doing } from "./words.ts";

export interface BrawlScreen {
  /** The fight on screen; null while choosing. */
  readonly run: BrawlRun | null;
  /** What is heard, for scripts. */
  readonly mixer: Mixer;
  start(choice?: Partial<BrawlChoice>): void;
  /** Where a place of the fight is on the page, for scripts. */
  pagePoint(at: Vec): Point;
  close(): void;
}

export interface BrawlScreenOptions {
  content: Content;
  root: HTMLElement;
  renderer: ArenaRenderer;
  onBack(): void;
}

/** How many companions come along. */
const COMPANIONS = 3;
/** How long a refusal stays on screen, and speech (fight seconds). */
const NOTICE_MS = 1600;
const SPEECH_SECONDS = 2.6;
/** The camera is this much closer than the whole arena, and follows the player this far. */
const CLOSER = 1.3;
const FOLLOW = 0.75;
/** From the start of a strike to the moment it lands, as a share of the movement. */
const SWING = 0.28;

export function openBrawlScreen(options: BrawlScreenOptions): BrawlScreen {
  const { content, root, renderer } = options;
  const { presets, skills } = indexContent(content);
  const [first] = content.brawl.fights;
  let choice: BrawlChoice = {
    fight: first?.id ?? "",
    companions: [...(first?.companions ?? [])],
    seed: randomSeed(),
  };
  let playing: { run: BrawlRun; stop(): void } | null = null;
  let walkKeys = "ZQSD / WASD";
  const keyboard = (navigator as Navigator & { keyboard?: { getLayoutMap?(): Promise<LayoutMap> } })
    .keyboard;
  void keyboard
    ?.getLayoutMap?.()
    .then((layout) => {
      walkKeys = walkKeysLabel(layout);
      if (!playing) showChoice();
    })
    .catch(() => undefined);

  const storage = browserStorage();
  const volumes = loadSoundSettings(storage);
  const mixer = createMixer(content, volumes);

  /** A companion's introduction, to know the voice again in a fight. */
  function introduce(preset: string | undefined): void {
    const line = content.brawl.companions.find((c) => c.preset === preset)?.lines.join?.[0];
    if (preset && line) mixer.preview(voiceFile(content, preset, line));
  }

  const volumeSliders = (onRelease?: () => void) =>
    h(
      "div",
      { class: "brawl-volumes" },
      (["voices", "effects"] as const).map((kind) => {
        const slider = h("input", {
          attrs: {
            type: "range",
            min: 0,
            max: 100,
            value: Math.round(volumes[kind] * 100),
            "data-volume": kind,
          },
          on: {
            input: () => {
              volumes[kind] = Number(slider.value) / 100;
              mixer.setVolumes(volumes);
              saveSoundSettings(storage, volumes);
            },
            change: () => {
              if (kind === "voices") onRelease?.();
            },
          },
        });
        return h("label", null, kind === "voices" ? "Voices" : "Effects", slider);
      }),
    );

  const controlsTable = () =>
    h(
      "dl",
      { class: "controls-list" },
      controls(walkKeys).map(([key, what]) => [h("dt", null, key), h("dd", null, what)]),
    );

  // --- choosing -----------------------------------------------------------------

  function showChoice(): void {
    playing?.stop();
    playing = null;
    const ready = choice.companions.length === COMPANIONS;
    replace(
      root,
      h(
        "div",
        { class: "brawl-choice" },
        h(
          "div",
          { class: "brawl-choice-card panel" },
          h("h1", null, "Action combat test"),
          h(
            "p",
            { class: "muted" },
            "You play Brakk. Your moves answer at once, enemies take turns, and your companions look after their own part of the fight.",
          ),
          h("h3", null, "Fight"),
          h(
            "div",
            { class: "brawl-options" },
            content.brawl.fights.map((f) =>
              h(
                "button",
                {
                  class: `brawl-option${f.id === choice.fight ? " is-on" : ""}`,
                  attrs: { type: "button", "data-fight": f.id },
                  on: { click: () => pick({ fight: f.id }) },
                },
                h("b", null, f.name),
                h("span", { class: "muted" }, f.description),
              ),
            ),
          ),
          h("h3", null, `Companions (${COMPANIONS})`),
          h(
            "div",
            { class: "brawl-options" },
            content.brawl.companions.map((c) => {
              const on = choice.companions.includes(c.preset);
              const build = presets.get(c.preset);
              return h(
                "button",
                {
                  class: `brawl-option${on ? " is-on" : ""}`,
                  attrs: { type: "button", "data-companion": c.preset, "aria-pressed": String(on) },
                  on: {
                    click: () => {
                      if (!on) introduce(c.preset);
                      pick({
                        companions: on
                          ? choice.companions.filter((id) => id !== c.preset)
                          : [...choice.companions, c.preset].slice(-COMPANIONS),
                      });
                    },
                  },
                },
                h("b", null, build?.name ?? c.preset),
                h("span", { class: "muted" }, c.about),
              );
            }),
          ),
          h("h3", null, "Sound"),
          h(
            "div",
            { class: "brawl-sound" },
            volumeSliders(() => introduce(choice.companions[0])),
            h(
              "div",
              { class: "brawl-voices" },
              h("span", { class: "muted" }, "Hear"),
              content.brawl.companions.map((c) =>
                h(
                  "button",
                  {
                    attrs: { type: "button", "data-voice": c.preset },
                    on: { click: () => introduce(c.preset) },
                  },
                  presets.get(c.preset)?.name ?? c.preset,
                ),
              ),
            ),
          ),
          h("h3", null, "Controls"),
          controlsTable(),
          h(
            "div",
            { class: "brawl-choice-buttons" },
            h("button", { attrs: { type: "button" }, on: { click: options.onBack } }, "← Setup"),
            h(
              "button",
              {
                class: "primary",
                attrs: { type: "button", id: "brawl-start", disabled: !ready },
                on: { click: () => start() },
              },
              ready ? "Fight" : `Pick ${COMPANIONS} companions`,
            ),
          ),
        ),
      ),
    );
  }

  function pick(change: Partial<BrawlChoice>): void {
    choice = { ...choice, ...change };
    showChoice();
  }

  // --- fighting -----------------------------------------------------------------

  function start(change: Partial<BrawlChoice> = {}): void {
    playing?.stop();
    choice = { ...choice, ...change };
    mixer.open(choice.companions);
    playing = play(startBrawl(content, choice));
  }

  function play(run: BrawlRun): { run: BrawlRun; stop(): void } {
    const scale = renderer.hexSize() * Math.sqrt(3);
    const overlay = createBrawlOverlay(renderer);
    const leaderId =
      Object.values(run.state.combat.units).find((u) => u.role === "leader")?.id ?? "";
    const leader = () => run.state.combat.units[leaderId];
    const party = Object.values(run.state.combat.units).filter((u) => u.team === "players");
    /** Everybody who will ever be in this fight, so that names stay put when a wave comes. */
    const everybody = [...Object.values(run.state.combat.units), ...run.state.reserve.flat()];
    const labels = unitLabels(everybody);
    const name = (id: UnitId): string => (id === leaderId ? "you" : (labels.get(id)?.name ?? id));

    const held = new Set<string>();
    let pointer: { x: number; y: number } | null = null;
    let attacking = false;
    let speech: Speech[] = [];
    let slashes: Slash[] = [];
    let notice = { text: "", until: 0 };
    let shake = 0;
    const eye = { x: 0, y: 0 };

    // --- elements
    const host = h("div", { class: "arena-host" });
    const flash = h("div", { class: "payoff-flash" });
    const noticeLine = h("div", { class: "action-notice", attrs: { role: "status" } });
    const clock = h("span", { class: "action-clock" }, "0:00");
    const openingLine = h("div", { class: "brawl-opening", attrs: { hidden: true } });
    const pausePanel = h(
      "div",
      { class: "brawl-pause", attrs: { hidden: true } },
      h("div", { class: "panel" }, h("h2", null, "Paused"), controlsTable(), volumeSliders()),
    );
    const cards = party.map((unit) => {
      const fill = h("i");
      const what = h("span", { class: "brawl-doing muted" });
      const element = h(
        "div",
        { class: `brawl-card${unit.id === leaderId ? " is-leader" : ""}` },
        h("b", null, unit.name),
        h("div", { class: "brawl-hp" }, fill),
        what,
      );
      return { id: unit.id, element, fill, what };
    });
    const slots = (leader()?.loadout ?? []).map((id, i) => {
      const sweep = h("span", { class: "cd-sweep" });
      const seconds = h("span", { class: "cd-seconds" });
      const element = h(
        "button",
        {
          class: "skill-slot",
          attrs: { type: "button", "data-skill": id, tabindex: -1 },
          title: skills.get(id)?.description ?? "",
          on: { click: () => run.press({ skill: id }) },
        },
        sweep,
        h("kbd", null, String(i + 1)),
        h("span", { class: "slot-name" }, brawlMove(content, id).name),
        seconds,
      );
      return { id, element, sweep, seconds };
    });
    const dodgeSweep = h("span", { class: "cd-sweep" });
    const dodgeSlot = h(
      "div",
      { class: "skill-slot brawl-dodge" },
      dodgeSweep,
      h("kbd", null, "Space"),
      h("span", { class: "slot-name" }, "Dodge"),
    );
    const end = createEndScreen({
      retry: () => start({ seed: choice.seed }),
      newSeed: () => start({ seed: randomSeed() }),
      back: () => showChoice(),
    });
    const element = h(
      "div",
      { class: "brawl-screen" },
      host,
      flash,
      h(
        "div",
        { class: "brawl-party" },
        cards.map((c) => c.element),
      ),
      h(
        "div",
        { class: "brawl-top" },
        clock,
        h(
          "button",
          { attrs: { type: "button", tabindex: -1 }, on: { click: togglePause } },
          "Pause",
        ),
        h(
          "button",
          { attrs: { type: "button", tabindex: -1 }, on: { click: () => showChoice() } },
          "Leave",
        ),
      ),
      openingLine,
      h(
        "div",
        { class: "brawl-bar" },
        noticeLine,
        h(
          "div",
          { class: "skill-slots" },
          slots.map((s) => s.element),
          dodgeSlot,
        ),
      ),
      pausePanel,
      end.element,
    );

    // --- input
    function togglePause(): void {
      if (run.over) return;
      run.paused = !run.paused;
      held.clear();
      attacking = false;
      pausePanel.hidden = !run.paused;
      mixer.setPaused(run.paused);
    }
    function aim(): Vec | null {
      if (!pointer) return null;
      const at = renderer.pointAt(pointer.x, pointer.y);
      return at && { x: at.x / scale, y: at.y / scale };
    }
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey || run.over) return;
      const slot = skillSlotOf(e.code);
      if (isWalkKey(e.code)) held.add(e.code);
      else if (e.code === "Space") {
        if (!e.repeat && !run.paused) run.press("dodge");
      } else if (e.code === "Escape" || e.code === "KeyP") {
        if (!e.repeat) togglePause();
      } else if (slot !== null) {
        const skill = leader()?.loadout[slot];
        if (skill && !e.repeat && !run.paused) run.press({ skill });
      } else return;
      e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent): void => void held.delete(e.code);
    const onBlur = (): void => {
      held.clear();
      attacking = false;
    };
    const onMove = (e: PointerEvent): void => {
      pointer = { x: e.clientX, y: e.clientY };
    };
    const onDown = (e: PointerEvent): void => {
      onMove(e);
      if (e.button === 0) attacking = true;
    };
    const onUp = (e: PointerEvent): void => {
      if (e.button === 0) attacking = false;
    };
    const onMenu = (e: Event): void => e.preventDefault();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    host.addEventListener("pointerdown", onDown);
    host.addEventListener("contextmenu", onMenu);

    // --- drawing
    function positions(): Map<UnitId, Point & { angle: number }> {
      const out = new Map<UnitId, Point & { angle: number }>();
      for (const [id, body] of Object.entries(run.state.bodies)) {
        const before = run.previous.bodies[id]?.pos ?? body.pos;
        const at = (a: number, b: number) => (a + (b - a) * run.blend) * scale;
        out.set(id, {
          x: at(before.x, body.pos.x),
          y: at(before.y, body.pos.y),
          angle: body.angle,
        });
      }
      return out;
    }

    function show(events: readonly BrawlEvent[]): void {
      const before = run.previous.combat;
      const after = run.state.combat;
      const spot = (id: UnitId): Point => {
        const pos = run.state.bodies[id]?.pos ?? { x: 0, y: 0 };
        return { x: pos.x * scale, y: pos.y * scale };
      };
      for (const e of events) {
        switch (e.type) {
          case "moveStarted": {
            const move = brawlMove(content, e.move);
            // The player's blow shows from its first moment; the others are seen winding up.
            if (e.unit === leaderId)
              renderer.gesture(
                e.unit,
                move.heals || move.power === 0 ? "cast" : "strike",
                Math.max(0.3, move.windup / SWING),
              );
            else if (move.brace) renderer.gesture(e.unit, "block");
            break;
          }
          case "moveStruck": {
            const move = brawlMove(content, e.move);
            const body = run.state.bodies[e.unit];
            if (!body) break;
            if (e.unit !== leaderId && !move.brace)
              renderer.gesture(e.unit, move.shot === "magic" || move.heals ? "cast" : "strike");
            if (move.shape.type === "arc" && after.units[e.unit]?.team === "players")
              slashes.push({
                at: spot(e.unit),
                angle: body.angle,
                reach: move.shape.reach,
                degrees: move.shape.degrees,
                from: performance.now(),
                heavy: move.heavy === true,
              });
            const target = e.hit[0];
            const { shape } = move;
            if (move.shot && shape.type !== "spot") {
              const end = target
                ? spot(target)
                : shape.type === "line"
                  ? {
                      x: spot(e.unit).x + Math.cos(body.angle) * shape.length * scale,
                      y: spot(e.unit).y + Math.sin(body.angle) * shape.length * scale,
                    }
                  : null;
              if (end) renderer.shoot(spot(e.unit), end, move.shot === "arrow");
            }
            const big = move.power >= content.brawl.minds.bigBlow;
            if (big && (shape.type === "spot" || shape.type === "circle")) {
              const at = shape.type === "spot" && e.at ? e.at : body.pos;
              renderer.blast(
                { x: at.x * scale, y: at.y * scale },
                shape.radius * scale,
                after.units[e.unit]?.team === "players" ? 0xff8a30 : 0xd9a066,
              );
              shake = 1;
            } else if (move.heavy && e.hit.length > 0 && e.unit === leaderId)
              shake = Math.max(shake, 0.35);
            if (move.heavy && e.hit.includes(leaderId)) shake = Math.max(shake, 0.6);
            break;
          }
          case "dodged":
            renderer.gesture(e.unit, "dodge");
            break;
          case "evaded":
            renderer.say(e.unit, "Dodged", THEME.reaction, 1);
            break;
          case "shielded":
            renderer.say(e.unit, "Shielded", THEME.reaction, 0.95);
            break;
          case "setBack":
            renderer.say(e.unit, "Set back", THEME.miss, 0.9);
            break;
          case "said": {
            const loud = e.kind === "release";
            speech = speech.filter((x) => x.unit !== e.unit);
            speech.push({
              unit: e.unit,
              text: e.text,
              loud,
              until: run.state.time + SPEECH_SECONDS,
            });
            break;
          }
          case "waveArrived":
            renderer.say(leaderId, "More are coming!", THEME.down, 1.2);
            break;
          case "refused":
            notice = { text: e.reason, until: performance.now() + NOTICE_MS };
            break;
          case "opened":
          case "answered":
          case "moveStopped":
          case "statusExpired":
          case "statusApplied":
          case "combatEnded":
            break;
          case "damaged":
            // Bleeding shows on the health bar; a number each time would bury the blows.
            if (e.kind !== "pure") renderer.animate(e, before, after, 260);
            break;
          case "paidOff":
            flash.classList.remove("is-on");
            void flash.offsetWidth;
            flash.classList.add("is-on");
            renderer.animate(e, before, after, 500);
            break;
          default:
            renderer.animate(e as CombatEvent, before, after, 260);
        }
      }
    }

    function updateHud(): void {
      const { state } = run;
      const { time } = state;
      const body = state.bodies[leaderId];
      for (const card of cards) {
        const unit = state.combat.units[card.id];
        if (!unit) continue;
        card.fill.style.width = `${Math.max(0, (unit.hp / unit.maxHp) * 100).toFixed(1)}%`;
        card.element.classList.toggle("is-low", unit.hp < unit.maxHp * 0.35);
        card.element.classList.toggle("is-down", unit.downed);
        card.element.classList.toggle("is-talking", mixer.speaking.has(card.id));
        const text = card.id === leaderId ? "You" : doing(content, state, card.id, name);
        if (card.what.textContent !== text) card.what.textContent = text;
      }
      for (const slot of slots) {
        const left = Math.max(0, (body?.ready[slot.id] ?? 0) - time);
        const whole = brawlMove(content, slot.id).cooldown ?? 1;
        slot.sweep.style.setProperty(
          "--cd",
          `${Math.min(360, (left / whole) * 360).toFixed(0)}deg`,
        );
        const text = left > 0 ? String(Math.ceil(left)) : "";
        if (slot.seconds.textContent !== text) slot.seconds.textContent = text;
        slot.element.classList.toggle("is-dim", left > 0);
        slot.element.classList.toggle("is-open", state.opening?.skill === slot.id);
      }
      const dodge = content.brawl.player.dodge;
      const wait = Math.max(0, (body?.dodgeReadyAt ?? 0) - time) / (dodge.seconds + dodge.cooldown);
      dodgeSweep.style.setProperty("--cd", `${(wait * 360).toFixed(0)}deg`);
      const { opening } = state;
      openingLine.hidden = opening === null;
      if (opening) {
        const key = slots.findIndex((s) => s.id === opening.skill) + 1;
        const text = `${labels.get(opening.on)?.name ?? "An enemy"} is open: ${brawlMove(content, opening.skill).name} (${key})`;
        if (openingLine.textContent !== text) openingLine.textContent = text;
      }
      const text = `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, "0")}`;
      if (clock.textContent !== text) clock.textContent = text;
      const said = performance.now() < notice.until ? notice.text : "";
      if (noticeLine.textContent !== said) noticeLine.textContent = said;
      end.update(state.combat, choice.seed, labels, run.over, durationText(time));
    }

    const model = () => ({
      content,
      view: run.state.combat,
      highlights: NO_HIGHLIGHTS,
      inspected: null,
      focus: null,
      hoverHex: null,
      speed: 1,
      statusLetters: true,
      party: party.flatMap((u) => presets.get(u.sourceId) ?? []),
    });

    let shown = run.state;
    const stopFrames = renderer.onFrame((deltaMs) => {
      const direction = walkDirection(held);
      const at = aim();
      const events = run.advance(deltaMs / 1000, {
        ...(direction ? { move: screenToGround(direction) } : {}),
        ...(at ? { aim: at } : {}),
        attack: attacking,
      });
      if (shown !== run.state) {
        shown = run.state;
        renderer.setModel(model());
      }
      if (events.length > 0) show(events);
      const pos = positions();
      renderer.setPositions(pos);
      if (events.length > 0)
        mixer.play(cuesFor(content, run.state, events), (id) => {
          const box = host.getBoundingClientRect();
          const at = pos.get(id);
          return at ? ((renderer.pagePoint(at).x - box.left) / box.width) * 2 - 1 : 0;
        });
      renderer.setTimeScale(run.paused ? 0 : 1);
      const now = performance.now();
      slashes = slashes.filter((s) => now - s.from < SLASH_MS);
      speech = speech.filter((s) => s.until > run.state.time);

      const me = pos.get(leaderId) ?? { x: 0, y: 0 };
      const ease = 1 - Math.exp(-deltaMs / 160);
      eye.x += (me.x * FOLLOW - eye.x) * ease;
      eye.y += (me.y * FOLLOW - eye.y) * ease;
      shake = Math.max(0, shake - deltaMs / 260);
      const jolt = shake * shake * 9;
      renderer.setFocus({
        x: eye.x + Math.sin(now / 17) * jolt,
        y: eye.y + Math.cos(now / 13) * jolt,
        closer: CLOSER,
      });
      overlay.draw({
        content,
        state: run.state,
        positions: pos,
        speech,
        slashes,
        now,
        aim: at && { x: at.x * scale, y: at.y * scale },
      });
      updateHud();
    });

    replace(root, element);
    renderer.setCamera(null);
    renderer.mount(host);
    renderer.setModel(model());
    renderer.setPositions(positions());
    updateHud();
    void renderer.prepare(model().party, monsterLooks(everybody));

    return {
      run,
      stop() {
        stopFrames();
        mixer.stop();
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keyup", onKeyUp);
        window.removeEventListener("blur", onBlur);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        overlay.clear();
        renderer.setFocus(null);
        renderer.setPositions(null);
        renderer.setModel(null);
        element.remove();
      },
    };
  }

  showChoice();
  return {
    get run() {
      return playing?.run ?? null;
    },
    mixer,
    start,
    pagePoint(at) {
      const scale = renderer.hexSize() * Math.sqrt(3);
      return renderer.pagePoint({ x: at.x * scale, y: at.y * scale });
    },
    close() {
      playing?.stop();
      playing = null;
      mixer.stop();
      replace(root);
    },
  };
}
