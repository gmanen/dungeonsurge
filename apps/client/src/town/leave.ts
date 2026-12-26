/**
 * Somebody comes out of a house and walks a few steps into the open, before
 * the player takes over. Pure.
 */
import type { Spot } from "./walk.ts";

/** Hexes' sides in a second: nobody runs out of a door. */
const PACE = 1.9;
/** Seconds behind the door, and until one is out of its shade. */
const WAIT = 0.5;
const SHADE = 0.45;

export interface Leaving {
  at: Spot;
  facing: Spot;
  /** 0 behind the door, 1 out in the light. */
  seen: number;
  /** From 0 at the door to 1 where the player takes over. */
  far: number;
}

/** Where they are `seconds` after the door began to open. */
export function leaving(from: Spot, to: Spot, seconds: number): Leaving {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const long = Math.hypot(dx, dy) || 1;
  const walked = Math.max(0, seconds - WAIT);
  const far = Math.min(1, (walked * PACE) / long);
  return {
    at: [from[0] + dx * far, from[1] + dy * far],
    facing: [dx / long, dy / long],
    seen: Math.min(1, walked / SHADE),
    far,
  };
}
