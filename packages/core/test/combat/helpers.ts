/** Helpers for fight tests: small fights set up by hand. */
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  buildUnitSpec,
  createCombat,
  hex,
  hexesWithin,
  hexKey,
  monsterUnitSpec,
  moveOf,
  passivesOf,
  stepCombat,
  type CombatEvent,
  type CombatInput,
  type CombatState,
  type Placement,
  type UnitSpec,
} from "../../src/index.ts";
import { content } from "../helpers.ts";

export interface Scene {
  state: CombatState;
  content: Content;
  /** Unit ids by short name: "brakk", "dorn"... */
  ids: Record<string, string>;
}

export type Place = [x: number, y: number];

const COMPANIONS = {
  dorn: "dorn",
  finch: "finch",
  quill: "quill",
  odo: "odo",
} as const;

const build = (c: Content, id: string): UnitSpec => {
  const preset = indexContent(c).builds.get(id);
  if (!preset) throw new Error(`unknown preset ${id}`);
  return buildUnitSpec(c, preset);
};

/** Adds skills to a unit, on top of what it knows. */
function taught(c: Content, spec: UnitSpec, extra: Record<string, number> = {}): UnitSpec {
  const skills = { ...spec.skills, ...extra };
  const active = Object.keys(extra).filter((id) => indexContent(c).skills.get(id)?.move);
  return {
    ...spec,
    skills,
    loadout: [...new Set([...spec.loadout, ...active])],
    passives: passivesOf(c, skills),
  };
}

/**
 * An empty field with the player's character (Brakk unless `leader` names
 * another preset), the companions named and the monsters named, each where
 * told. Monsters keep still unless `awake`; no companion has a big move ready
 * and nobody opens for the player.
 */
export function scene(
  who: {
    brakk: Place;
    companions?: Partial<Record<keyof typeof COMPANIONS, Place>>;
    monsters: Array<[monster: string, at: Place]>;
  },
  options: {
    awake?: boolean;
    seed?: number;
    /** Preset of the player's character. */
    leader?: string;
    /** Skills taught to the player's character, or to a companion by name. */
    skills?: Partial<Record<keyof typeof COMPANIONS | "brakk", Record<string, number>>>;
    /** Hexes with rock on them. */
    blocked?: Array<[q: number, r: number]>;
    content?: Content;
  } = {},
): Scene {
  const base = options.content ?? content;
  const tuned: Content = {
    ...base,
    combat: { ...base.combat, openings: { ...base.combat.openings, first: 1e6 } },
    monsters: options.awake
      ? base.monsters
      : base.monsters.map((m) => ({ ...m, speed: 1e-6, every: 1e6 })),
  };
  const names = Object.keys(who.companions ?? {}) as Array<keyof typeof COMPANIONS>;
  const place = ([x, y]: Place) => ({ x, y });
  const units: Placement[] = [
    {
      spec: taught(
        tuned,
        build(tuned, options.leader ?? "warrior-sword-and-board"),
        options.skills?.brakk,
      ),
      team: "players",
      at: place(who.brakk),
    },
    ...names.map((n) => ({
      spec: taught(tuned, build(tuned, COMPANIONS[n]), options.skills?.[n]),
      team: "players" as const,
      at: place(who.companions?.[n] as Place),
    })),
    ...who.monsters.map(([monster, at]) => ({
      spec: monsterUnitSpec(tuned, monster),
      team: "monsters" as const,
      at: place(at),
    })),
  ];
  const rock = new Set((options.blocked ?? []).map(([q, r]) => hexKey(hex(q, r))));
  const state = createCombat(tuned, {
    seed: options.seed ?? 1,
    floor: hexesWithin(hex(0, 0), 12)
      .map(hexKey)
      .filter((k) => !rock.has(k)),
    units,
  });
  const ids: Record<string, string> = { brakk: "p1" };
  names.forEach((n, i) => (ids[n] = `p${i + 2}`));
  for (const [id, body] of Object.entries(state.bodies)) {
    body.nextAt = options.awake ? 0 : 1e6;
    if (id === "p1") continue;
    for (const skill of state.units[id]?.loadout ?? [])
      if (moveOf(tuned, state.units[id] as never, skill).cooldown) body.ready[skill] = 1e6;
  }
  return { state, content: tuned, ids };
}

/** Plays `seconds`, with the same input held (a skill or a dodge is pressed once). */
export function play(sc: Scene, seconds: number, input: CombatInput = {}): CombatEvent[] {
  const ticks = Math.round(seconds / sc.content.combat.tickSeconds);
  const step = stepCombat(sc.content, sc.state, input, ticks);
  sc.state = step.state;
  return step.events;
}

/** Taps the attack button towards `aim`, then lets `seconds` go by. */
export const tap = (
  sc: Scene,
  seconds: number,
  aim: CombatInput["aim"] & object,
): CombatEvent[] => [
  ...play(sc, sc.content.combat.tickSeconds, { attack: true, aim }),
  ...play(sc, seconds, { aim }),
];

/** The body of a unit, by id or short name. */
export const body = (sc: Scene, who: string) => {
  const b = sc.state.bodies[sc.ids[who] ?? who];
  if (!b) throw new Error(`no unit ${who}`);
  return b;
};
export const unit = (sc: Scene, who: string) => {
  const u = sc.state.units[sc.ids[who] ?? who];
  if (!u) throw new Error(`no unit ${who}`);
  return u;
};

/** Has a unit begin a move now, aimed at somebody. */
export function begin(sc: Scene, who: string, move: string, target: string): void {
  const m = moveOf(sc.content, unit(sc, who), move);
  const b = body(sc, who);
  const at = body(sc, target).pos;
  const now = sc.state.time;
  b.angle = Math.atan2(at.y - b.pos.y, at.x - b.pos.x);
  b.target = unit(sc, target).id;
  b.move = {
    id: move,
    startedAt: now,
    hitsAt: now + m.windup,
    endsAt: now + m.windup + m.recover,
    struck: false,
    target: unit(sc, target).id,
    at: { ...at },
    ...(m.long ? { setbacks: 0 } : {}),
  };
}

/** Puts a status on somebody, by hand. */
export function suffer(sc: Scene, who: string, status: string, seconds = 5, potency = 1): void {
  const rules = indexContent(sc.content).statuses.get(status);
  if (!rules) throw new Error(`unknown status ${status}`);
  unit(sc, who).statuses.push({
    status,
    secondsLeft: seconds,
    potency,
    ...(rules.flags ? { flags: [...rules.flags] } : {}),
  } as never);
}

export const of = <T extends CombatEvent["type"]>(events: CombatEvent[], type: T) =>
  events.filter((e): e is Extract<CombatEvent, { type: T }> => e.type === type);
