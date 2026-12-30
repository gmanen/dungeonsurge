/**
 * The keyboard, for walking and fighting. Pure.
 *
 * Keys go by where they sit (`KeyboardEvent.code`), never by the character
 * they type: KeyW, KeyA, KeyS and KeyD are Z, Q, S and D on an AZERTY
 * keyboard, and Digit1 to Digit5 are the keys printed 1 to 5 there too,
 * without Shift.
 */
import type { CombatState, UnitId, Vec } from "@dungeonsurge/core";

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

export const isWalkKey = (code: string): boolean => code in WALK_KEYS;
export const isPauseKey = (code: string): boolean => code === "Escape" || code === "KeyP";
export const DODGE_CODE = "Space";
/** Does what the weapon does by itself, like the right button of the mouse: an app around the page may keep that one. */
export const SPECIAL_CODE = "KeyF";
/** Held while exploring: the same key, which only dodges in a fight. */
export const SPRINT_CODE = DODGE_CODE;
/** Uses what one stands beside, in the town and while exploring. */
export const USE_CODE = "KeyE";

/** Surveys the room, where there is a kit for it. Not the key for using things: a kit is not spent by mistake. */
export const SURVEY_CODE = "KeyR";

/**
 * The walking direction for the keys held, of length 1 (diagonals combine),
 * or null when standing (no key, or opposite keys cancelling out).
 */
export function walkDirection(held: Iterable<string>): Vec | null {
  let x = 0;
  let y = 0;
  for (const code of held) {
    x += WALK_KEYS[code]?.x ?? 0;
    y += WALK_KEYS[code]?.y ?? 0;
  }
  // Arrow and letter for the same way count once.
  x = Math.sign(x);
  y = Math.sign(y);
  if (x === 0 && y === 0) return null;
  const length = Math.hypot(x, y);
  return { x: x / length, y: y / length };
}

/** A thumb this near the middle of the stick, as a share of its reach, does not walk. */
const STICK_REST = 0.3;

/** The walking direction for a stick pushed this far (1: as far as it goes), of length 1; null near the middle. */
export function stickWay(x: number, y: number): Vec | null {
  const far = Math.hypot(x, y);
  return far < STICK_REST ? null : { x: x / far, y: y / far };
}

/** Whoever is being fought counts as this much nearer than they are: the aim does not jump to and fro. */
const FOUGHT = 0.6;
/** So does, right ahead, whom one walks towards; whom one walks away from counts as farther by as much. */
const AHEAD = 0.5;

/**
 * Whom a finger that points nowhere aims at, for a thumb on a button cannot point as well: the nearest
 * enemy who stands and is seen. `before`: whom it aimed at last. `way`: where one walks, on the ground.
 */
export function foeToStrike(
  state: Pick<CombatState, "units" | "bodies">,
  from: UnitId,
  {
    before,
    way,
    hidden,
  }: { before?: UnitId | null; way?: Vec | null; hidden?: ReadonlySet<UnitId> } = {},
): UnitId | null {
  const me = state.bodies[from]?.pos;
  if (!me) return null;
  let best: UnitId | null = null;
  let least = Infinity;
  for (const unit of Object.values(state.units)) {
    const at = state.bodies[unit.id]?.pos;
    const gone = unit.downed || state.bodies[unit.id]?.aloft || hidden?.has(unit.id);
    if (!at || unit.team === state.units[from]?.team || gone) continue;
    const x = at.x - me.x;
    const y = at.y - me.y;
    const far = Math.hypot(x, y);
    const ahead = way && far > 0 ? (x * way.x + y * way.y) / (far * Math.hypot(way.x, way.y)) : 0;
    const seems = far * (1 - AHEAD * ahead) * (unit.id === before ? FOUGHT : 1);
    if (seems < least) [best, least] = [unit.id, seems];
  }
  return best;
}

/** The place in the loadout (from 0) a digit key picks, by its place on the keyboard; null for another key. */
export function skillSlotOf(code: string): number | null {
  const match = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  return match ? Number(match[1]) - 1 : null;
}

/**
 * Keeps the browser's menu shut everywhere on the page: the right button of the mouse belongs to the game, and
 * a finger held on a button would open it too. Where somebody writes it stays, to paste with.
 */
export function keepMenuShut(page: Pick<Window, "addEventListener">): void {
  page.addEventListener(
    "contextmenu",
    (e) => {
      const at = e.target as Partial<Element> | null;
      if (!at?.closest?.("input, textarea, [contenteditable]")) e.preventDefault();
    },
    { capture: true },
  );
}

/** Played with fingers: hints speak of taps, not of keys. */
export const byTouch = (): boolean => matchMedia("(pointer: coarse)").matches;

/** What `navigator.keyboard.getLayoutMap()` gives: the character a physical key types. */
export type LayoutMap = Pick<Map<string, string>, "get">;

/** Both names, for when the browser cannot say which keyboard it is. */
export const ANY_WALK_KEYS = "ZQSD / WASD";

/** The walking keys as printed on the player's keyboard ("ZQSD" on AZERTY, "WASD" on QWERTY). */
export function walkKeysLabel(layout: LayoutMap | null): string {
  const letters = ["KeyW", "KeyA", "KeyS", "KeyD"].map((code) => layout?.get(code) ?? "");
  return letters.every((letter) => /^\p{L}$/u.test(letter))
    ? letters.join("").toUpperCase()
    : ANY_WALK_KEYS;
}

/** The walking keys' names, once the browser has said what the keyboard is. */
export async function askWalkKeys(): Promise<string> {
  const { keyboard } = navigator as Navigator & {
    keyboard?: { getLayoutMap?(): Promise<LayoutMap> };
  };
  try {
    return walkKeysLabel((await keyboard?.getLayoutMap?.()) ?? null);
  } catch {
    return ANY_WALK_KEYS;
  }
}

/**
 * What pressing a button does while one walks or fights. A finger does it as it comes down:
 * while another holds the stick, a browser makes no click of a tap.
 */
export const pressed = (press: () => void) => ({
  click: press,
  pointerdown: (e: PointerEvent) => {
    if (e.pointerType === "touch") press();
  },
  // Or the click that a lone tap does make would press it twice.
  touchend: (e: TouchEvent) => {
    if (e.cancelable) e.preventDefault();
  },
});
