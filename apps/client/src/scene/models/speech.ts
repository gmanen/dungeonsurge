/** Which mouth somebody shows while they speak: a new one for every syllable, as in a drawn film. Pure. */
import { SHAPES, type Shape } from "./kit.ts";

/** A mouth stays for this long, in seconds, and up to so much longer. */
const SYLLABLE = { least: 0.09, more: 0.08 };
/** So often the lips meet between two syllables; then the face shows its own mouth. */
const MEETS = 0.3;

/** Call it each frame; null: the lips are closed. Never the same mouth twice in a row, and closed at once when the words end. */
export function speech(
  chance: () => number = Math.random,
): (seconds: number, speaks: boolean) => Shape | null {
  let left = 0;
  let now: Shape | null = null;
  return (seconds, speaks) => {
    if (!speaks) {
      left = 0;
      return (now = null);
    }
    left -= seconds;
    if (left > 0) return now;
    left = SYLLABLE.least + chance() * SYLLABLE.more;
    const others: readonly Shape[] = SHAPES.filter((shape) => shape !== now);
    const closes = now !== null && chance() < MEETS;
    return (now = closes ? null : (others[Math.floor(chance() * others.length)] ?? "small"));
  };
}
