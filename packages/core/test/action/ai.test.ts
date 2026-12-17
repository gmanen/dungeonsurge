/**
 * The AI in real time (GDD 6.8, "Action combat"): the turn AI's judgement,
 * carried out over time, plus what turns never had: blows painted on the
 * ground before they land.
 */
import type { Content, Skill } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  aiOrder,
  applyCommand,
  chooseCommand,
  createActionFight,
  encounterSetup,
  hex,
  hexDistance,
  hexEquals,
  hexToWorld,
  isFree,
  inArena,
  partyBuilds,
  simulateFight,
  turnView,
  type ActionState,
  type AiOrder,
  type Cast,
  type CombatState,
  type Hex,
  type UnitSpec,
} from "../../src/index.ts";
import { content, contentWith, spec, sureContent, tough, type Placement } from "../helpers.ts";

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** A real-time fight on an empty arena. Ids p1, p2... and m1, m2... in the order given per team. */
function actionFight(units: Placement[], c: Content = sureContent, radius = 6): ActionState {
  return createActionFight(c, {
    seed: 1,
    arenaRadius: radius,
    blocked: [],
    units: units.map((u) => ({ spec: spec(u.spec), team: u.team, position: hex(...u.at) })),
  }).state;
}

/** Puts a blow being wound up on `unitId`, landing `in` seconds from now. */
function windUp(
  state: ActionState,
  unitId: string,
  blow: Partial<Cast> & { area: Hex[] },
  inSeconds: number,
): void {
  state.bodies[unitId]!.cast = {
    kind: "skill",
    target: blow.area[0] as Hex,
    startedAt: state.time,
    resolvesAt: state.time + inSeconds,
    ...blow,
  };
}

const leader = { role: "leader", ...tough } as const;
const companion = { role: "companion", ...tough } as const;
const monster = { kind: "monster", ...tough } as const;
const pos = (state: ActionState, id: string): Hex => state.combat.units[id]!.position;

/**
 * Whether the engine can carry the order out now or as soon as the unit has
 * the action points: hexes in the arena and open, an act the turn engine
 * accepts from where the unit stands, a dodge that is ready.
 */
function carriable(c: Content, state: ActionState, unitId: string, order: AiOrder): string | null {
  if (order.walkTo) {
    if (!inArena(state.combat, order.walkTo)) return "walks out of the arena";
    if (!hexEquals(order.walkTo, pos(state, unitId)) && !isFree(state.combat, order.walkTo)) {
      return `walks to a hex that is taken (${order.walkTo.q},${order.walkTo.r})`;
    }
  }
  const act = order.act;
  if (!act) return null;
  if (act.type === "dodge") {
    return state.time >= state.bodies[unitId]!.dodgeReadyAt ? null : "dodge not ready";
  }
  const view = turnView(c, state, unitId, { actionPoints: "turn" });
  const result = applyCommand(c, view, act);
  return result.ok ? null : `${JSON.stringify(act)}: ${result.error}`;
}

