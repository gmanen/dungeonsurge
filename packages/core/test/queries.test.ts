/**
 * Questions about a fight that the client and the AI both ask the engine.
 * Each must agree with what the matching command then does.
 */
import { describe, expect, it } from "vitest";
import {
  arenaGrid,
  attackBlocker,
  attackTargets,
  blockedShot,
  blockShare,
  damageEstimate,
  hasLineOfSight,
  isPlayerControlled,
  pathTo,
  skillSummary,
  strikeEstimate,
  UNREACHABLE,
  walkField,
  type CombatState,
} from "../src/index.ts";
import {
  act,
  at,
  damageTo,
  eventsOf,
  knows,
  refusal,
  startFight,
  stats,
  sureContent,
  turnOf,
} from "./helpers.ts";

const lay = (
  state: CombatState,
  [q, r]: [number, number],
  terrain: string,
  extra: { potency?: number; moveCost?: number } = {},
): void => {
  state.arena.terrain[`${q},${r}`] = { terrain, turnsLeft: 3, potency: 2, ...extra };
};

/** A unit with 4 movement on (0, 0), on its turn, and a monster on (4, 0). */
const duel = (blocked: Array<[number, number]> = []) =>
  turnOf(
    startFight(
      [
        { team: "players", at: [0, 0], spec: stats({ con: 50 }) },
        { team: "monsters", at: [4, 0], spec: stats({ con: 50 }) },
      ],
      { blocked },
    ),
    "p1",
  ).state;

describe("who plays a unit", () => {
  it("the player commands the units of the players' team, the AI the others", () => {
    const state = duel();
    expect(isPlayerControlled(state.units.p1!)).toBe(true);
    expect(isPlayerControlled(state.units.m1!)).toBe(false);
  });
});

describe("the path of a move", () => {
  it("is the one the move command then walks, from the unit's hex to the goal", () => {
    const state = duel([[1, 0]]);
    const path = pathTo(state, at(2, 0));
    expect(path[0]).toEqual(at(0, 0));
    expect(path.at(-1)).toEqual(at(2, 0));
    expect(path).toHaveLength(4); // around the wall: 3 steps
    const walked = eventsOf(act(state, { type: "move", to: at(2, 0) }).events, "moved");
    expect(walked.map((e) => e.path)).toEqual([path]);
  });

  it("goes around difficult ground when that costs no more", () => {
    const state = duel();
    lay(state, [1, 0], "frozen-ground", { moveCost: 2 });
    lay(state, [0, 1], "frozen-ground", { moveCost: 2 });
    // (2, 0) is two steps away over the ice (2 + 1 = 3 movement), or three
    // steps on clear ground by (1, -1) and (2, -1): as cheap, so the clear way.
    const path = pathTo(state, at(2, 0));
    expect(path).toEqual([at(0, 0), at(1, -1), at(2, -1), at(2, 0)]);
    const walked = eventsOf(act(state, { type: "move", to: at(2, 0) }).events, "moved");
    expect(walked.map((e) => e.path)).toEqual([path]);
    // Behind the ice it is the short way: 3 movement over it, 4 around it.
    expect(pathTo(state, at(1, 1))).toHaveLength(3);
  });

  it("is empty for a hex out of reach this turn, a wall, a taken hex or the unit's own", () => {
    const state = duel([[1, 0]]);
    const far = at(-5, 0);
    expect(pathTo(state, far)).toEqual([]);
    expect(refusal(state, { type: "move", to: far })).toMatch(/./);
    expect(pathTo(state, at(1, 0))).toEqual([]);
    expect(pathTo(state, at(4, 0))).toEqual([]);
    expect(pathTo(state, at(0, 0))).toEqual([]);
  });

  it("shrinks with the movement left this turn", () => {
    let state = duel();
    const reach = state.turn!.movementLeft;
    state = act(state, { type: "move", to: at(-1, 0) }).state;
    expect(state.turn!.movementLeft).toBe(reach - 1);
    expect(pathTo(state, at(-reach, 0))).toHaveLength(reach); // reach - 1 steps
    expect(pathTo(state, at(-reach - 1, 0))).toEqual([]);
  });
});

