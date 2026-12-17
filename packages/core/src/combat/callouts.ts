/**
 * Callouts: what characters say when they set an ally up, and when they cash
 * in on a setup (D28), read from `statuses.json` (`callouts`). Text for now,
 * voice lines later. Pure: the caller says which line to pick (`pick`), so
 * the same fight shows the same lines. Monsters say nothing.
 */
import { indexContent, payoffStatuses, statusesCaused, type Content } from "@dungeonsurge/content";
import { hexEquals, type Hex } from "../hex.ts";
import type { CombatState, Unit, UnitId } from "./types.ts";

export interface Callout {
  /** Who says it. */
  unit: UnitId;
  kind: "setup" | "payoff";
  /** The status it is about. */
  status: string;
  text: string;
}

/**
 * Statuses that a skill of `unit`'s allies (characters on its side, itself
 * excluded) gains from: a payoff, or a trigger that asks for them.
 */
export function statusesAlliesExploit(
  content: Content,
  state: CombatState,
  unit: Unit,
): Set<string> {
  const skills = indexContent(content).skills;
  const wanted = new Set<string>();
  for (const ally of Object.values(state.units)) {
    if (ally.id === unit.id || ally.downed || ally.team !== unit.team || ally.kind !== "character")
      continue;
    for (const id of ally.loadout) {
      const skill = skills.get(id);
      if (!skill) continue;
      for (const s of payoffStatuses(skill)) wanted.add(s);
      for (const c of skill.trigger ?? []) {
        if (c.type === "targetHasStatus") for (const s of c.statuses) wanted.add(s);
      }
    }
  }
  return wanted;
}

/**
 * What `unitId` says as it uses `skillId` aimed at `target`: a setup line
 * when the skill lays a status that one of its allies can exploit. Null when
 * it lays none, or the speaker is not a character.
 */
export function setupCallout(
  content: Content,
  state: CombatState,
  unitId: UnitId,
  skillId: string,
  target: Hex,
  pick = 0,
  name: NameOf = (u) => u.name,
): Callout | null {
  const unit = state.units[unitId];
  const skill = indexContent(content).skills.get(skillId);
  if (!unit || !skill || unit.kind !== "character") return null;
  const wanted = statusesAlliesExploit(content, state, unit);
  const statuses = indexContent(content).statuses;
  for (const id of statusesCaused(content, skill)) {
    const lines = statuses.get(id)?.callouts?.setup;
    if (!wanted.has(id) || !lines) continue;
    const aimed = Object.values(state.units).find(
      (u) => !u.downed && hexEquals(u.position, target),
    );
    return { unit: unitId, kind: "setup", status: id, text: say(lines, pick, unit, aimed, name) };
  }
  return null;
}

/**
 * What a character says as its skill pays off (a `paidOff` event): `on` is
 * who carried the setup. Null for monsters and for statuses with no lines.
 */
export function payoffCallout(
  content: Content,
  state: CombatState,
  event: { unit: UnitId; on: UnitId; statuses: string[] },
  pick = 0,
  name: NameOf = (u) => u.name,
): Callout | null {
  const unit = state.units[event.unit];
  if (!unit || unit.kind !== "character") return null;
  const statuses = indexContent(content).statuses;
  for (const id of event.statuses) {
    const lines = statuses.get(id)?.callouts?.payoff;
    if (!lines) continue;
    return {
      unit: unit.id,
      kind: "payoff",
      status: id,
      text: say(lines, pick, unit, state.units[event.on], name),
    };
  }
  return null;
}

/** How a unit is named in a line (the client may tell two Giant Rats apart). */
export type NameOf = (unit: Unit) => string;

function say(
  lines: readonly string[],
  pick: number,
  user: Unit,
  target: Unit | undefined,
  name: NameOf,
): string {
  const line = lines[((Math.trunc(pick) % lines.length) + lines.length) % lines.length] as string;
  return line
    .replaceAll("{user}", name(user))
    .replaceAll("{target}", target ? name(target) : "them");
}
