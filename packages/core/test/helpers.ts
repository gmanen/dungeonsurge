/** Shared helpers for rules tests. Import from here rather than re-creating fights by hand. */
import {
  indexContent,
  loadContent,
  type CharacterBuild,
  type Content,
} from "@dungeonsurge/content";
import { expect } from "vitest";
import {
  applyCommand,
  createCombat,
  hex,
  type CombatEvent,
  type CombatState,
  type Command,
  type Hex,
  type TeamId,
  type UnitSpec,
} from "../src/index.ts";

/** The real game data. */
export const content: Content = loadContent();

/**
 * The real data with luck removed: every attack hits and nothing crits.
 * Use it when a test is about a rule, not about dice.
 */
export const sureContent: Content = (() => {
  const c = JSON.parse(JSON.stringify(content)) as Content;
  c.rules.combat.hit = { base: 1, perPoint: 0, min: 1, max: 1 };
  c.rules.combat.crit = { base: 0, perDex: 0, multiplier: 1 };
  return c;
})();

/**
 * Four preset characters of the player's jobs, one per first job: Brakk
 * (Warrior), Sister Elin (Acolyte), Orwen (Mage) and Pim (Thief). All four are
 * leaders, so the fight is lost when all four are down. For tests about the
 * fight rules that want a varied squad, whatever the parties in the data are.
 */
export function starterSquad(): CharacterBuild[] {
  const presets = indexContent(content).presets;
  return ["warrior-sword-and-board", "acolyte-healer", "mage-fire", "thief-daggers"].map((id) => {
    const build = presets.get(id);
    if (!build) throw new Error(`no preset "${id}" in the data`);
    return build;
  });
}

/** A plain unit: 5 in every stat, a sword-like attack, no skills. Override what the test is about. */
export function spec(overrides: Partial<UnitSpec> = {}): UnitSpec {
  return {
    name: "Unit",
    kind: "character",
    sourceId: "test",
    level: 1,
    stats: { str: 5, dex: 5, agi: 5, con: 5, int: 5, spi: 5 },
    armor: 0,
    attack: { range: 1, damage: 6, stat: "str" },
    skills: {},
    loadout: [],
    onHit: [],
    tags: [],
    ...overrides,
  };
}

export interface Placement {
  team: TeamId;
  at: [q: number, r: number];
  spec?: Partial<UnitSpec>;
}

/**
 * Starts a fight on an empty arena. Units get ids p1, p2... and m1, m2... in
 * the order given per team.
 */
export function startFight(
  units: Placement[],
  options: {
    seed?: number;
    radius?: number;
    blocked?: Array<[number, number]>;
    content?: Content;
  } = {},
): CombatState {
  return createCombat(options.content ?? sureContent, {
    seed: options.seed ?? 1,
    arenaRadius: options.radius ?? 5,
    blocked: (options.blocked ?? []).map(([q, r]) => hex(q, r)),
    units: units.map((u) => ({ spec: spec(u.spec), team: u.team, position: hex(...u.at) })),
  }).state;
}

/** Applies a command that must be legal; returns the new state and its events. */
export function act(
  state: CombatState,
  command: Command,
  c: Content = sureContent,
): { state: CombatState; events: CombatEvent[] } {
  const result = applyCommand(c, state, command);
  if (!result.ok) throw new Error(`expected a legal command, got: ${result.error}`);
  return { state: result.state, events: result.events };
}

/** The error an illegal command produces. Fails the test if the command is accepted. */
export function refusal(state: CombatState, command: Command, c: Content = sureContent): string {
  const result = applyCommand(c, state, command);
  expect(result.ok, "expected the command to be refused").toBe(false);
  return result.ok ? "" : result.error;
}

/** Ends turns until it is `unitId`'s turn. Returns the state and every event on the way. */
export function turnOf(
  state: CombatState,
  unitId: string,
  c: Content = sureContent,
): { state: CombatState; events: CombatEvent[] } {
  const events: CombatEvent[] = [];
  for (let i = 0; i < 200 && state.turn && state.turn.unit !== unitId; i++) {
    const step = act(state, { type: "endTurn" }, c);
    state = step.state;
    events.push(...step.events);
  }
  expect(state.turn?.unit, `it never became ${unitId}'s turn`).toBe(unitId);
  return { state, events };
}

/** Ends `unitId`'s current turn and comes back to its next one. */
export function nextTurnOf(
  state: CombatState,
  unitId: string,
  c: Content = sureContent,
): { state: CombatState; events: CombatEvent[] } {
  const first = act(turnOf(state, unitId, c).state, { type: "endTurn" }, c);
  const rest = turnOf(first.state, unitId, c);
  return { state: rest.state, events: [...first.events, ...rest.events] };
}

export const at = (q: number, r: number): Hex => hex(q, r);

/** Events of one type, typed. */
export function eventsOf<T extends CombatEvent["type"]>(
  events: CombatEvent[],
  type: T,
): Array<Extract<CombatEvent, { type: T }>> {
  return events.filter((e): e is Extract<CombatEvent, { type: T }> => e.type === type);
}

/**
 * Spec overrides with some stats changed from the default 5. Handy values:
 * - `con: 50`: lots of HP, so a unit can be hit many times
 * - `str: 8`: with the default weapon (6 damage) a plain hit deals exactly 10 before armor
 * - `agi`: a unit with at least 10 more AGI than another always acts before it
 */
export const stats = (changes: Record<string, number>): Partial<UnitSpec> => ({
  stats: { ...spec().stats, ...changes },
});

/** Lots of HP, so a test can hit a unit many times. */
export const tough: Partial<UnitSpec> = stats({ con: 50 });

/** STR 8: with the default weapon (6 damage) a plain hit deals exactly 10 before armor. */
export const strong: Partial<UnitSpec> = stats({ str: 8 });

/**
 * Spec overrides for a unit that has learned `skills` (id -> level), with
 * every active one equipped. Passives and reactions are simply known.
 */
export function knows(
  skills: Record<string, number>,
  extra: Partial<UnitSpec> = {},
): Partial<UnitSpec> {
  const active = new Set(sureContent.skills.filter((s) => s.kind === "active").map((s) => s.id));
  return { skills, loadout: Object.keys(skills).filter((id) => active.has(id)), ...extra };
}

/** A copy of the game data with a change applied, for rules that no shipped skill uses yet. */
export function contentWith(change: (c: Content) => void, base: Content = sureContent): Content {
  const c = JSON.parse(JSON.stringify(base)) as Content;
  change(c);
  return c;
}

/** The real data with every attack missing. */
export const missContent: Content = contentWith((c) => {
  c.rules.combat.hit = { base: 0, perPoint: 0, min: 0, max: 0 };
});

/** Damage events on one unit, in order. */
export const damageTo = (events: CombatEvent[], unit: string): number[] =>
  eventsOf(events, "damaged")
    .filter((e) => e.unit === unit)
    .map((e) => e.amount);
