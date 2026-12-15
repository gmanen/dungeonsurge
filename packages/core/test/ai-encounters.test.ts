/**
 * The AI profiles in the real encounters: what the monsters of `monsters.json`
 * do when the starter party walks into the fights of `encounters.json`.
 * The rules of each profile are tested on small scenes in `ai.test.ts`.
 */
import { describe, expect, it } from "vitest";
import {
  applyCommand,
  chooseCommand,
  createCombat,
  encounterSetup,
  hexDistance,
  partyBuilds,
  profileOf,
  readLoadout,
  readSkill,
  simulateFight,
  type CombatState,
  type Command,
  type Hex,
  type Unit,
} from "../src/index.ts";
import { content } from "./helpers.ts";

const starter = partyBuilds(content, "starter");
const SEEDS = Array.from({ length: 10 }, (_, i) => i + 1);
/** Profiles are played in full during the first rounds; later everybody closes in to end the fight. */
const OPENING_ROUNDS = 5;

const aiOf = (monsterId: string) => content.monsters.find((m) => m.id === monsterId)?.ai;
const encountersWith = (ai: string) =>
  content.encounters.filter((e) => e.monsters.some((m) => aiOf(m.monster) === ai)).map((e) => e.id);

const standing = (state: CombatState, team: Unit["team"]) =>
  Object.values(state.units).filter((u) => u.team === team && !u.downed);
const nearest = (from: Hex, units: readonly Unit[]) =>
  Math.min(...units.map((u) => hexDistance(from, u.position)));

/**
 * Plays the opening rounds of an encounter and calls `watch` after every
 * command a monster gives, with the fight before and after it.
 */
function watchOpening(
  encounter: string,
  seed: number,
  watch: (actor: Unit, command: Command, before: CombatState, after: CombatState) => void,
): void {
  let state = createCombat(
    content,
    encounterSetup(content, { encounter, party: starter, seed }),
  ).state;
  while (state.winner === null && state.turn && state.round <= OPENING_ROUNDS) {
    const actor = state.units[state.turn.unit]!;
    const command = chooseCommand(content, state);
    const result = applyCommand(content, state, command);
    if (!result.ok) throw new Error(`illegal command ${JSON.stringify(command)}: ${result.error}`);
    if (actor.team === "monsters") watch(actor, command, state, result.state);
    state = result.state;
  }
}

describe("kiters in the real encounters", () => {
  const encounters = encountersWith("kiter");

  it("some encounters have kiters", () => {
    expect(encounters.length).toBeGreaterThan(0);
  });

  it.each(encounters)(
    "at %s they shoot from a distance and do not end their turn in reach",
    (id) => {
      let turns = 0;
      let endedInReach = 0;
      let shots = 0;
      let shotsFromAfar = 0;
      for (const seed of SEEDS) {
        watchOpening(id, seed, (actor, command, before, after) => {
          if (actor.ai !== "kiter") return;
          if (command.type === "attack") {
            shots++;
            const target = before.units[command.target]!;
            if (hexDistance(actor.position, target.position) >= 2) shotsFromAfar++;
          }
          const me = after.units[actor.id]!;
          const party = standing(after, "players");
          if (command.type === "endTurn" && !me.downed && party.length > 0) {
            turns++;
            if (nearest(me.position, party) <= 1) endedInReach++;
          }
        });
      }
      expect(shots, "the kiters never attacked").toBeGreaterThan(SEEDS.length);
      expect(shotsFromAfar / shots).toBeGreaterThanOrEqual(0.85);
      expect(endedInReach / turns).toBeLessThanOrEqual(0.15);
    },
  );
});

