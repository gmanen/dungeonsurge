/** Ground set on fire, frozen or charged: round patches that work on whoever stands on them. */
import { indexContent, type Move } from "@dungeonsurge/content";
import { distance, type Vec } from "../space.ts";
import { bodyOf, foesOf, passivesOfType, type Ctx, type View } from "./context.ts";
import { lay } from "./combos.ts";
import type { Ground, Unit } from "./types.ts";

const isOn = (ground: Ground, p: Vec): boolean => distance(ground.at, p) <= ground.radius;

export const onGround = (s: View["s"], p: Vec): boolean => s.grounds.some((g) => isOn(g, p));

/** Changes the ground at `at`. Fire melts ice and the other way round (`cancels`). */
export function layGround(ctx: Ctx, unit: Unit, what: NonNullable<Move["leaves"]>, at: Vec): void {
  const { s, content } = ctx;
  const { cancels = [] } = indexContent(content).terrains.get(what.ground) ?? {};
  const more = passivesOfType(unit, "groundPotency").reduce((sum, p) => sum + p.bonus, 1);
  s.grounds = s.grounds.filter(
    (g) =>
      !(cancels.includes(g.ground) && distance(g.at, at) < g.radius + what.radius) &&
      // The same ground laid again in the same place takes over.
      !(g.ground === what.ground && g.team === unit.team && distance(g.at, at) < 0.3),
  );
  s.grounds.push({
    ground: what.ground,
    at: { ...at },
    radius: what.radius,
    until: s.time + what.seconds,
    potency: what.potency * more,
    team: unit.team,
    source: unit.id,
  });
  ctx.out.push({ type: "groundLaid", ground: what.ground, at: { ...at }, radius: what.radius });
}

/** Ground runs out, and gives its status to the enemies who stand on it. */
export function runGrounds(ctx: Ctx): void {
  const { s, content } = ctx;
  const { terrains } = indexContent(content);
  s.grounds = s.grounds.filter((g) => g.until > s.time);
  for (const ground of [...s.grounds]) {
    const terrain = terrains.get(ground.ground);
    const source = s.units[ground.source];
    if (!terrain || !source) continue;
    const { status, seconds, consumed } = terrain;
    for (const foe of foesOf(s, ground)) {
      if (!isOn(ground, bodyOf(s, foe.id).pos)) continue;
      const has = foe.statuses.find((x) => x.status === status);
      // Standing on it keeps the status up, without saying so every moment.
      if (has) has.secondsLeft = Math.max(has.secondsLeft, seconds);
      else lay(ctx, source, foe, { status, seconds, potency: ground.potency });
      if (!consumed) continue;
      s.grounds = s.grounds.filter((g) => g !== ground);
      break;
    }
  }
}
