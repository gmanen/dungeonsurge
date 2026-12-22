/** What the action fight says about itself in words. Pure. */
import type { Content } from "@dungeonsurge/content";
import { brawlMove, type BrawlState, type UnitId } from "@dungeonsurge/core";

/** What a companion is doing, in a few words, for its card. */
export function doing(
  content: Content,
  s: BrawlState,
  id: UnitId,
  name: (id: UnitId) => string,
): string {
  const body = s.bodies[id];
  const unit = s.combat.units[id];
  if (!body || !unit) return "";
  if (unit.downed) return "Down";
  if (body.move && !body.move.struck) {
    const move = brawlMove(content, body.move.id);
    if (move.long) return `Casting ${move.name}`;
  }
  if (body.move && brawlMove(content, body.move.id).brace) return "Holding the shield";
  const { plan } = body;
  if (!plan) return "Looking around";
  switch (plan.kind) {
    case "fight":
      return `Fighting ${name(plan.on)}`;
    case "support":
      return `Helping ${name(plan.on)}`;
    case "cover":
      return `Guarding ${name(plan.on)}`;
    case "heal":
      return `Healing ${name(plan.on)}`;
    case "shelter":
      return "Raising the shield";
    case "regroup":
      return `Getting behind ${name(plan.on)}`;
    case "evade":
      return "Getting clear";
    case "big":
      return "Preparing a spell";
  }
}

export const controls = (walkKeys: string): Array<[string, string]> => [
  [walkKeys, "Move"],
  ["Mouse", "Aim"],
  ["Left click", "Attack. Hold it to keep striking"],
  ["1 to 5", "Skills, towards the pointer"],
  ["Space", "Dodge the way you move. Blows pass through you"],
  ["Esc or P", "Pause"],
];