describe("painted ground", () => {
  // The leader at the back, its companion in front, a monster winding up a
  // blow on the companion's hex and around it.
  const scene = () => {
    const state = actionFight([
      { team: "players", at: [-3, 0], spec: leader },
      { team: "players", at: [0, 0], spec: companion },
      { team: "monsters", at: [2, 0], spec: monster },
    ]);
    const area = [hex(0, 0), hex(1, 0), hex(0, 1), hex(-1, 1)];
    return { state, area };
  };

  it("a companion steps out of a monster's painted area", () => {
    const { state, area } = scene();
    windUp(state, "m1", { area }, 0.9);
    const order = aiOrder(sureContent, state, "p2");
    expect(order.act).toBeUndefined();
    expect(order.walkTo).toBeDefined();
    const to = order.walkTo as Hex;
    expect(area.some((h) => hexEquals(h, to))).toBe(false);
    expect(hexDistance(to, pos(state, "p2"))).toBe(1);
    expect(isFree(state.combat, to)).toBe(true);
  });

  it("it dodges a blow about to land when walking out would come too late", () => {
    const { state, area } = scene();
    windUp(state, "m1", { area }, 0.1);
    const order = aiOrder(sureContent, state, "p2");
    expect(order.act?.type).toBe("dodge");
  });

  it("with its dodge not ready yet, it walks out anyway", () => {
    const { state, area } = scene();
    windUp(state, "m1", { area }, 0.1);
    state.bodies.p2!.dodgeReadyAt = state.time + 1;
    const order = aiOrder(sureContent, state, "p2");
    expect(order.act).toBeUndefined();
    expect(area.some((h) => hexEquals(h, order.walkTo as Hex))).toBe(false);
  });

  it("a blow aimed at it follows it: it steps out of the caster's reach, not just the area", () => {
    const state = actionFight([
      { team: "players", at: [-3, 0], spec: leader },
      { team: "players", at: [0, 0], spec: companion },
      {
        team: "monsters",
        at: [1, 0],
        spec: { ...monster, attack: { range: 2, damage: 6, stat: "str" } },
      },
    ]);
    windUp(
      state,
      "m1",
      { kind: "attack", targetUnit: "p2", target: hex(0, 0), area: [hex(0, 0)] },
      0.9,
    );
    const to = aiOrder(sureContent, state, "p2").walkTo as Hex;
    expect(hexDistance(to, pos(state, "m1"))).toBeGreaterThan(2);
  });

  it("monsters do not dodge, nor step out: the player has the edge", () => {
    const state = actionFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "monsters", at: [1, 0], spec: monster },
    ]);
    state.combat.units.p1!.facing = 3; // its back to the monster: the monster strikes from where it is
    windUp(state, "p1", { area: [hex(1, 0), hex(2, 0)] }, 0.1);
    const order = aiOrder(sureContent, state, "m1");
    expect(order.act).toEqual({ type: "attack", target: "p1" });
    expect(order.walkTo).toBeUndefined();
  });

  it("nobody walks onto a hex an enemy has painted", () => {
    const state = actionFight([
      { team: "players", at: [-4, 0], spec: leader },
      { team: "players", at: [-4, 2], spec: companion },
      { team: "monsters", at: [4, 0], spec: monster },
    ]);
    const before = aiOrder(sureContent, state, "m1").walkTo as Hex;
    expect(before).toBeDefined();
    // The companion paints the monster's next hex and the hexes around it... but one.
    const area = [
      before,
      ...[hex(1, 0), hex(0, 1), hex(-1, 1), hex(-1, 0), hex(0, -1)].map((d) =>
        hex(before.q + d.q, before.r + d.r),
      ),
    ];
    windUp(state, "p2", { area }, 0.3);
    const after = aiOrder(sureContent, state, "m1").walkTo;
    if (after) expect(area.some((h) => hexEquals(h, after))).toBe(false);
  });

  it("a unit winding up its own blow is left to finish it", () => {
    const { state, area } = scene();
    windUp(state, "m1", { area }, 0.9);
    windUp(
      state,
      "p2",
      { kind: "attack", targetUnit: "m1", target: hex(2, 0), area: [hex(2, 0)] },
      0.2,
    );
    expect(aiOrder(sureContent, state, "p2")).toEqual({});
  });
});

