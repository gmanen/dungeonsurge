/**
 * Setups and payoffs in a fight (D28): which payoffs held, on which statuses,
 * who had applied those, and what became of the setups companions laid for
 * their leader (the rules that carry `leaderExploits`).
 *
 * Read from the fight's events. One thing the events do not say: who applied
 * a status (`statusApplied` has no source). The state does
 * (`StatusInstance.source`), so whoever plays the fight writes it down after
 * each command (`FightNotes.statusSources`, as `simulateFight` does). Without
 * those notes every setup is reported as applied by "unknown": nothing is
 * guessed from the order of the events.
 */
import { indexContent, statusesApplied, statusesCaused, type Content } from "@dungeonsurge/content";
import type { CombatEvent, CombatState, UnitId } from "../combat/types.ts";

/**
 * Who had last applied a status a payoff held on, seen from the unit that
 * paid off: itself, the leader or a companion of its side, another unit of
 * its side, an enemy, or nobody the notes know of.
 */
export type SetupBy = "self" | "leader" | "companion" | "ally" | "enemy" | "unknown";

export const SETUP_BY: readonly SetupBy[] = [
  "self",
  "leader",
  "companion",
  "ally",
  "enemy",
  "unknown",
];

/** A count per kind of setter. */
export type SetupSplit = Record<SetupBy, number>;

export const noSetups = (): SetupSplit => ({
  self: 0,
  leader: 0,
  companion: 0,
  ally: 0,
  enemy: 0,
  unknown: 0,
});

/** The payoff of one skill of one unit in a fight. */
export interface PayoffReport {
  /** Who used the skill. */
  unit: UnitId;
  skill: string;
  /** Times the payoff held: one per carrier each use (the `paidOff` events). */
  times: number;
  /**
   * Of those, the times it held on a status another unit of its side had
   * applied: a setup somebody laid for it.
   */
  setUpByAllies: number;
  /**
   * By status it held on, who had last applied it. A payoff that held on two
   * statuses at once counts under both, so these can add up to more than `times`.
   */
  statuses: Record<string, SetupSplit>;
}

/** A companion's rule that sets its leader up (`leaderExploits`) in a fight. */
export interface SetupReport {
  unit: UnitId;
  skill: string;
  /** Times the rule was used: setups laid. */
  laid: number;
  /** Of those, the uses whose status a payoff of the companion's side then held on. */
  used: number;
}

export interface ComboReport {
  /** One entry per unit and skill whose payoff held at least once, in the order they first did. */
  payoffs: PayoffReport[];
  /** One entry per companion and rule that carries `leaderExploits`, used or not, in unit and loadout order. */
  setups: SetupReport[];
}

/** One use of a setup rule, until a payoff holds on what it applied. */
interface SetupUse {
  report: SetupReport;
  used: boolean;
}

/** A status on a unit: who applied it, and the setup rule's use it came from, if any. */
interface Applied {
  by: UnitId | undefined;
  use: SetupUse | null;
}

/**
 * The setups and payoffs of a fight, from its events and the state they led
 * to. `sources` says who applied the status of each `statusApplied` event, by
 * the event's place in `events` (`FightNotes.statusSources`).
 *
 * A setup counts as used when a payoff holds on a status that came from it:
 * one the rule's own use applied, or one that use led to later (a blade it
 * coated, ground it left), for as long as the status stays on its bearer.
 */
