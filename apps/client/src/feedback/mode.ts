/**
 * Feedback while playing: the game stands still, a click picks something, and
 * what is written about it is kept with a picture of the view. The screens
 * say what a click may be on and where the player is.
 */
import { h, replace } from "../dom.ts";
import type { FightRenderer } from "../fight/renderer.ts";
import type { Point } from "../layout.ts";
import type { Spot } from "../scene/pick.ts";
import { count } from "../text.ts";
import { createWriter } from "./cards.ts";
import { isOpen, noteId, type Notes, type Subject, type Where } from "./notes.ts";

export interface FeedbackOptions {
  notes: Notes;
  renderer: FightRenderer;
  /** The canvas's place: a click there picks. */
  host: HTMLElement;
  /** Stops the game, or lets it go on. */
  freeze(on: boolean): void;
  /** What a click may be meant for, the likeliest first. */
  subjects(spot: Spot): Subject[];
  where(spot: Spot): Where;
}

export interface FeedbackMode {
  /** Opens the mode; hidden where no note can be kept. */
  readonly button: HTMLElement;
  /** Goes over the whole screen. */
  readonly element: HTMLElement;
  readonly on: boolean;
  close(): void;
}

/** Not near the walking keys. Escape leaves. */
const KEY = "F2";
/** Pixels across a picture: enough to see a buckle, light enough for a phone's connection. */
const WIDEST = 1600;

interface Picked {
  id: string;
  /** On the ground: the mark stays on it whatever the camera does. */
  at: Point;
  where: Where;
  subject: Subject;
  picture: Promise<Blob | null>;
}

export function createFeedbackMode(options: FeedbackOptions): FeedbackMode {
  const { notes, renderer, host } = options;
  const { stage } = renderer;
  let on = false;
  let picked: Picked | null = null;

  const pin = h("div", { class: "fb-pin", attrs: { hidden: true, "aria-hidden": "true" } });
  const hint = h("p", { attrs: { role: "status" } });
  const choices = h("div", { class: "fb-choices", attrs: { role: "group" } });
  const writer = createWriter("fb-text", "What should change, or what do you like?", save);
  const panel = h(
    "section",
    { class: "panel fb-panel", attrs: { hidden: true, "aria-label": "Your feedback" } },
    h("p", { class: "muted small" }, "About:"),
    choices,
    writer.element,
    h(
      "button",
      { class: "small-button", attrs: { type: "button", id: "fb-cancel" }, on: { click: unpick } },
      "Pick something else",
    ),
  );
  const element = h(
    "div",
    { class: "fb-mode", attrs: { hidden: true, "data-feedback": "" } },
    pin,
    h(
      "div",
      { class: "fb-strip" },
      hint,
      h(
        "button",
        {
          class: "primary",
          attrs: { type: "button", id: "fb-leave" },
          on: { click: () => set(false) },
        },
        "Back to the game",
      ),
    ),
    panel,
  );
  const button = h(
    "button",
    {
      class: "fb-button",
      attrs: { type: "button", tabindex: -1, "data-feedback-open": "" },
      title: `Write to Claude about something you see (${KEY})`,
      on: { click: () => set(true) },
    },
    "Feedback",
  );

  function say(text: string): void {
    const waiting = notes.list().filter(isOpen).length;
    hint.textContent = `${text}${waiting > 0 ? ` ${count(waiting, "note")} waiting for Claude.` : ""}`;
  }

  function set(next: boolean): void {
    if (on === next) return;
    on = next;
    unpick();
    button.blur();
    element.hidden = !on;
    element.parentElement?.classList.toggle("is-noting", on);
    options.freeze(on);
    say("Pick what you want to write about.");
  }

  function unpick(): void {
    picked = null;
    pin.hidden = true;
    panel.hidden = true;
  }

  /** The view as it is now, with a ring round the place picked. */
  async function takePicture(at: Point): Promise<Blob | null> {
    const picture = await stage.picture(WIDEST);
    const share = picture.width / stage.view.width;
    const ctx = picture.getContext("2d");
    if (ctx)
      for (const [color, width] of [
        ["#000000", 7],
        ["#ffd34d", 3],
      ] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.arc(at.x * share, at.y * share, 26, 0, Math.PI * 2);
        ctx.stroke();
      }
    return new Promise((done) => picture.toBlob(done, "image/jpeg", 0.85));
  }

  function onClick(e: MouseEvent): void {
    if (!on) return;
    const box = stage.canvas.getBoundingClientRect();
    const at = { x: e.clientX - box.left, y: e.clientY - box.top };
    const spot = stage.pick(at);
    const subjects = options.subjects(spot);
    const now = {
      id: noteId(),
      at: renderer.groundAt(e.clientX, e.clientY),
      where: options.where(spot),
      subject: subjects[0]!,
      picture: takePicture(at).catch((error: unknown) => {
        console.warn(error);
        return null;
      }),
    };
    picked = now;
    replace(
      choices,
      subjects.map((subject, i) =>
        h(
          "button",
          {
            class: "small-button",
            attrs: { type: "button", "aria-pressed": i === 0 ? "true" : "false" },
            on: {
              click: (event) => {
                now.subject = subject;
                for (const other of choices.children)
                  other.setAttribute("aria-pressed", String(other === event.currentTarget));
              },
            },
          },
          subject.name,
        ),
      ),
    );
    // Beside what was picked, not over it.
    panel.classList.toggle("is-left", at.x > stage.view.width / 2);
    pin.hidden = false;
    panel.hidden = false;
    say("The ring marks the place you picked.");
    // On a phone the keyboard would hide what was just picked.
    if (window.matchMedia("(pointer: fine)").matches) writer.box.focus();
  }

  async function save(text: string): Promise<string> {
    const now = picked;
    if (!now) throw new Error("Pick something first.");
    const { id, where, subject } = now;
    const { picture } = await notes.add(id, { text, about: subject, where }, await now.picture);
    const saved = `Saved, about: ${subject.name}${picture ? "" : " (without a picture)"}.`;
    if (picked === now) {
      unpick();
      say(`${saved} Pick something else, or go back to the game.`);
    }
    return "";
  }

  /** While the mode is on, no key reaches the game. */
  function onKeyDown(e: KeyboardEvent): void {
    const typing = e.target instanceof HTMLElement && e.target.matches("input, textarea, select");
    if (!on) {
      if (e.code !== KEY || e.repeat || typing || button.hidden || !button.offsetParent) return;
      set(true);
    } else if (e.code === "Escape" || e.code === KEY) {
      if (picked) unpick();
      else set(false);
    } else if (e.code === "Enter" && (e.ctrlKey || e.metaKey)) void writer.send();
    else return e.stopImmediatePropagation();
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  const refresh = () => {
    button.hidden = !notes.available;
  };
  refresh();
  const unsubscribe = notes.subscribe(refresh);
  host.addEventListener("click", onClick);
  window.addEventListener("keydown", onKeyDown, true);
  const stopFrames = renderer.onFrame(() => {
    if (!picked) return;
    const at = renderer.pagePoint(picked.at);
    const box = element.getBoundingClientRect();
    pin.style.transform = `translate(${at.x - box.left}px, ${at.y - box.top}px)`;
  });

  return {
    button,
    element,
    get on() {
      return on;
    },
    close() {
      unsubscribe();
      stopFrames();
      host.removeEventListener("click", onClick);
      window.removeEventListener("keydown", onKeyDown, true);
    },
  };
}
