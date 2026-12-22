/** Helpers for the fully action fight's tests: small fights set up by hand. */
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  createBrawl,
  stepBrawl,
  type BrawlEvent,
  type BrawlInput,
  type BrawlState,
} from "../../src/index.ts";
import { content } from "../helpers.ts";

const preset = (id: string) => {
  const build = indexContent(content).presets.get(id);
  if (!build) throw new Error(`unknown preset ${id}`);
  return build;
};

export interface Scene {
  state: BrawlState;
  content: Content;
  /** Unit ids by short name: "brakk", "dorn", "rat"... */
  ids: Record<string, string>;
}

type Place = [x: number, y: number];

/**
 * An empty field with Brakk, the companions named and the monsters named,
 * each where told. Monsters keep still unless `awake`; nobody has a big
 * move ready and nobody opens for the player.
 */
export function scene(
  who: {
    brakk: Place;
    companions?: Partial<Record<"dorn" | "finch" | "quill" | "odo", Place>>;
    monsters: Array<[monster: string, at: Place]>;
  },
  options: { awake?: boolean; seed?: number } = {},
): Scene {
  const presets = {
    dorn: "shieldbearer-recruit",
    finch: "marksman-recruit",
    quill: "evoker-recruit",
    odo: "chaplain-recruit",
  } as const;
  const names = Object.keys(who.companions ?? {}) as Array<keyof typeof presets>;
  const { brawl } = content;
  const fight = {
    ...(brawl.fights[0] as (typeof brawl.fights)[number]),
    id: "test",
    arenaRadius: 12,
    blocked: [],
    starts: [0, 1, 2, 3].map((q) => ({ q, r: 11 - q })),
    waves: [
      {
        standing: 0,
        monsters: who.monsters.map(([monster], i) => ({ monster, position: { q: i, r: -10 } })),
      },
    ],
  };
  const tuned: Content = {
    ...content,
    brawl: {
      ...brawl,
      fights: [fight],
      openings: { ...brawl.openings, first: 1e6 },
      monsters: options.awake
        ? brawl.monsters
        : brawl.monsters.map((m) => ({ ...m, speed: 1e-6, every: 1e6 })),
    },
  };
  const state = createBrawl(tuned, {
    fight: "test",
    leader: preset("warrior-sword-and-board"),
    companions: names.map((n) => preset(presets[n])),
    seed: options.seed ?? 1,
  });
  const ids: Record<string, string> = { brakk: "p1" };
  const put = (id: string, [x, y]: Place) => {
    const body = state.bodies[id];
    if (!body) throw new Error(`no unit ${id}`);
    body.pos = { x, y };
    body.nextAt = options.awake ? 0 : 1e6;
    for (const move of Object.keys(body.ready)) body.ready[move] = 1e6;
  };
  put("p1", who.brakk);
  names.forEach((n, i) => {
    ids[n] = `p${i + 2}`;
    put(`p${i + 2}`, who.companions?.[n] as Place);
  });
  who.monsters.forEach(([, at], i) => put(`m${i + 1}`, at));
  return { state, content: tuned, ids };
}

/** Plays `seconds`, with the same input held (a skill or a dodge is pressed once). */
export function play(sc: Scene, seconds: number, input: BrawlInput = {}): BrawlEvent[] {
  const events: BrawlEvent[] = [];
  const ticks = Math.round(seconds / sc.content.brawl.tickSeconds);
  for (let i = 0; i < ticks; i++) {
    const held = i === 0 ? input : { ...input, skill: undefined, dodge: false };
    const step = stepBrawl(sc.content, sc.state, held as BrawlInput);
    sc.state = step.state;
    events.push(...step.events);
  }
  return events;
}

export const body = (sc: Scene, id: string) => {
  const b = sc.state.bodies[id];
  if (!b) throw new Error(`no unit ${id}`);
  return b;
};
export const unit = (sc: Scene, id: string) => {
  const u = sc.state.combat.units[id];
  if (!u) throw new Error(`no unit ${id}`);
  return u;
};
/** Has a monster begin its big or plain move now, aimed at somebody. */
export function begin(sc: Scene, id: string, move: string, target: string): void {
  const m = sc.content.brawl.moves.find((x) => x.id === move);
  if (!m) throw new Error(`no move ${move}`);
  const b = body(sc, id);
  const at = body(sc, target).pos;
  const now = sc.state.time;
  b.angle = Math.atan2(at.y - b.pos.y, at.x - b.pos.x);
  b.target = target;
  b.move = {
    id: move,
    startedAt: now,
    hitsAt: now + m.windup,
    endsAt: now + m.windup + m.recover,
    struck: false,
    target,
    at: { ...at },
    ...(m.long ? { setbacks: 0 } : {}),
  };
}
export const of = <T extends BrawlEvent["type"]>(events: BrawlEvent[], type: T) =>
  events.filter((e): e is Extract<BrawlEvent, { type: T }> => e.type === type);
