/**
 * Which shortcut a key press means, on any keyboard layout.
 *
 * Digits go by where the key sits (`code`), not by the character it types: on
 * an AZERTY keyboard the top row types "&", "é", '"'... and only gives digits
 * with Shift, yet the keys are still the ones printed 1 to 5. Letters go by
 * the character (`key`), so "A" is the key printed A on every layout.
 */
export interface KeyPress {
  /** `KeyboardEvent.key`: the character typed. */
  key: string;
  /** `KeyboardEvent.code`: the physical key. Empty on some virtual keyboards. */
  code: string;
}

/** The name of the end-turn and confirm keys, as printed in the interface. */
export const SPACE = "Space";
export const ENTER = "Enter";
export const ESCAPE = "Esc";

/**
 * The shortcut a key press stands for: "1" to "9", an upper-case letter,
 * "Space", "Enter" or "Esc". Empty when the key is none of these.
 */
export function shortcutOf(press: KeyPress): string {
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(press.code);
  if (digit) return digit[1] as string;
  if (press.code === "Space" || press.key === " ") return SPACE;
  if (press.key === "Enter") return ENTER;
  if (press.key === "Escape") return ESCAPE;
  // No usable `code` (virtual keyboards): fall back to the character.
  if (/^[1-9]$/.test(press.key)) return press.key;
  if (/^\p{L}$/u.test(press.key)) return press.key.toUpperCase();
  return "";
}