describe("why a unit cannot attack", () => {
  it("nothing stands in the way of a unit that has not acted", () => {
    expect(attackBlocker(duel())).toBeNull();
  });

  it("says so once the unit has spent its action points, in the words the attack command uses", () => {
    let state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: { name: "Brakk", ...stats({ agi: 40, con: 50 }) } },
        { team: "monsters", at: [1, 0], spec: stats({ agi: 1, con: 50 }) },
      ]),
      "p1",
    ).state;
    expect(attackTargets(state)).toEqual(["m1"]);
    state = act(state, { type: "attack", target: "m1" }).state;
    expect(attackBlocker(state)).toBeNull(); // 3 of 6 action points left: one more attack
    state = act(state, { type: "attack", target: "m1" }).state;
    expect(attackBlocker(state)).toBe("Brakk has no action points left this turn.");
    expect(refusal(state, { type: "attack", target: "m1" })).toBe(attackBlocker(state));
    expect(attackTargets(state)).toEqual([]);
  });

  it("does not look at reach: a unit with nobody in range may still attack", () => {
    const state = duel();
    expect(attackTargets(state)).toEqual([]);
    expect(attackBlocker(state)).toBeNull();
  });

  it("says the fight is over once it is", () => {
    const state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: stats({ agi: 40, str: 500 }) },
        { team: "monsters", at: [1, 0], spec: stats({ agi: 1 }) },
      ]),
      "p1",
    ).state;
    const after = act(state, { type: "attack", target: "m1" }).state;
    expect(after.winner).toBe("players");
    expect(attackBlocker(after)).toBe("The fight is over.");
  });
});

describe("what a hit would do", () => {
  const shieldFight = (attackerAt: [number, number]) => {
    const state = turnOf(
      startFight([
        { team: "players", at: attackerAt, spec: stats({ agi: 40, str: 8 }) },
        {
          team: "monsters",
          at: [0, 0],
          spec: knows({ "shield-block": 1 }, stats({ agi: 1, con: 50 })),
        },
      ]),
      "p1",
    ).state;
    state.units.m1!.facing = 0; // looking at (1, 0)
    return state;
  };

  it("a ready shield takes its share of a hit from the front, and the estimate can count it", () => {
    const state = shieldFight([1, 0]);
    const [attacker, target] = [state.units.p1!, state.units.m1!];
    expect(blockShare(sureContent, attacker, target)).toBe(0.5);
    expect(strikeEstimate(sureContent, state, attacker, target)).toBe(10);
    const blocked = strikeEstimate(sureContent, state, attacker, target, { withBlock: true });
    expect(blocked).toBe(5);
    expect(damageTo(act(state, { type: "attack", target: "m1" }).events, "m1")).toEqual([blocked]);
  });

  it("a shield blocks nothing from behind", () => {
    const state = shieldFight([-1, 0]);
    const [attacker, target] = [state.units.p1!, state.units.m1!];
    expect(blockShare(sureContent, attacker, target)).toBe(0);
    const estimate = strikeEstimate(sureContent, state, attacker, target, { withBlock: true });
    expect(estimate).toBe(strikeEstimate(sureContent, state, attacker, target));
    expect(damageTo(act(state, { type: "attack", target: "m1" }).events, "m1")).toEqual([estimate]);
  });

  it("a shield that has just blocked, or whose bearer is stunned, blocks nothing", () => {
    const used = shieldFight([1, 0]);
    const after = act(used, { type: "attack", target: "m1" }).state;
    expect(blockShare(sureContent, after.units.p1!, after.units.m1!)).toBe(0);

    const stunned = shieldFight([1, 0]);
    stunned.units.m1!.statuses.push({
      status: "stunned",
      turnsLeft: 1,
      potency: 1,
      flags: ["stun"],
    });
    expect(blockShare(sureContent, stunned.units.p1!, stunned.units.m1!)).toBe(0);
    expect(damageTo(act(stunned, { type: "attack", target: "m1" }).events, "m1")).toEqual([10]);
  });

  it("damageEstimate predicts a spell: armor, and the caster's bonus against a target on fire", () => {
    const mage = () =>
      turnOf(
        startFight([
          {
            team: "players",
            at: [0, 0],
            spec: knows(
              { firebolt: 1, "elemental-attunement": 1 },
              stats({ agi: 40, int: 10, spi: 20 }),
            ),
          },
          { team: "monsters", at: [3, 0], spec: { ...stats({ agi: 1, con: 50 }), armor: 4 } },
        ]),
        "p1",
      ).state;
    const bolt = (state: CombatState) => {
      const effect = skillSummary(sureContent, state.units.p1!, "firebolt")!.effects[0]!;
      if (effect.type !== "damage") throw new Error("Firebolt starts with damage");
      return damageEstimate(
        sureContent,
        state,
        state.units.p1!,
        state.units.m1!,
        effect.amount,
        effect.kind,
      );
    };
    const cast = (state: CombatState) =>
      damageTo(act(state, { type: "skill", skill: "firebolt", target: at(3, 0) }).events, "m1")[0];

    const plain = mage();
    const onFire = mage();
    lay(onFire, [3, 0], "burning-ground");
    expect(cast(plain)).toBe(bolt(plain));
    expect(cast(onFire)).toBe(bolt(onFire));
    expect(bolt(onFire)).toBeGreaterThan(bolt(plain));
  });
});

