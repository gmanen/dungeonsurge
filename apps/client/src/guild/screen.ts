/**
 * Signing up at the adventurers' guild, from the new adventurer's own eyes:
 * the clerk explains the guild, hands over the papers, and gives the card for
 * them. What is said and what can be chosen is all in registration.json,
 * who serves at the desk in receptionists.json.
 */
import type { CharacterBuild, Content, Receptionist } from "@dungeonsurge/content";
import { blankForm, register, type RegistrationForm } from "@dungeonsurge/core";
import { h, replace } from "../dom.ts";
import { coverPage } from "../scene/cover.ts";
import { characterFigure } from "../scene/appearance.ts";
import type { TownModels } from "../scene/town.ts";
import { adventurerCard } from "./card.ts";
import { openDesk, type Desk } from "./desk.ts";
import { formSheet } from "./form.ts";
import { createTalkBox } from "../talkBox.ts";
import { nextLine, partBefore, said, skipFrom, talkOf } from "./talk.ts";

export interface GuildScreen {
  readonly desk: Desk;
  /** The id of the line being said. */
  readonly line: string;
  readonly form: RegistrationForm;
  readonly receptionist: Receptionist;
  close(): void;
}

export interface GuildScreenOptions {
  content: Content;
  root: HTMLElement;
  models: TownModels;
  /** Whoever is at the desk. */
  receptionist: Receptionist;
  /** The id the new character gets. */
  buildId: string;
  /** Signed up, and on the way out. */
  onDone(build: CharacterBuild): void;
  onBack(): void;
}

/** Nobody waits longer than this for the desk (ms), whatever is still missing. */
const PATIENCE = 20_000;

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/** The picture on the card, in pixels. */
const FACE = { width: 420, height: 520 };

