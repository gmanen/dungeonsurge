/**
 * The primitive things that can happen to a unit or a hex. Every rule that
 * changes the fight goes through these, so each change emits its event.
 */
import type { OnHitApply } from "@dungeonsurge/content";
import { hexDirection, hexKey, hexStep, type Hex } from "../hex.ts";
import type { Ctx } from "./context.ts";
import { damageAfterArmor } from "./formulas.ts";
import { isFree } from "./query.ts";
import type { Unit } from "./types.ts";

/** Deals damage and returns the amount actually taken. `kind`: "physical", "magic" or "pure". */
export function dealDamage(
  ctx: Ctx,
  target: Unit,
  amount: number,
  kind: string,
  source?: Unit,
): number {
  if (target.downed) return 0;
  const taken = Math.min(target.hp, damageAfterArmor(ctx.content, amount, target.armor, kind));
  target.hp -= taken;
  ctx.events.push({
    type: "damaged",
    unit: target.id,
    amount: taken,
    hpAfter: target.hp,
    kind,
    ...(source ? { source: source.id } : {}),
  });
  if (target.hp <= 0) {
    target.downed = true;
    target.statuses = [];
    ctx.events.push({ type: "downed", unit: target.id });
  }
  return taken;
}

/** Heals and returns the amount actually restored. Downed units cannot be healed. */
export function heal(ctx: Ctx, target: Unit, amount: number, source?: Unit): number {
  if (target.downed) return 0;
  const restored = Math.max(0, Math.min(target.maxHp - target.hp, Math.round(amount)));
  target.hp += restored;
  ctx.events.push({
    type: "healed",
    unit: target.id,
    amount: restored,
    hpAfter: target.hp,
    ...(source ? { source: source.id } : {}),
  });
  return restored;
}

export function changeMana(ctx: Ctx, unit: Unit, delta: number): void {
  const mana = Math.max(0, Math.min(unit.maxMana, unit.mana + delta));
  if (mana === unit.mana) return;
  unit.mana = mana;
  ctx.events.push({ type: "manaChanged", unit: unit.id, mana });
}

/** Sets a job resource (momentum, devotion...) to `value`, never below 0. */
export function setResource(ctx: Ctx, unit: Unit, resource: string, value: number): void {
  const next = Math.max(0, value);
  if ((unit.resources[resource] ?? 0) === next) return;
  unit.resources[resource] = next;
  ctx.events.push({ type: "resourceChanged", unit: unit.id, resource, value: next });
}

/**
 * Applies a status. Re-applying one the unit already has refreshes it: the
 * longer duration and the stronger potency win (statuses do not stack).
 */
export function applyStatus(
  ctx: Ctx,
  target: Unit,
  status: { status: string; turns: number; potency: number },
  source?: Unit,
): void {
  if (target.downed) return;
  const existing = target.statuses.find((s) => s.status === status.status);
  if (existing) {
    existing.turnsLeft = Math.max(existing.turnsLeft, status.turns);
    existing.potency = Math.max(existing.potency, status.potency);
  } else {
    target.statuses.push({
      status: status.status,
      turnsLeft: status.turns,
      potency: status.potency,
      ...(source ? { source: source.id } : {}),
    });
  }
  ctx.events.push({
    type: "statusApplied",
    unit: target.id,
    status: status.status,
    turns: status.turns,
    potency: status.potency,
  });
}

export function removeStatus(ctx: Ctx, target: Unit, statusId: string): void {
  const before = target.statuses.length;
  target.statuses = target.statuses.filter((s) => s.status !== statusId);
  if (target.statuses.length !== before) {
    ctx.events.push({ type: "statusExpired", unit: target.id, status: statusId });
  }
}

/** Puts terrain on a hex (replacing what was there), or clears it with null. */
export function setTerrain(
  ctx: Ctx,
  h: Hex,
  terrain: { terrain: string; turns: number; potency: number } | null,
  source?: Unit,
): void {
  const key = hexKey(h);
  if (terrain === null) {
    if (!(key in ctx.state.arena.terrain)) return;
    delete ctx.state.arena.terrain[key];
    ctx.events.push({ type: "terrainChanged", hex: h, terrain: null });
    return;
  }
  ctx.state.arena.terrain[key] = {
    terrain: terrain.terrain,
    turnsLeft: terrain.turns,
    potency: terrain.potency,
    ...(source ? { source: source.id } : {}),
  };
  ctx.events.push({ type: "terrainChanged", hex: h, terrain: terrain.terrain });
}

/**
 * Pushes a unit up to `distance` hexes in a direction. It stops early at a
 * wall, another unit or the arena edge. Returns the hexes actually moved.
 */
export function pushUnit(ctx: Ctx, unit: Unit, direction: number, distance: number): number {
  if (unit.downed) return 0;
  const from = unit.position;
  let moved = 0;
  while (moved < distance) {
    const next = hexStep(unit.position, direction);
    if (!isFree(ctx.state, next)) break;
    unit.position = next;
    moved++;
  }
  if (moved > 0) ctx.events.push({ type: "pushed", unit: unit.id, from, to: unit.position });
  return moved;
}

/** Applies one on-hit effect of a gear affix to the target of a successful hit. */
export function applyOnHit(ctx: Ctx, attacker: Unit, target: Unit, apply: OnHitApply): void {
  switch (apply.type) {
    case "status":
      applyStatus(ctx, target, apply, attacker);
      return;
    case "push":
      pushUnit(ctx, target, hexDirection(attacker.position, target.position), apply.distance);
      return;
    case "terrain":
      setTerrain(ctx, target.position, apply, attacker);
      return;
  }
}
