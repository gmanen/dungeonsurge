/**
 * A fight in place, as the real-time HUD sees it: an `ActionFight` that
 * starts from the run's `fight.action` and whose every step is a `stepRun`
 * with the leader's input in fight coordinates (`RunInput.fight`). The HUD
 * keeps its queue, its log, its callouts and its pause; the run stays the
 * one truth. Once the run's fight is over the fight stays as it last was,
 * and the world screen takes the HUD down.
 */
import type { ActionState, UnitId } from "@dungeonsurge/core";
import { hexKey } from "@dungeonsurge/core";
import { startActionFight, type ActionFight, type Stepper } from "../action/fight.ts";
import type { RunSession } from "./session.ts";

export interface FightLink {
  fight: ActionFight;
  /**
   * False once the run's fight moved on without this one (a script stepped
   * the run directly): the screen then mounts the HUD again from the run.
   */
  inSync(): boolean;
}

export function fightFromRun(
  session: RunSession,
  options: { auto: boolean; speed: number },
): FightLink | null {
  const fight = session.state.fight;
  if (!fight) return null;
  let last: ActionState = fight.action;
  const stepper: Stepper = (_content, _state, input, stepOptions) => {
    if (!session.state.fight) return { state: last, events: [] };
    const step = session.step(
      { fight: input },
      stepOptions?.autoLeader ? { autoLeader: true } : undefined,
    );
    const events = step.events.flatMap((event) => (event.type === "fight" ? event.events : []));
    if (session.state.fight) last = session.state.fight.action;
    return { state: last, events };
  };
  const firstGroup = session.state.groups.find((g) => g.id === fight.groups[0]);
  const actionFight = startActionFight(
    session.content,
    {
      encounter: firstGroup?.encounter ?? "",
      party: session.state.party.map((member) => member.build),
      seed: session.state.seed,
    },
    { initial: fight.action, stepper, auto: options.auto, speed: options.speed },
  );
  return {
    fight: actionFight,
    inSync: () => {
      const now = session.state.fight;
      return now === null || now.action === last;
    },
  };
}

/**
 * The fight's units the party cannot see: monsters on a hex out of sight.
 * The party's own are always drawn.
 */
export function hiddenUnits(session: RunSession): Set<UnitId> {
  const state = session.state;
  const fight = state.fight;
  const out = new Set<UnitId>();
  if (!fight) return out;
  const visible = session.visible();
  for (const [id, who] of Object.entries(fight.units)) {
    if ("member" in who) continue;
    const unit = fight.action.combat.units[id];
    if (!unit) continue;
    if (!visible.has(hexKey(session.core.toWorld(state, unit.position)))) out.add(id);
  }
  return out;
}