describe("the arena as a grid", () => {
  it("numbers every hex of the arena, and knows which ones a unit can stand on", () => {
    const state = duel([[1, 0]]);
    const grid = arenaGrid(state.arena);
    expect(grid.cell(at(9, 9))).toBe(-1);
    const wall = grid.cell(at(1, 0));
    expect(grid.hexes[wall]).toEqual(at(1, 0));
    expect(grid.isOpen[wall]).toBe(0);
    // A radius 5 arena has 91 hexes; one is a wall.
    expect(grid.open).toHaveLength(90);
    expect(grid.neighbors[grid.cell(at(0, 0))]).toHaveLength(5);
    expect(grid.neighbors[grid.cell(at(5, 0))]).toHaveLength(3);
  });

  it("answers line of sight like hasLineOfSight", () => {
    const state = duel([[1, 0]]);
    const grid = arenaGrid(state.arena);
    const sees = (a: [number, number], b: [number, number]) =>
      grid.sees(grid.cell(at(...a)), grid.cell(at(...b)));
    expect(sees([0, 0], [3, 0])).toBe(false);
    expect(sees([0, 0], [0, 3])).toBe(true);
    for (const a of grid.open)
      for (const b of grid.open)
        expect(grid.sees(a, b)).toBe(hasLineOfSight(state, grid.hexes[a]!, grid.hexes[b]!));
  });

  it("names the wall that stops a shot in range, and nothing for a clear or too-long shot", () => {
    const state = duel([[2, 0]]);
    expect(blockedShot(state, at(0, 0), at(4, 0), 5)).toEqual(at(2, 0));
    expect(blockedShot(state, at(0, 0), at(4, 0), 3)).toBeNull();
    expect(blockedShot(state, at(0, 0), at(0, 3), 5)).toBeNull();
  });

  it("is shared by fights on the same map", () => {
    expect(arenaGrid(duel([[1, 0]]).arena)).toBe(arenaGrid(duel([[1, 0]]).arena));
    expect(arenaGrid(duel([[1, 0]]).arena)).not.toBe(arenaGrid(duel().arena));
  });
});

describe("how far it really is", () => {
  it("walkField counts the walk around walls and over difficult ground, past standing units", () => {
    const state = duel([
      [1, 0],
      [1, -1],
      [0, 1],
    ]);
    lay(state, [-1, 1], "frozen-ground", { moveCost: 2 });
    const grid = arenaGrid(state.arena);
    const field = walkField(state, [at(0, 0)]);
    const cost = (q: number, r: number) => field[grid.cell(at(q, r))];
    expect(cost(0, 0)).toBe(0);
    expect(cost(-1, 0)).toBe(1);
    expect(cost(-1, 1)).toBe(2); // onto the ice
    expect(cost(1, 0)).toBe(UNREACHABLE); // a wall
    // (2, 0) is two hexes away as the crow flies; the walls make it five.
    expect(cost(2, 0)).toBe(5);
    // The monster on (4, 0) is in nobody's way: its hex and those behind it count.
    expect(cost(4, 0)).toBe(cost(3, 0)! + 1);
    expect(cost(5, 0)).toBe(cost(4, 0)! + 1);
  });

  it("starts from the nearest of several hexes", () => {
    const state = duel();
    const grid = arenaGrid(state.arena);
    const field = walkField(state, [at(-5, 0), at(5, 0)]);
    expect(field[grid.cell(at(-4, 0))]).toBe(1);
    expect(field[grid.cell(at(4, 0))]).toBe(1);
    expect(field[grid.cell(at(0, 0))]).toBe(5);
  });

  it("marks a walled-in corner as unreachable", () => {
    const state = duel([
      [4, 1],
      [5, -1],
      [4, -1],
      [3, 0],
      [3, 1],
      [5, 0],
    ]);
    const grid = arenaGrid(state.arena);
    const field = walkField(state, [at(0, 0)]);
    expect(field[grid.cell(at(4, 0))]).toBe(UNREACHABLE);
    expect(field[grid.cell(at(2, 0))]).toBe(2);
  });
});
