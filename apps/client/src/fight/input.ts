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
/** Uses what one stands beside, in the town and while exploring. */
export const USE_CODE = "KeyE";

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

/**
 * Where a finger that points nowhere aims: at the nearest enemy who stands and
 * is seen. A thumb on a skill cannot point as well.
 */
export function nearestFoe(
  state: Pick<CombatState, "units" | "bodies">,
  from: UnitId,
  hidden?: ReadonlySet<UnitId>,
): Vec | null {
  const me = state.bodies[from]?.pos;
  if (!me) return null;
  let best: Vec | null = null;
  let least = Infinity;
  for (const unit of Object.values(state.units)) {
    const at = state.bodies[unit.id]?.pos;
    if (!at || unit.team === state.units[from]?.team || unit.downed || hidden?.has(unit.id))
      continue;
    const far = Math.hypot(at.x - me.x, at.y - me.y);
    if (far < least) [best, least] = [at, far];
  }
  return best;
}

/** The place in the loadout (from 0) a digit key picks, by its place on the keyboard; null for another key. */
export function skillSlotOf(code: string): number | null {
  const match = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  return match ? Number(match[1]) - 1 : null;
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