export function openGuildScreen(options: GuildScreenOptions): GuildScreen {
  const { content, root, receptionist } = options;
  const { registration } = content;
  const talk = talkOf(content, receptionist);
  let form = blankForm(content);
  let at = 0;
  let build: CharacterBuild | null = null;
  let closed = false;
  /** Somebody looks out of the mirror. */
  let mirrored = false;
  /** Something has been said. */
  let begun = false;

  const host = h("div", { class: "desk-host" });
  const talking = createTalkBox(
    (reply) => go(reply),
    (speaks) => (desk.speaks = speaks),
  );
  const box = talking.element;
  const table = h("div", { class: "desk-table" });
  const skip = h(
    "button",
    { attrs: { type: "button", "data-guild": "skip" }, on: { click: skipOn } },
    "Skip",
  );
  const back = h(
    "button",
    { attrs: { type: "button", "data-guild": "back" }, on: { click: options.onBack } },
    "Back",
  );
  const element = h(
    "div",
    { class: "play guild-screen" },
    host,
    table,
    box,
    h("div", { class: "guild-buttons" }, skip, back),
  );
  replace(root, element);
  let desk = openDesk(registration, receptionist, options.models, host);
  desk.onLost = () => void again();

  /** The graphics chip let go of the picture: the same desk once more, while what is said and written stays. */
  async function again(): Promise<void> {
    const uncover = coverPage("The picture was lost. It is coming back…");
    try {
      const old = desk;
      old.close();
      while (!closed) {
        // A page that nobody sees may not get one.
        await pause(document.hidden ? 300 : 500);
        if (document.hidden || closed) continue;
        try {
          desk = openDesk(registration, receptionist, options.models, host, old.mirror);
          break;
        } catch (error) {
          console.warn("No picture yet:", error);
          await pause(1500);
        }
      }
      if (closed) return;
      // The talk may have gone on meanwhile.
      const { mood, speaks, offers, papers, covered } = old;
      Object.assign(desk, { mood, speaks, offers, papers, covered });
      desk.onLost = () => void again();
      if (mirrored) reflect();
      while (!closed && !desk.ready) await pause(100);
    } finally {
      uncover();
    }
  }

  /** What lies over the picture: the view makes room for it. */
  function makeRoom(): void {
    const all = element.getBoundingClientRect();
    if (all.width === 0 || all.height === 0) return;
    const sheet = table.firstElementChild?.getBoundingClientRect();
    const spoken = box.getBoundingClientRect();
    const beside = sheet !== undefined && sheet.left > all.left + all.width * 0.3;
    const from = sheet && !beside ? Math.min(sheet.top, spoken.top) : spoken.top;
    desk.covered = {
      bottom: Math.min(0.8, Math.max(0, (all.bottom - from) / all.height)),
      right: beside ? (all.right - sheet.left) / all.width : 0,
    };
  }
  const watch = new ResizeObserver(makeRoom);
  watch.observe(element);
  watch.observe(box);

  /** As they came in: what the guild gives them comes later. */
  const reflect = (): void => {
    mirrored = true;
    const now = register(content, { ...form, name: form.name || "Nobody" }, options.buildId);
    desk.reflect(characterFigure(content, { ...now, equipment: [] }));
  };

  function sayLine(next: number): void {
    begun = true;
    at = next;
    const line = talk[at]!;
    desk.mood = line.mood ?? null;
    desk.offers = line.does === "card";
    if (line.does === "papers") desk.papers = true;
    if (line.does === "taken") {
      desk.papers = false;
      build = register(content, form, options.buildId, receptionist.id);
    }
    talking.say({
      name: receptionist.name,
      text: said(content, receptionist, line.text, form),
      replies: line.replies?.map((reply) => reply.text),
      waits: Boolean(line.replies ?? line.asks),
    });
    element.classList.toggle("is-writing", line.asks !== undefined);
    element.classList.toggle("is-showing", line.does === "card");
    skip.hidden = line.asks !== undefined;

    if (line.asks) {
      const before = partBefore(talk, at);
      // From the first page on: they are in the mirror when it is their turn to look.
      reflect();
      const sheet = formSheet(line.asks, {
        content,
        form,
        mirror: desk.mirror,
        onChange(written) {
          const looks = ({ name: _, skill: __, ...rest }: RegistrationForm) => JSON.stringify(rest);
          const other = looks(written) !== looks(form);
          form = written;
          if (other) reflect();
        },
        onNext: () => go(),
        onBack: before === null ? undefined : () => sayLine(before),
      });
      replace(table, sheet);
    } else if (line.does === "card" && build) {
      showCard(build);
    } else replace(table);
    makeRoom();
  }

  /** Whoever is quick has the card before their face is there: the picture is put in when it comes. */
  function showCard(of: CharacterBuild): void {
    const face = desk.portrait(FACE.width, FACE.height);
    const handed = adventurerCard(content, of, { face });
    replace(table, handed);
    if (face) return;
    const waiting = window.setInterval(() => {
      const late = closed || !handed.isConnected ? null : desk.portrait(FACE.width, FACE.height);
      if (late) handed.querySelector(".pass-face")?.replaceChildren(late);
      if (late || closed || !handed.isConnected) window.clearInterval(waiting);
    }, 200);
  }

  function go(reply?: number): void {
    const next = nextLine(talk, at, reply);
    if (next === null) return done();
    sayLine(next);
  }

  function done(): void {
    if (build) options.onDone(build);
  }

  function skipOn(): void {
    const to = skipFrom(talk, at);
    if (to === null) return done();
    desk.papers = true;
    sayLine(to);
  }

  const onClick = (e: MouseEvent): void => {
    if (e.target instanceof Element && e.target.closest("button, .guild-form")) return;
    talking.press();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (e.target instanceof Element && e.target.closest("button, input")) return;
    e.preventDefault();
    if (!e.repeat) talking.press();
  };

  /** The clerk is the first person anybody meets: nobody sees the plain body she waits in, or misses her first words. */
  const uncover = coverPage();
  async function begin(): Promise<void> {
    const until = performance.now() + PATIENCE;
    while (!closed && !desk.ready && performance.now() < until) await pause(50);
    if (closed) return;
    // The first picture takes long: it is drawn under the cover.
    desk.draw(1);
    uncover();
    element.addEventListener("click", onClick);
    window.addEventListener("keydown", onKey);
    if (!begun) sayLine(0);
  }
  void begin();

  return {
    get desk() {
      return desk;
    },
    get line() {
      return talk[at]!.id;
    },
    get form() {
      return form;
    },
    receptionist,
    close() {
      if (closed) return;
      closed = true;
      uncover();
      talking.close();
      window.removeEventListener("keydown", onKey);
      watch.disconnect();
      desk.close();
      element.remove();
    },
  };
}
