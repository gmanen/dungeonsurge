/**
 * The keyboard and mouse of action combat, as `ActionInput`. Pure.
 *
 * Keys go by where they sit (`KeyboardEvent.code`), never by the character
 * they type: KeyW, KeyA, KeyS and KeyD are Z, Q, S and D on an AZERTY
 * keyboard, and Digit1 to Digit5 are the keys printed 1 to 5 there too,
 * without Shift.
 */
import type { Vec } from "@dungeonsurge/core";

/** Walking keys by physical code, with the direction each adds (screen up is -y). */
export const WALK_KEYS: Readonly<Record<string, Vec>> = {
  KeyW: { x: 0, y: -1 },
  KeyS: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 },
  KeyD: { x: 1, y: 0 },
  // The arrows too, for anyone who prefers them.
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

export const DODGE_CODE = "Space";
export const PAUSE_CODES: readonly string[] = ["KeyP", "Escape"];

/** How many skill keys there are: the loadout's 1 to 5. */
export const SKILL_KEYS = 5;

export const isWalkKey = (code: string): boolean => code in WALK_KEYS;
export const isPauseKey = (code: string): boolean => PAUSE_CODES.includes(code);

/**
 * The walking direction for the keys held, of length 1 (diagonals combine),
 * or null when standing (no key, or opposite keys cancelling out).
 */
export function walkDirection(held: Iterable<string>): Vec | null {
  let x = 0;
  let y = 0;
  const seen = new Set<string>();
  for (const code of held) {
    const step = WALK_KEYS[code];
    if (!step || seen.has(code)) continue;
    seen.add(code);
    x += step.x;
    y += step.y;
  }
  // Arrow and letter for the same way count once.
  x = Math.sign(x);
  y = Math.sign(y);
  if (x === 0 && y === 0) return null;
  const length = Math.hypot(x, y);
  return { x: x / length, y: y / length };
}

/** The loadout slot (0 to 4) a key picks, by its place on the keyboard; null for another key. */
export function skillSlotOf(code: string): number | null {
  const match = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  if (!match) return null;
  const slot = Number(match[1]) - 1;
  return slot < SKILL_KEYS ? slot : null;
}

/** What `navigator.keyboard.getLayoutMap()` gives: the character a physical key types. */
export type LayoutMap = Pick<Map<string, string>, "get">;

/**
 * The walking keys as printed on the player's keyboard ("ZQSD" on AZERTY,
 * "WASD" on QWERTY) when the browser can say; "ZQSD / WASD" otherwise.
 */
export function walkKeysLabel(layout: LayoutMap | null): string {
  if (layout) {
    const letters = ["KeyW", "KeyA", "KeyS", "KeyD"].map((code) => layout.get(code) ?? "");
    if (letters.every((letter) => /^\p{L}$/u.test(letter))) {
      return letters.join("").toUpperCase();
    }
  }
  return "ZQSD / WASD";
}

/** The controls, as listed on the pause screen. */
export function controlsList(walkKeys: string): Array<[string, string]> {
  return [
    [walkKeys, "Walk"],
    ["Mouse", "Aim: your character faces the pointer"],
    ["Left click", "Attack the enemy nearest the pointer"],
    ["1 to 5", "Skills of your loadout, aimed at the pointer (the nearest valid unit)"],
    ["Space", "Dodge where you walk (else towards the pointer)"],
    ["P or Esc", "Pause and resume"],
  ];
}

/** A unit vector from `from` to `to`, or null when they are the same point. */
export function towards(from: Vec, to: Vec): Vec | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  return length < 1e-6 ? null : { x: dx / length, y: dy / length };
}
