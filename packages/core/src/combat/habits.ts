/** What a fight tells of how the player fights: the guild suggests a job by it (`suits` in jobs.json). */
import type { Content, Habit } from "@dungeonsurge/content";
import { angleTo, turnBetween } from "../space.ts";
import { leader, moveOf } from "./context.ts";
import { sideOf } from "./formulas.ts";
import type { CombatEvent, CombatState } from "./types.ts";

export type Habits = Readonly<Partial<Record<Habit, number>>>;

/** The kind of blow a move is, by how it reaches its target. */
export const blowOf = (move: { shot?: string | undefined; magic?: boolean | undefined }): Habit =>
  move.shot === "arrow" ? "shot" : move.magic || move.shot ? "spell" : "close";

/** `habits`, with what the player's character did in these events. `state` is the fight right after them. */
export function countHabits(
  content: Content,
  habits: Habits,
  state: CombatState,
  events: readonly CombatEvent[],
): Habits {
  const me = leader(state);
  if (!me) return habits;
  const now = { ...habits };
  const count = (habit: Habit): void => {
    now[habit] = (now[habit] ?? 0) + 1;
  };
  const body = state.bodies[me.id];
  const fromBehind = (id: string): boolean => {
    const target = state.bodies[id];
    return (
      !!body &&
      !!target &&
      sideOf(content, turnBetween(target.angle, angleTo(target.pos, body.pos))) !== "front"
    );
  };
  for (const event of events) {
    if (!("unit" in event) || event.unit !== me.id) continue;
    if (event.type === "evaded") count("dodge");
    if (event.type !== "moveStruck") continue;
    const move = moveOf(content, me, event.move);
    if (move.side === "allies") {
      if (move.heals) count("help");
      continue;
    }
    // Whom a rush runs into is only known later: that it was one says enough.
    if (event.hit.length === 0 && move.shape.type !== "dash") continue;
    count(blowOf(move));
    if (event.hit.some(fromBehind)) count("behind");
  }
  return now;
}
