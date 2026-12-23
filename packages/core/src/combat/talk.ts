/** What characters say in a fight, and when they may. */
import { indexContent, type BondLine, type CompanionLine } from "@dungeonsurge/content";
import { distance } from "../space.ts";
import { bodyOf, characters, companionRules, longCast, type Ctx } from "./context.ts";
import type { CombatEvent, Unit } from "./types.ts";

export function say(
  ctx: Ctx,
  unit: Unit,
  kind: Extract<CombatEvent, { type: "said" }>["kind"],
  lines: readonly string[] | undefined,
  names: { target?: Unit } = {},
): void {
  if (!lines?.length || unit.downed) return;
  const text = ctx.rng.pick(lines).replaceAll("{target}", names.target?.name ?? "them");
  ctx.out.push({ type: "said", unit: unit.id, kind, text });
  bodyOf(ctx.s, unit.id).said[kind] = ctx.s.time;
  ctx.s.talkAt = ctx.s.time + ctx.content.combat.minds.talkGap;
}

/** Whether a companion may say this kind of line: nobody just spoke, and it has not said the like lately. */
export function maySay(ctx: Ctx, unit: Unit, kind: string, urgent = false): boolean {
  const last = bodyOf(ctx.s, unit.id).said[kind];
  const lately = last !== undefined && ctx.s.time - last < ctx.content.combat.minds.sameLineEvery;
  return !lately && (urgent || ctx.s.time >= ctx.s.talkAt);
}

/**
 * What a companion can say here. `about`: whom it is about; a companion it is
 * related to may have lines of their own.
 */
export function linesOf(
  ctx: Ctx,
  unit: Unit,
  kind: CompanionLine,
  about?: Unit,
): readonly string[] | undefined {
  const rules = companionRules(ctx.content, unit);
  const bond = about && rules?.bonds?.find((b) => b.companion === about.sourceId);
  return bond?.lines[kind as BondLine] ?? rules?.lines[kind];
}

/** What anybody may say about a status, for those with no line of their own. */
export const statusLines = (ctx: Ctx, status: string) =>
  indexContent(ctx.content).statuses.get(status)?.callouts;

/** Companions call out when one of them goes down, and when they are in trouble themselves. */
export function cryOut(ctx: Ctx, events: readonly CombatEvent[]): void {
  const { s, content } = ctx;
  const companions = () => characters(s).filter((u) => u.role === "companion");
  const free = (u: Unit) => !longCast(content, s, u.id);
  for (const e of events) {
    const ally = e.type === "downed" ? s.units[e.unit] : undefined;
    if (ally?.team !== "players") continue;
    const { pos } = bodyOf(s, ally.id);
    const away = (u: Unit) => distance(bodyOf(s, u.id).pos, pos);
    // Whoever is nearest saw it best, unless they are in the middle of a spell.
    const [witness] = companions()
      .filter(free)
      .sort((a, b) => away(a) - away(b));
    if (witness) say(ctx, witness, "fallen", linesOf(ctx, witness, "fallen", ally));
  }
  const { hurtBelow } = content.combat.minds;
  for (const unit of companions()) {
    const { said } = bodyOf(s, unit.id);
    const share = unit.hp / unit.maxHp;
    if (share > (1 + hurtBelow) / 2) delete said.hurt;
    else if (share < hurtBelow && said.hurt === undefined && free(unit))
      if (maySay(ctx, unit, "hurt")) say(ctx, unit, "hurt", linesOf(ctx, unit, "hurt"));
  }
}
