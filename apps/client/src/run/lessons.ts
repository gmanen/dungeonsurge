/**
 * What a newcomer's fights teach: one thing in each, said beside the button it speaks of, until the
 * player has done it. What they already did by themselves is never taught.
 */
import type { CombatEvent, UnitId } from "@dungeonsurge/core";
import { h } from "../dom.ts";

export type Lesson = "strike" | "dodge" | "skill";

/** In the order they are taught. */
const LESSONS: readonly Lesson[] = ["strike", "dodge", "skill"];

/** What each of them speaks of, among the buttons of a fight. */
const BUTTONS: Record<Lesson, string> = {
  strike: ".strike-slot",
  dodge: ".dodge-slot",
  skill: "[data-skill]",
};

/** The skill a newcomer has. */
export interface FirstSkill {
  name: string;
  heals: boolean;
}

/** In words for the hand they play with. */
export function lessonText(lesson: Lesson, touch: boolean, skill: FirstSkill): string {
  switch (lesson) {
    case "strike":
      return touch
        ? "Hold Strike to attack. The third blow in a row is the heaviest."
        : "Hold the left mouse button to strike. The third blow in a row is the heaviest.";
    case "dodge":
      return touch
        ? "When the ground lights up, a blow is coming. Walk out of it, or tap Dodge."
        : "When the ground lights up, a blow is coming. Walk out of it, or dodge with Space.";
    case "skill":
      return [
        touch ? `Tap ${skill.name}` : `Press 1 for ${skill.name}`,
        skill.heals ? " now that you are hurt." : ".",
        " It takes a while to be ready again.",
      ].join("");
  }
}

export interface Hero {
  unit: UnitId;
  /** The blows it strikes one after the other. */
  chain: readonly string[];
}

export interface Lessons {
  /** What is taught now. */
  readonly now: Lesson | null;
  /** A fight begins: the next thing that has not been done yet. */
  begin(): void;
  /** What the player's character did: nothing is taught twice. */
  watch(events: readonly CombatEvent[], hero: Hero): void;
  end(): void;
}

export function createLessons(): Lessons {
  const done = new Set<Lesson>();
  let now: Lesson | null = null;
  return {
    get now() {
      return now;
    },
    begin() {
      now = LESSONS.find((lesson) => !done.has(lesson)) ?? null;
    },
    watch(events, { unit, chain }) {
      for (const e of events) {
        if (!("unit" in e) || e.unit !== unit) continue;
        if (e.type === "dodged") done.add("dodge");
        // A skill, or the last blow of the chain: those before it come from a mere tap.
        else if (e.type === "moveStruck" && !chain.includes(e.move)) done.add("skill");
        else if (e.type === "moveStruck" && e.move === chain.at(-1)) done.add("strike");
      }
      if (now && done.has(now)) now = null;
    },
    end() {
      now = null;
    },
  };
}

export interface LessonNote {
  readonly element: HTMLElement;
  /** Beside its button in `screen`, which glows; gone with null. */
  show(lesson: Lesson | null, screen: HTMLElement, touch: boolean, skill: FirstSkill): void;
}

/** Room between the note and the edge of the screen, and the buttons below it (pixels). */
const EDGE = 10;
const ABOVE = 16;

export function createLessonNote(): LessonNote {
  const element = h("p", { class: "lesson", attrs: { role: "status", hidden: true } });
  let lit: Element | null = null;
  return {
    element,
    show(lesson, screen, touch, skill) {
      lit?.classList.remove("is-taught");
      lit = null;
      element.hidden = lesson === null;
      if (!lesson) return;
      element.textContent = lessonText(lesson, touch, skill);
      const within = screen.getBoundingClientRect();
      const all = screen.querySelector(".skill-slots")?.getBoundingClientRect();
      if (!all) return;
      const button = screen.querySelector(BUTTONS[lesson]);
      const box = button?.getBoundingClientRect();
      // With a mouse there is no button to strike with: then it stands over them all.
      const at = box && box.width > 0 ? box : null;
      if (at) (lit = button)?.classList.add("is-taught");
      const middle = (at ?? all).left + (at ?? all).width / 2 - within.left;
      const half = element.offsetWidth / 2;
      const x = Math.max(EDGE + half, Math.min(within.width - EDGE - half, middle));
      element.style.left = `${x - half}px`;
      element.style.bottom = `${within.bottom - all.top + ABOVE}px`;
      element.style.setProperty("--to", `${middle - x + half}px`);
      element.classList.toggle("has-button", at !== null);
    },
  };
}