describe("the turn AI's plan, in real time", () => {
  it("a monster walks towards its prey", () => {
    const state = actionFight([
      { team: "players", at: [-4, 0], spec: leader },
      { team: "monsters", at: [4, 0], spec: monster },
    ]);
    const order = aiOrder(sureContent, state, "m1");
    expect(order.walkTo).toBeDefined();
    expect(hexDistance(order.walkTo as Hex, pos(state, "p1"))).toBeLessThan(
      hexDistance(pos(state, "m1"), pos(state, "p1")),
    );
  });

  /** A monster right behind its prey: there is no better hex to strike from. */
  const behind = () => {
    const state = actionFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "monsters", at: [1, 0], spec: monster },
    ]);
    state.combat.units.p1!.facing = 3; // looking west, the monster east of it
    return state;
  };

  it("next to its prey it strikes, and faces it", () => {
    const state = behind();
    const order = aiOrder(sureContent, state, "m1");
    expect(order).toEqual({
      act: { type: "attack", target: "p1" },
      faceTo: hexToWorld(hex(0, 0)),
    });
  });

  it("without the action points yet, it stands and waits for its bar", () => {
    const state = behind();
    state.bodies.m1!.ap = 1;
    const order = aiOrder(sureContent, state, "m1");
    expect(order.act).toEqual({ type: "attack", target: "p1" });
    expect(order.walkTo).toBeUndefined();
  });

  it("a companion with nothing to do keeps near its leader", () => {
    const state = actionFight([
      { team: "players", at: [-5, 0], spec: leader },
      { team: "players", at: [3, 0], spec: companion },
      { team: "monsters", at: [6, -6], spec: monster },
    ]);
    const order = aiOrder(sureContent, state, "p2");
    expect(order.walkTo).toBeDefined();
    expect(hexDistance(order.walkTo as Hex, pos(state, "p1"))).toBeLessThan(
      hexDistance(pos(state, "p2"), pos(state, "p1")),
    );
  });

  describe("a setup for the leader (D28, D30)", () => {
    /** Expose (2 AP) marks an enemy when the leader has a use for it; Execute (the leader's) pays off on it. */
    const invented = (id: string, ap: number, extra: Partial<Skill>): Skill => ({
      id,
      name: id,
      kind: "active",
      maxLevel: 1,
      prerequisites: [],
      description: id,
      targeting: { target: "enemy", range: 1, area: { shape: "single", size: 0 } },
      cost: { ap },
      attributes: {
        multiplier: { base: 1, perLevel: 0 },
        turns: { base: 2, perLevel: 0 },
        one: { base: 1, perLevel: 0 },
        payoffDamage: { base: 2, perLevel: 0 },
      },
      effects: [{ type: "strike", multiplier: "multiplier" }],
      ...extra,
    });
    const c = contentWith((d) => {
      d.statuses.push({
        id: "marked",
        name: "Marked",
        color: "#888888",
        description: "Marked for the leader's blow.",
        polarity: "debuff",
        rules: [{ type: "movement", perPotency: 0 }],
      });
      d.skills.push(
        invented("expose", 2, {
          targeting: { target: "enemy", range: 5, area: { shape: "single", size: 0 } },
          cooldown: 2,
          trigger: [
            { type: "leaderExploits" },
            { type: "targetLacksStatus", statuses: ["marked"] },
          ],
          effects: [{ type: "status", status: "marked", turns: "turns", potency: "one" }],
        }),
        invented("execute", 3, {
          payoff: { on: "target", statuses: ["marked"], damage: "payoffDamage" },
        }),
      );
    });
    const having = (ids: string[]): Partial<UnitSpec> => ({
      skills: Object.fromEntries(ids.map((id) => [id, 1])),
      loadout: ids,
    });
    const fight = (leaderSkills: string[]) => {
      const state = actionFight(
        [
          { team: "players", at: [-1, 0], spec: { ...leader, ...having(leaderSkills) } },
          { team: "players", at: [0, -1], spec: { ...companion, ...having(["expose"]) } },
          { team: "monsters", at: [1, -1], spec: monster },
        ],
        c,
      );
      state.combat.focus = "m1";
      return state;
    };

    it("a companion lays a setup only when its leader's loadout exploits it", () => {
      expect(aiOrder(c, fight(["execute"]), "p2").act).toEqual({
        type: "skill",
        skill: "expose",
        target: hex(1, -1),
      });
      expect(aiOrder(c, fight([]), "p2").act).toEqual({ type: "attack", target: "m1" });
    });

    it("it lays the cheap setup while its bar fills for something dearer", () => {
      // Its weapon costs 4 here: with 2 points held, Expose fits now and the attack after it.
      const state = fight(["execute"]);
      state.combat.units.p2!.attack = { ...state.combat.units.p2!.attack, ap: 4 };
      state.bodies.p2!.ap = 2;
      expect(aiOrder(c, state, "p2").act).toMatchObject({ type: "skill", skill: "expose" });
    });
  });
});

describe("the AI contract, in real time", () => {
  /** Real encounters, caught at moments of a turn-based fight and read as real-time fights. */
  const moments = (() => {
    const out: ActionState[] = [];
    for (const encounter of ["rat-cellar", "goblin-camp", "crypt-gate"]) {
      const setup = encounterSetup(content, {
        encounter,
        party: partyBuilds(content, content.parties[0]!.id),
        seed: 3,
      });
      const base = createActionFight(content, setup).state;
      let n = 0;
      simulateFight(content, setup, {
        maxRounds: 6,
        choose: (c, s: CombatState) => {
          if (n++ % 9 === 0) {
            const combat: CombatState = { ...copy(s), turn: null };
            const bodies = copy(base.bodies);
            for (const unit of Object.values(combat.units)) {
              bodies[unit.id]!.pos = hexToWorld(unit.position);
              bodies[unit.id]!.ap = (n * 7 + unit.id.length) % 7; // anything from empty to full
            }
            out.push({ ...base, time: n * 0.5, combat, bodies });
          }
          return chooseCommand(c, s);
        },
      });
    }
    return out;
  })();

  it("the AI's order is always one the engine can carry out", () => {
    expect(moments.length).toBeGreaterThan(10);
    for (const state of moments) {
      for (const unit of Object.values(state.combat.units)) {
        if (unit.downed || state.combat.winner !== null) continue;
        const order = aiOrder(content, state, unit.id);
        expect(carriable(content, state, unit.id, order), `${unit.id} at ${state.time}`).toBeNull();
      }
    }
  });

  it("the AI is deterministic and leaves the state alone", () => {
    for (const state of moments.slice(0, 12)) {
      const before = JSON.stringify(state);
      for (const unit of Object.values(state.combat.units)) {
        if (unit.downed) continue;
        const first = aiOrder(content, state, unit.id);
        expect(aiOrder(content, state, unit.id)).toEqual(first);
        expect(aiOrder(content, copy(state), unit.id)).toEqual(first);
      }
      expect(JSON.stringify(state)).toBe(before);
    }
  });
});
