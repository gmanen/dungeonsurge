/**
 * The primitive things that can happen to a unit. Every rule that changes
 * health or statuses goes through these, so each change emits its event.
 */
import { indexContent, type StatusFlag } from "@dungeonsurge/content";
import { bodyOf, isHeap, type Ctx } from "./context.ts";
import { fallApart, isSafe } from "./heaps.ts";
import { damageAfterArmor } from "./formulas.ts";
import { statusFactor } from "./statuses.ts";
import type { Unit } from "./types.ts";

/** `kind`: "physical", "magic" or "pure". What the target's statuses change applies here. */
export function dealDamage(
  ctx: Ctx,
  target: Unit,
  amount: number,
  kind: string,
  source?: Unit,
): void {
  if (target.downed || isSafe(ctx, target)) return;
  const scaled = amount * statusFactor(ctx.content, target, "damageTaken");
  const taken = Math.min(target.hp, damageAfterArmor(ctx.content, scaled, target.armor, kind));
  target.hp -= taken;
  ctx.out.push({
    type: "damaged",
    unit: target.id,
    amount: taken,
    hpAfter: target.hp,
    kind,
    ...(source ? { source: source.id } : {}),
  });
  if (target.hp > 0 || fallApart(ctx, target)) return;
  target.downed = true;
  target.statuses = [];
  ctx.out.push({ type: "downed", unit: target.id });
}

/** Heals somebody standing, up to their full health. */
export function heal(ctx: Ctx, target: Unit, amount: number, source: Unit): void {
  if (target.downed) return;
  const restored = Math.max(0, Math.min(target.maxHp - target.hp, Math.round(amount)));
  target.hp += restored;
  // Mended, a heap need not wait any longer.
  const { fallen } = bodyOf(ctx.s, target.id);
  if (fallen && restored > 0) fallen.until = ctx.s.time;
  ctx.out.push({
    type: "healed",
    unit: target.id,
    amount: restored,
    hpAfter: target.hp,
    source: source.id,
  });
}

/**
 * Applies a status. One the unit already has is refreshed: the longer
 * duration, the stronger potency and the higher charges win (statuses do not
 * stack), and the newest source is kept.
 */
export function applyStatus(
  ctx: Ctx,
  target: Unit,
  status: { status: string; seconds: number; potency: number; charges?: number | undefined },
  source?: Unit,
): void {
  if (target.downed || isHeap(bodyOf(ctx.s, target.id))) return;
  const { seconds, potency, charges } = status;
  const existing = target.statuses.find((s) => s.status === status.status);
  const flags = indexContent(ctx.content).statuses.get(status.status)?.flags;
  if (existing) {
    existing.secondsLeft = Math.max(existing.secondsLeft, seconds);
    existing.potency = Math.max(existing.potency, potency);
    if (charges !== undefined) existing.charges = Math.max(existing.charges ?? 0, charges);
    if (source) existing.source = source.id;
  } else
    target.statuses.push({
      status: status.status,
      secondsLeft: seconds,
      potency,
      ...(source ? { source: source.id } : {}),
      ...(charges !== undefined ? { charges } : {}),
      ...(flags ? { flags: [...flags] } : {}),
    });
  ctx.out.push({
    type: "statusApplied",
    unit: target.id,
    status: status.status,
    seconds,
    potency,
  });
}

export function removeStatus(ctx: Ctx, target: Unit, status: string): void {
  if (!target.statuses.some((s) => s.status === status)) return;
  target.statuses = target.statuses.filter((s) => s.status !== status);
  ctx.out.push({ type: "statusExpired", unit: target.id, status });
}

/** Removes every status carrying a flag (somebody hidden gives themselves away). */
export function removeFlagged(ctx: Ctx, target: Unit, flag: StatusFlag): void {
  for (const s of target.statuses.filter((x) => x.flags?.includes(flag)))
    removeStatus(ctx, target, s.status);
}
