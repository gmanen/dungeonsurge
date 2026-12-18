/** Between the run and the combat engines: a room's fight laid out, and read back. */
import type { Content } from "@dungeonsurge/content";
import type { CombatSetup, CombatState, Unit } from "../combat/types.ts";
import { ELITE_TAG } from "../encounter/monster.ts";
import { encounterSetup } from "../encounter/setup.ts";
import type { FightReport, RunState } from "./types.ts";

/** Party indexes of the members who take part in a fight: those standing, in party order. */
export const fighters = (state: RunState): number[] =>
  state.party.flatMap((member, i) => (member.downed ? [] : [i]));

/**
 * The fight in progress, laid out for `createCombat` or `createActionFight`.
 * Standing members take the encounter's player starts in party order (unit
 * ids p1, p2...) with the HP they have now; downed members stay out.
 */
export function roomFightSetup(content: Content, state: RunState): CombatSetup {
  if (!state.fight) throw new Error("there is no fight in progress");
  const room = state.rooms[state.fight.room];
  if (!room?.encounter) throw new Error(`room "${state.fight.room}" has no encounter`);
  const members = fighters(state);
  const setup = encounterSetup(content, {
    encounter: room.encounter,
    party: members.map((i) => state.party[i]!.build),
    seed: state.fight.seed,
  });
  let player = 0;
  return {
    ...setup,
    units: setup.units.map((unit) => {
      if (unit.team !== "players") return unit;
      const member = state.party[members[player++] as number];
      return member ? { ...unit, hp: member.hp } : unit;
    }),
  };
}

/**
 * Reads a fight of `roomFightSetup` back into a report, in party order.
 * Members who stayed out keep their HP. `winner` is "players" only when the
 * players won; a fight still going (fleeing) reads as "monsters", which
 * `flee` ignores.
 */
export function runFightReport(
  _content: Content,
  state: RunState,
  combat: CombatState,
  seconds: number,
): FightReport {
  const members = fighters(state);
  const party = state.party.map((m) => ({ hp: m.hp, downed: m.downed }));
  members.forEach((memberIndex, i) => {
    const unit = combat.units[`p${i + 1}`];
    if (unit) party[memberIndex] = { hp: unit.downed ? 0 : unit.hp, downed: unit.downed };
  });
  const defeated = Object.values(combat.units)
    .filter((u: Unit) => u.team === "monsters" && u.downed)
    .map((u) => ({ monster: u.sourceId, level: u.level, elite: u.tags.includes(ELITE_TAG) }));
  return {
    winner: combat.winner === "players" ? "players" : "monsters",
    party,
    defeated,
    seconds,
  };
}