export function comboReport(
  content: Content,
  state: CombatState,
  events: readonly CombatEvent[],
  sources: Readonly<Record<number, UnitId>> = {},
): ComboReport {
  const index = indexContent(content);
  const units = state.units;
  const keyOf = (unit: UnitId, id: string): string => `${unit}|${id}`;

  // Statuses a coated blade gives, by the status it gives: status -> the coatings that give it.
  const coatings = new Map<string, string[]>();
  for (const status of content.statuses) {
    for (const rule of status.rules ?? []) {
      if (rule.type !== "coating") continue;
      coatings.set(rule.status, [...(coatings.get(rule.status) ?? []), status.id]);
    }
  }

  // Every setup rule of every companion, used or not.
  const setups = new Map<string, SetupReport>();
  const ids = Object.keys(units).sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
  for (const id of ids) {
    const unit = units[id];
    if (unit?.role !== "companion") continue;
    for (const skill of unit.loadout) {
      const carries = index.skills.get(skill)?.trigger?.some((c) => c.type === "leaderExploits");
      if (carries) setups.set(keyOf(id, skill), { unit: id, skill, laid: 0, used: 0 });
    }
  }
  const leadsTo = (skill: string): string[] => {
    const read = index.skills.get(skill);
    return read ? statusesCaused(content, read) : [];
  };
  const appliesItself = (skill: string, status: string): boolean => {
    const read = index.skills.get(skill);
    return read !== undefined && statusesApplied(read).includes(status);
  };

  const payoffs = new Map<string, PayoffReport>();
  const setter = (user: UnitId, by: UnitId | undefined): SetupBy => {
    const from = by === undefined ? undefined : units[by];
    if (!from) return "unknown";
    if (from.id === user) return "self";
    if (from.team !== units[user]?.team) return "enemy";
    return from.role ?? "ally";
  };

  /** The statuses units carry right now, as far as the events tell. */
  const live = new Map<string, Applied>();
  /**
   * What `live` held when the last skill was used, for the entries changed
   * since: a payoff is judged on the setups in place as its skill is used,
   * not on what the skill itself applies on the way.
   */
  const before = new Map<string, Applied | undefined>();
  const change = (key: string, applied: Applied | null): void => {
    if (!before.has(key)) before.set(key, live.get(key));
    if (applied) live.set(key, applied);
    else live.delete(key);
  };
  /** Each companion's latest use of a setup rule, by the status it leads to. */
  const latestUse = new Map<string, SetupUse>();
  /** The last skill used in the turn in progress. */
  let lastSkill: { unit: UnitId; skill: string } | null = null;

  for (const [at, event] of events.entries()) {
    switch (event.type) {
      case "turnStarted":
      case "turnEnded":
        lastSkill = null;
        break;
      case "skillUsed": {
        lastSkill = { unit: event.unit, skill: event.skill };
        before.clear();
        const report = setups.get(keyOf(event.unit, event.skill));
        if (!report) break;
        report.laid++;
        const use: SetupUse = { report, used: false };
        for (const status of leadsTo(event.skill)) latestUse.set(keyOf(event.unit, status), use);
        break;
      }
      case "statusApplied": {
        const by = sources[at];
        let use: SetupUse | null = null;
        if (by !== undefined) {
          const own = latestUse.get(keyOf(by, event.status));
          // Another skill of its own that applies the status itself is not the setup rule's doing.
          const otherSkill =
            lastSkill?.unit === by &&
            lastSkill.skill !== own?.report.skill &&
            appliesItself(lastSkill.skill, event.status);
          if (own && !otherSkill) {
            use = own;
          } else {
            // A blade somebody's setup rule coated: what its hits apply comes from that use.
            for (const coating of coatings.get(event.status) ?? []) {
              use = live.get(keyOf(by, coating))?.use ?? null;
              if (use) break;
            }
          }
        }
        change(keyOf(event.unit, event.status), { by, use });
        break;
      }
      case "statusExpired":
        change(keyOf(event.unit, event.status), null);
        break;
      case "downed":
        // A downed unit loses its statuses without an event for each.
        for (const key of [...live.keys()]) {
          if (key.startsWith(`${event.unit}|`)) change(key, null);
        }
        break;
      case "paidOff": {
        const key = keyOf(event.unit, event.skill);
        let report = payoffs.get(key);
        if (!report) {
          report = {
            unit: event.unit,
            skill: event.skill,
            times: 0,
            setUpByAllies: 0,
            statuses: {},
          };
          payoffs.set(key, report);
        }
        report.times++;
        let byAlly = false;
        for (const status of event.statuses) {
          const carried = keyOf(event.on, status);
          const applied = before.has(carried) ? before.get(carried) : live.get(carried);
          const who = setter(event.unit, applied?.by);
          const split = (report.statuses[status] ??= noSetups());
          split[who]++;
          if (who === "leader" || who === "companion" || who === "ally") byAlly = true;
          const use = applied?.use;
          if (use && !use.used && units[use.report.unit]?.team === units[event.unit]?.team) {
            use.used = true;
            use.report.used++;
          }
        }
        if (byAlly) report.setUpByAllies++;
        break;
      }
      default:
        break;
    }
  }

  return { payoffs: [...payoffs.values()], setups: [...setups.values()] };
}