describe("supports in the real encounters", () => {
  const encounters = encountersWith("support");

  it("some encounters have supports", () => {
    expect(encounters.length).toBeGreaterThan(0);
  });

  it.each(encounters)("at %s they stay behind their front line and out of reach", (id) => {
    let turns = 0;
    let behind = 0;
    let endedInReach = 0;
    for (const seed of SEEDS) {
      watchOpening(id, seed, (actor, command, _before, after) => {
        if (actor.ai !== "support" || command.type !== "endTurn") return;
        const me = after.units[actor.id]!;
        const party = standing(after, "players");
        // The front line: allies that walk up to the enemy.
        const front = standing(after, "monsters").filter((u) => {
          const profile = profileOf(content, u);
          return profile.staysBehind === 0 && profile.standOff === 0;
        });
        if (me.downed || party.length === 0 || front.length === 0) return;
        turns++;
        const mine = nearest(me.position, party);
        if (mine > Math.min(...front.map((u) => nearest(u.position, party)))) behind++;
        if (mine <= 1) endedInReach++;
      });
    }
    expect(turns).toBeGreaterThan(SEEDS.length);
    expect(behind / turns).toBeGreaterThanOrEqual(0.85);
    expect(endedInReach / turns).toBeLessThanOrEqual(0.15);
  });

  it.each(encounters)("at %s they heal their wounded allies, and never a healthy one", (id) => {
    let fightsWithHealing = 0;
    for (const seed of SEEDS) {
      const fight = simulateFight(
        content,
        encounterSetup(content, { encounter: id, party: starter, seed }),
      );
      const supports = Object.values(fight.state.units).filter((u) => u.ai === "support");
      const healed = fight.units
        .filter((u) => supports.some((s) => s.id === u.id))
        .reduce((total, u) => total + u.healingDone, 0);
      if (healed > 0) fightsWithHealing++;

      // Every healing skill a support used restored hit points.
      const healsBy = new Map(supports.map((s) => [s.id, { used: 0, landed: 0 }]));
      for (const event of fight.events) {
        if (event.type === "skillUsed") {
          const tally = healsBy.get(event.unit);
          const unit = fight.state.units[event.unit]!;
          if (tally && readSkill(content, unit, event.skill)?.use === "heal") tally.used++;
        } else if (event.type === "healed" && event.source !== undefined && event.amount > 0) {
          const tally = healsBy.get(event.source);
          if (tally) tally.landed++;
        }
      }
      for (const [unit, tally] of healsBy) {
        expect(tally.landed, `${unit} wasted a heal at ${id}, seed ${seed}`).toBeGreaterThanOrEqual(
          tally.used,
        );
      }
    }
    expect(fightsWithHealing).toBeGreaterThanOrEqual(SEEDS.length * 0.7);
  });
});

describe("ambushers in the real encounters", () => {
  const encounters = encountersWith("ambusher");

  it("some encounters have ambushers", () => {
    expect(encounters.length).toBeGreaterThan(0);
  });

  it("they hold their ground while the party is together and out of reach", () => {
    let waits = 0;
    let held = 0;
    for (const [id, seed] of encounters.flatMap((id) => SEEDS.map((seed) => [id, seed] as const))) {
      const turnStarts = new Map<string, CombatState>();
      watchOpening(id, seed, (actor, command, before, after) => {
        if (actor.ai !== "ambusher") return;
        const turn = `${actor.id}:${before.round}`;
        if (!turnStarts.has(turn)) turnStarts.set(turn, before);
        if (command.type !== "endTurn") return;

        const start = turnStarts.get(turn)!;
        const me = start.units[actor.id]!;
        const party = standing(start, "players");
        const together = party.every((p) =>
          party.some((o) => o.id !== p.id && hexDistance(o.position, p.position) <= 2),
        );
        const reach = Math.max(
          me.attack.range,
          ...readLoadout(content, me).map((skill) => skill.targeting.range),
        );
        const outOfReach = nearest(me.position, party) > me.movement + reach;
        const patient = start.round <= profileOf(content, me).patience && me.hp >= me.maxHp;
        if (!patient || !together || !outOfReach) return;

        waits++;
        if (hexDistance(after.units[actor.id]!.position, me.position) === 0) held++;
      });
    }
    expect(waits, "the ambushers never had a reason to wait").toBeGreaterThan(0);
    expect(held).toBe(waits);
  });
});
