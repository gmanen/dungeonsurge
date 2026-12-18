import { describe, expect, it } from "vitest";
import {
  applyCommand,
  attackArc,
  attackCost,
  attackTargets,
  hex,
  hexKey,
  reachableHexes,
  skillSummary,
  skillTargets,
  strikeEstimate,
  strikeHitChance,
  type CombatState,
  type Command,
  type Hex,
  type StatusInstance,
  type TeamId,
} from "@dungeonsurge/core";
import { computeHighlights } from "../src/highlights.ts";
import { hintFor, previewText, surpriseNotice, turnLeft } from "../src/hint.ts";
import {
  exploitableStatuses,
  exploitingSkills,
  payoffPreviews,
  strikePreviews,
  type AimedAction,
  type StrikePreview,
} from "../src/rules.ts";
import {
  afflict,
  content,
  contentWith,
  fightOf,
  INVENTED,
  payoffData,
  payoffParty,
  plainEnemy,
  skirmish,
  unitOn,
} from "./helpers.ts";

type Placed = { preset: string; team: TeamId; at: Hex };

const HERE = hex(0, 0);
const EAST = hex(1, 0);
const SOUTH_EAST = hex(0, 1);
const NORTH_EAST = hex(1, -1);

const warrior = (at: Hex = HERE): Placed => ({ preset: "warrior-greatsword", team: "players", at });
const foe = (at: Hex, preset = "mage-fire"): Placed => ({ preset, team: "monsters", at });

/**
 * Uses the action for real, in the same fight with other dice, until its
 * first strike is a normal hit (no miss, no crit, nobody reacting): returns
 * the weapon damage each unit then took. That is what a preview promises.
 */
function normalHit(units: readonly Placed[], command: Command): Map<string, number> {
  for (let nth = 0; nth < 60; nth++) {
    const state = skirmish(units, { nth });
    const result = applyCommand(content, state, command);
    if (!result.ok) throw new Error(result.error);
    const first = result.events.find((e) => e.type === "attacked");
    if (!first || first.type !== "attacked" || !first.hit || first.crit) continue;
    if (result.events.some((e) => e.type === "reacted")) continue;
    const taken = new Map<string, number>();
    for (const event of result.events) {
      if (event.type === "damaged" && event.kind === "physical") {
        taken.set(event.unit, (taken.get(event.unit) ?? 0) + event.amount);
      }
    }
    return taken;
  }
  throw new Error("no normal hit in 60 tries");
}

const damageByUnit = (previews: readonly StrikePreview[]): Map<string, number> =>
  new Map(previews.map((p) => [p.unit, p.damage]));

describe("what a strike would do, before it is made", () => {
  it("a basic attack: the core's chance to hit and its estimate of a normal hit", () => {
    const units = [warrior(), foe(EAST)];
    const state = skirmish(units);
    const attacker = unitOn(state, HERE);
    const target = unitOn(state, EAST);

    const previews = strikePreviews(content, state, { kind: "attack" }, EAST);
    expect(previews).toEqual([
      {
        unit: target.id,
        hex: EAST,
        hitChance: strikeHitChance(content, attacker, target),
        damage: strikeEstimate(content, state, attacker, target),
        arc: attackArc(content, attacker.position, target),
        followUp: false,
        paysOff: false,
      },
    ]);
    expect(previews[0]?.hitChance).toBeGreaterThan(0);
    expect(previews[0]?.damage).toBeGreaterThan(0);

    // And a normal hit deals exactly that.
    expect(normalHit(units, { type: "attack", target: target.id })).toEqual(damageByUnit(previews));
  });

  it("nothing for an empty hex, an ally, or a skill that is not a weapon strike", () => {
    const state = skirmish([
      { preset: "mage-fire", team: "players", at: HERE },
      { preset: "acolyte-healer", team: "players", at: SOUTH_EAST },
      foe(EAST),
    ]);
    expect(strikePreviews(content, state, { kind: "attack" }, hex(-1, 0))).toEqual([]);
    expect(strikePreviews(content, state, { kind: "attack" }, SOUTH_EAST)).toEqual([]);
    // Firebolt is spell damage: there is no weapon strike to estimate.
    expect(strikePreviews(content, state, { kind: "skill", skill: "firebolt" }, EAST)).toEqual([]);
    expect(strikePreviews(content, state, { kind: "skill", skill: "not-a-skill" }, EAST)).toEqual(
      [],
    );
  });

  it("Swipe: the target can be missed, the follow-through on the others cannot", () => {
    const units = [warrior(), foe(EAST), foe(SOUTH_EAST, "mage-frost")];
    const state = skirmish(units);
    const attacker = unitOn(state, HERE);
    const target = unitOn(state, EAST);
    const other = unitOn(state, SOUTH_EAST);
    const action: AimedAction = { kind: "skill", skill: "swipe" };

    const previews = strikePreviews(content, state, action, EAST);
    expect(previews.map((p) => [p.unit, p.followUp, p.hitChance])).toEqual([
      [target.id, false, strikeHitChance(content, attacker, target)],
      [other.id, true, null],
    ]);
    const strike = skillSummary(content, attacker, "swipe")?.effects[0];
    if (strike?.type !== "strike") throw new Error("Swipe no longer starts with a strike");
    expect(previews[0]?.damage).toBe(
      strikeEstimate(content, state, attacker, target, { multiplier: strike.multiplier }),
    );
    expect(previews[1]?.damage).toBeLessThan(previews[0]?.damage as number);

    expect(normalHit(units, { type: "skill", skill: "swipe", target: EAST })).toEqual(
      damageByUnit(previews),
    );
  });

  it("Charge: counts the momentum of the run, from the hex the unit lands on", () => {
    const far = hex(3, 0);
    const units = [warrior(), foe(far)];
    const state = skirmish(units);
    const attacker = unitOn(state, HERE);
    const target = unitOn(state, far);
    expect(skillTargets(content, state, "charge")).toContainEqual(far);

    const previews = strikePreviews(content, state, { kind: "skill", skill: "charge" }, far);
    expect(previews).toHaveLength(1);
    // More than the same strike made from where the unit stands, with no momentum.
    const strike = skillSummary(content, attacker, "charge")?.effects.find(
      (e) => e.type === "strike",
    );
    if (strike?.type !== "strike") throw new Error("Charge no longer strikes");
    const standing = strikeEstimate(content, state, attacker, target, {
      multiplier: strike.multiplier,
    });
    expect(previews[0]?.damage).toBeGreaterThan(standing);

    expect(normalHit(units, { type: "skill", skill: "charge", target: far })).toEqual(
      damageByUnit(previews),
    );
  });

  it("Cleave: follows through on as many others as the skill chains to", () => {
    const knight: Placed = { preset: "knight-cleaver", team: "players", at: HERE };
    const units = [knight, foe(EAST), foe(SOUTH_EAST), foe(NORTH_EAST), foe(hex(-1, 0))];
    const state = skirmish(units);
    const strike = skillSummary(content, unitOn(state, HERE), "cleave")?.effects[0];
    const chain = strike?.type === "strike" ? strike.onHit[0] : undefined;
    if (chain?.type !== "strike") throw new Error("Cleave no longer chains a strike");

    const previews = strikePreviews(content, state, { kind: "skill", skill: "cleave" }, EAST);
    expect(previews).toHaveLength(1 + Math.min(3, chain.limit ?? 3));
    expect(previews.slice(1).every((p) => p.followUp && p.hitChance === null)).toBe(true);

    expect(normalHit(units, { type: "skill", skill: "cleave", target: EAST })).toEqual(
      damageByUnit(previews),
    );
  });
});

describe("the preview in the prompt and on the arena", () => {
  const name = (id: string): string => `[${id}]`;
  const ui = (state: CombatState) => ({ state, view: state, busy: false, auto: false, name });

  it("reads as a chance, a damage, the side it comes from and what follows", () => {
    const strike = { hex: HERE, followUp: false, paysOff: false };
    expect(
      previewText(
        [
          { ...strike, unit: "m1", hitChance: 0.834, damage: 15, arc: "rear" },
          { ...strike, unit: "m2", hitChance: null, damage: 6, arc: "front", followUp: true },
        ],
        name,
      ),
    ).toBe("83% to hit, about 15 damage from behind; then 6 to [m2]");
    expect(
      previewText([{ ...strike, unit: "m1", hitChance: 0.9, damage: 4, arc: "flank" }], name),
    ).toBe("90% to hit, about 4 damage from the flank");
    expect(previewText([], name)).toBe("");
  });

  it("in the default mode, hovering an enemy in reach of the basic attack previews that attack", () => {
    const state = skirmish([warrior(), foe(EAST), foe(hex(3, -3))]);
    const target = unitOn(state, EAST);

    const hl = computeHighlights(content, state, { kind: "move" }, EAST);
    expect(hl.attackable).toEqual([EAST]);
    expect(hl.focus).toEqual(EAST);
    expect(hl.aimed).toEqual({ kind: "attack" });
    expect(hl.previews).toEqual(strikePreviews(content, state, { kind: "attack" }, EAST));
    // With what the attack costs: nothing is selected, so the prompt is where the price shows.
    const price = attackCost(unitOn(state, HERE));
    expect(hintFor(content, { ...ui(state), mode: { kind: "move" }, highlights: hl })).toBe(
      `Attack [${target.id}] (${price} action points): ${previewText(hl.previews, name)}. Click to attack.`,
    );

    // Hovering anything else previews nothing, and says a click on an enemy attacks.
    const idle = computeHighlights(content, state, { kind: "move" }, hex(-2, 0));
    expect(idle.focus).toBeNull();
    expect(idle.previews).toEqual([]);
    expect(hintFor(content, { ...ui(state), mode: { kind: "move" }, highlights: idle })).toContain(
      "click an enemy in reach to attack",
    );
  });

  it("hovering an enemy in range behind a wall shows the wall and says there is no line of sight", () => {
    const state = skirmish([{ preset: "thief-archer", team: "players", at: HERE }, foe(hex(3, 0))]);
    state.arena = { ...state.arena, blocked: [hexKey(hex(1, 0))] };
    const hl = computeHighlights(content, state, { kind: "move" }, hex(3, 0));
    expect(hl.attackable).toEqual([]);
    expect(hl.blocked).toEqual({ from: HERE, to: hex(3, 0), wall: hex(1, 0) });
    expect(hintFor(content, { ...ui(state), mode: { kind: "move" }, highlights: hl })).toBe(
      `[p1] has no line of sight to [${unitOn(state, hex(3, 0)).id}]: a wall is in the way. Move to get a clear shot.`,
    );
    // With a clear line nothing is blocked.
    state.arena = { ...state.arena, blocked: [] };
    expect(computeHighlights(content, state, { kind: "move" }, hex(3, 0)).blocked).toBeNull();
  });

  it("aiming a skill at its only target previews it without hovering", () => {
    const state = skirmish([warrior(), foe(EAST)]);
    const mode = { kind: "skill", skill: "swipe" } as const;
    const hl = computeHighlights(content, state, mode, null);
    expect(hl.focus).toEqual(EAST);
    expect(hl.previews).toEqual(strikePreviews(content, state, mode, EAST));
    expect(hintFor(content, { ...ui(state), mode, highlights: hl })).toMatch(
      /^Swipe on \[m1\]: \d+% to hit, about \d+ damage.*\. Click or press Enter\. Esc cancels\.$/,
    );
  });

  it("a hidden enemy cannot be aimed at: it is neither attackable nor a target", () => {
    const state = skirmish([warrior(), foe(EAST)]);
    const target = unitOn(state, EAST);
    expect(attackTargets(state)).toEqual([target.id]);

    const hidden: StatusInstance = {
      status: "hidden",
      turnsLeft: 2,
      potency: 0,
      flags: ["hidden"],
    };
    const unseen: CombatState = {
      ...state,
      units: { ...state.units, [target.id]: { ...target, statuses: [hidden] } },
    };
    expect(computeHighlights(content, unseen, { kind: "move" }, EAST).attackable).toEqual([]);
    expect(computeHighlights(content, unseen, { kind: "attack" }, EAST).targets).toEqual([]);
    expect(
      computeHighlights(content, unseen, { kind: "skill", skill: "swipe" }, EAST).targets,
    ).toEqual([]);
  });

  it("a provoked unit is told whom it has to attack", () => {
    const state = skirmish([warrior(), foe(EAST), foe(SOUTH_EAST)]);
    const attacker = unitOn(state, HERE);
    const taunter = unitOn(state, SOUTH_EAST);
    const taunted: StatusInstance = {
      status: "taunted",
      turnsLeft: 2,
      potency: 0,
      source: taunter.id,
      flags: ["taunt"],
    };
    const provoked: CombatState = {
      ...state,
      units: { ...state.units, [attacker.id]: { ...attacker, statuses: [taunted] } },
    };
    const hl = computeHighlights(content, provoked, { kind: "move" }, null);
    expect(hl.attackable).toEqual([SOUTH_EAST]);
    expect(hintFor(content, { ...ui(provoked), mode: { kind: "move" }, highlights: hl })).toMatch(
      new RegExp(`Provoked: can only attack \\[${taunter.id}\\]\\.$`),
    );
  });

  it("ground that is slow to cross shows what it costs to enter", () => {
    const slowGround = content.terrains.find((t) => (t.moveCost ?? 1) > 1);
    if (!slowGround?.moveCost) throw new Error("the data has no terrain with a move cost");
    const open = skirmish([warrior(), foe(hex(3, -3))]);
    const state: CombatState = {
      ...open,
      arena: {
        ...open.arena,
        terrain: {
          [hexKey(EAST)]: {
            terrain: slowGround.id,
            turnsLeft: 2,
            potency: 0,
            moveCost: slowGround.moveCost,
          },
        },
      },
    };
    const left = state.turn?.movementLeft ?? 0;
    expect(left).toBeGreaterThanOrEqual(slowGround.moveCost);

    const hl = computeHighlights(content, state, { kind: "move" }, EAST);
    expect([...hl.slow]).toEqual([[hexKey(EAST), slowGround.moveCost]]);
    expect(hl.reach.get(hexKey(EAST))).toBe(slowGround.moveCost);
    expect(reachableHexes(state).find((r) => hexKey(r.hex) === hexKey(EAST))?.cost).toBe(
      slowGround.moveCost,
    );
    expect(
      hintFor(content, { ...ui(state), mode: { kind: "move" }, highlights: hl, hoverHex: EAST }),
    ).toBe(
      `[p1]: click to move here for ${slowGround.moveCost} of ${left} movement (${slowGround.name.toLowerCase()} costs ${slowGround.moveCost} to enter).`,
    );
    // Ordinary ground: just the cost.
    expect(
      hintFor(content, {
        ...ui(state),
        mode: { kind: "move" },
        highlights: hl,
        hoverHex: hex(-1, 0),
      }),
    ).toBe(`[p1]: click to move here for 1 of ${left} movement.`);
  });

  it("says to end the turn when the unit has nothing left to do", () => {
    const state = skirmish([warrior(), foe(hex(3, -3))]);
    expect(hintFor(content, { ...ui(state), mode: { kind: "move" }, nothingLeft: true })).toBe(
      "[p1] has nothing left to do: press Space to end the turn.",
    );
  });

  it("always says what is left of the turn: action points and hexes (D29)", () => {
    expect(turnLeft(3, 2)).toBe("3 action points and 2 hexes left");
    expect(turnLeft(1, 1)).toBe("1 action point and 1 hex left");
    expect(turnLeft(4, 0)).toBe("4 action points left, no movement");
    expect(turnLeft(0, 3)).toBe("no action points, 3 hexes left");
    expect(turnLeft(0, 0)).toBe("no action points and no movement left");

    const open = skirmish([warrior(), foe(EAST), foe(hex(3, -3))]);
    const withTurn = (actionPoints: number, movementLeft: number): CombatState =>
      ({ ...open, turn: { ...open.turn, actionPoints, movementLeft } }) as CombatState;
    const prompt = (state: CombatState, canAct = true): string =>
      hintFor(content, {
        ...ui(state),
        mode: { kind: "move" },
        highlights: computeHighlights(content, state, { kind: "move" }, null),
        canAct,
      });

    expect(prompt(withTurn(6, 3))).toBe(
      "[p1]: 6 action points and 3 hexes left. Click a blue hex to move, click an enemy in reach to attack, or press Space to end the turn.",
    );
    // Too few points for the attack: the enemy is no longer a click away, but a skill may be.
    expect(prompt(withTurn(2, 3))).toBe(
      "[p1]: 2 action points and 3 hexes left. Click a blue hex to move, pick an action, or press Space to end the turn.",
    );
    expect(prompt(withTurn(6, 0))).toBe(
      "[p1]: 6 action points left, no movement. Click an enemy in reach to attack, or press Space to end the turn.",
    );
    expect(prompt(withTurn(0, 2))).toBe(
      "[p1]: no action points, 2 hexes left. Click a blue hex to move, or press Space to end the turn.",
    );
    // Points left that buy nothing: said, so the player does not look for a use.
    expect(prompt(withTurn(1, 2), false)).toBe(
      "[p1]: 1 action point and 2 hexes left, but nothing to spend the point on. Click a blue hex to move, or press Space to end the turn.",
    );
    expect(prompt(withTurn(2, 0), false)).toBe(
      "[p1]: 2 action points left, no movement, but nothing to spend the points on. Press Space to end the turn.",
    );
  });
});

describe("payoffs while aiming (D28)", () => {
  // The data has no payoff yet: Telling Blow and Mark are written for the tests (`payoffData`).
  const data = payoffData();
  const [leader, companion] = payoffParty(data);
  if (!leader || !companion) throw new Error("the party needs a leader and a companion");
  const name = (id: string): string => `[${id}]`;
  const blow = { kind: "skill", skill: INVENTED.blow } as const;

  /** The leader between two enemies (east and south-east), its companion behind; the leader's turn. */
  function fight(nth = 0): CombatState {
    const enemy = plainEnemy(data);
    return fightOf(
      data,
      [
        { spec: leader!.spec, team: "players", at: HERE },
        { spec: companion!.spec, team: "players", at: hex(-1, 0) },
        { spec: enemy, team: "monsters", at: EAST },
        { spec: enemy, team: "monsters", at: SOUTH_EAST },
      ],
      { nth },
    );
  }
  const ui = (state: CombatState) => ({ state, view: state, busy: false, auto: false, name });

  it("holds on the target that carries the setup, and nowhere else", () => {
    const state = fight();
    const marked = unitOn(state, EAST);
    expect(payoffPreviews(data, state, INVENTED.blow, EAST)).toEqual([]);

    afflict(state, marked.id, INVENTED.marked);
    expect(payoffPreviews(data, state, INVENTED.blow, EAST)).toEqual([
      { unit: marked.id, hex: EAST, statuses: [INVENTED.marked] },
    ]);
    expect(payoffPreviews(data, state, INVENTED.blow, SOUTH_EAST)).toEqual([]);
    // A skill without a payoff, or one the data does not have.
    const other = unitOn(state, HERE).loadout.find((id) => id !== INVENTED.blow) as string;
    expect(payoffPreviews(data, state, other, EAST)).toEqual([]);
    expect(payoffPreviews(data, state, "not-a-skill", EAST)).toEqual([]);
  });

  it("the strike preview counts the payoff's damage, as a hit then deals it", () => {
    const state = fight();
    const marked = unitOn(state, EAST);
    const plain = strikePreviews(data, state, blow, EAST);
    expect(plain.map((p) => p.paysOff)).toEqual([false]);

    afflict(state, marked.id, INVENTED.marked);
    const boosted = strikePreviews(data, state, blow, EAST);
    expect(boosted.map((p) => p.paysOff)).toEqual([true]);
    const user = unitOn(state, HERE);
    const bonus = skillSummary(data, user, INVENTED.blow)?.payoff?.damage ?? 1;
    expect(bonus).toBeGreaterThan(1);
    expect(boosted[0]?.damage).toBe(
      strikeEstimate(data, state, user, marked, { multiplier: bonus }),
    );
    expect(boosted[0]?.damage).toBeGreaterThan(plain[0]?.damage ?? 0);

    // For real, with other dice until it is a normal hit: exactly the preview.
    for (let nth = 0; nth < 60; nth++) {
      const again = fight(nth);
      afflict(again, marked.id, INVENTED.marked);
      const result = applyCommand(data, again, {
        type: "skill",
        skill: INVENTED.blow,
        target: EAST,
      });
      if (!result.ok) throw new Error(result.error);
      const strike = result.events.find((e) => e.type === "attacked");
      if (strike?.type !== "attacked" || !strike.hit || strike.crit) continue;
      if (result.events.some((e) => e.type === "reacted")) continue;
      const hit = result.events.find((e) => e.type === "damaged");
      expect(hit?.type === "damaged" && hit.amount).toBe(
        strikePreviews(data, again, blow, EAST)[0]?.damage,
      );
      return;
    }
    throw new Error("no normal hit in 60 tries");
  });

  it("the arena rings every unit in reach that carries the setup, and the prompt says what it gives", () => {
    const state = fight();
    const marked = unitOn(state, EAST);
    const other = unitOn(state, SOUTH_EAST);
    afflict(state, marked.id, INVENTED.marked);

    // Nothing hovered: the ringed unit is where the payoff is.
    const idle = computeHighlights(data, state, blow, null);
    expect(idle.payoffUnits).toEqual([{ unit: marked.id, hex: EAST, statuses: [INVENTED.marked] }]);
    expect(idle.payoffs).toEqual([]);
    expect(hintFor(data, { ...ui(state), mode: blow, highlights: idle })).toBe(
      "Telling Blow: click a highlighted hex. Pays off on Marked (ringed): +50% damage, 1 action point back, uses it up. Esc cancels.",
    );

    // On the marked enemy: the preview has the extra damage, the prompt says why.
    const onMarked = computeHighlights(data, state, blow, EAST);
    expect(onMarked.payoffs).toEqual(idle.payoffUnits);
    expect(hintFor(data, { ...ui(state), mode: blow, highlights: onMarked })).toBe(
      `Telling Blow on [${marked.id}]: ${previewText(onMarked.previews, name)}. Pays off on Marked: +50% damage, 1 action point back, uses it up. Click to confirm. Esc cancels.`,
    );

    // On the other one: no payoff, and the prompt says what is missing.
    const onOther = computeHighlights(data, state, blow, SOUTH_EAST);
    expect(onOther.payoffs).toEqual([]);
    expect(onOther.payoffUnits).toEqual(idle.payoffUnits);
    expect(hintFor(data, { ...ui(state), mode: blow, highlights: onOther })).toBe(
      `Telling Blow on [${other.id}]: ${previewText(onOther.previews, name)}. No payoff here: [${other.id}] is not Marked. Click to confirm. Esc cancels.`,
    );
  });

  it("with no setup anywhere, the prompt says there is no payoff to be had", () => {
    const state = fight();
    const hl = computeHighlights(data, state, blow, null);
    expect(hl.payoffUnits).toEqual([]);
    expect(hintFor(data, { ...ui(state), mode: blow, highlights: hl })).toBe(
      "Telling Blow: click a highlighted hex. No payoff in reach: nobody is Marked. Esc cancels.",
    );
    // A skill without a payoff says nothing about payoffs.
    const other = unitOn(state, HERE).loadout.find(
      (id) => id !== INVENTED.blow && skillTargets(data, state, id).length > 0,
    );
    if (other === undefined) throw new Error("the leader has no other skill to aim");
    const mode = { kind: "skill", skill: other } as const;
    expect(
      hintFor(data, {
        ...ui(state),
        mode,
        highlights: computeHighlights(data, state, mode, null),
      }),
    ).not.toMatch(/payoff|Pays off/);
  });

  it("a payoff on a status the user carries holds whatever the target, and rings the user", () => {
    const [statusA] = data.statuses;
    if (!statusA) throw new Error("the data has no status");
    const onSelf = contentWith((d) => {
      const skill = d.skills.find((s) => s.id === INVENTED.blow);
      if (skill) skill.payoff = { on: "self", statuses: [statusA.id], damage: "bonus" };
    }, data);
    const state = fight();
    const user = unitOn(state, HERE);
    expect(payoffPreviews(onSelf, state, INVENTED.blow, EAST)).toEqual([]);
    expect(
      hintFor(onSelf, {
        ...ui(state),
        mode: blow,
        highlights: computeHighlights(onSelf, state, blow, null),
      }),
    ).toContain(`No payoff: [${user.id}] is not ${statusA.name}.`);

    afflict(state, user.id, statusA.id);
    const held = [{ unit: user.id, hex: HERE, statuses: [statusA.id] }];
    expect(payoffPreviews(onSelf, state, INVENTED.blow, EAST)).toEqual(held);
    expect(payoffPreviews(onSelf, state, INVENTED.blow, SOUTH_EAST)).toEqual(held);
    expect(computeHighlights(onSelf, state, blow, null).payoffUnits).toEqual(held);
    expect(strikePreviews(onSelf, state, blow, EAST)[0]?.paysOff).toBe(true);
  });

  it("the unit cards flag a status the leader's loadout pays off on, with the skill", () => {
    const state = fight();
    const user = unitOn(state, HERE);
    const enemy = unitOn(state, EAST);
    const ally = unitOn(state, hex(-1, 0));
    expect(exploitableStatuses(data, user, enemy)).toEqual(new Map());

    afflict(state, enemy.id, INVENTED.marked);
    afflict(state, ally.id, INVENTED.marked);
    afflict(state, user.id, INVENTED.marked);
    expect(exploitableStatuses(data, user, enemy)).toEqual(
      new Map([[INVENTED.marked, [INVENTED.blow]]]),
    );
    // The blow is aimed at enemies: the same status on an ally or on the leader is no setup.
    expect(exploitableStatuses(data, user, ally)).toEqual(new Map());
    expect(exploitableStatuses(data, user, user)).toEqual(new Map());
    // Only the loadout counts: a leader without the skill exploits nothing.
    const without = { ...user, loadout: user.loadout.filter((id) => id !== INVENTED.blow) };
    expect(exploitableStatuses(data, without, enemy)).toEqual(new Map());
  });

  it("names the leader's skills that pay off on what a setup skill leads to", () => {
    const state = fight();
    const user = unitOn(state, HERE);
    const mark = data.skills.find((s) => s.id === INVENTED.mark);
    const plain = data.skills.find((s) => s.id === INVENTED.blow);
    if (!mark || !plain) throw new Error("the invented skills are missing");
    expect(exploitingSkills(data, user, mark)).toEqual([INVENTED.blow]);
    expect(exploitingSkills(data, user, plain)).toEqual([]);
    expect(exploitingSkills(data, { loadout: [] }, mark)).toEqual([]);
  });
});

describe("when a command does less than was asked", () => {
  /** The fight with ground on `at` that stuns whoever steps on it (charged ground). */
  function withTrap(state: CombatState, at: Hex): CombatState {
    const trap = content.terrains.find((terrain) =>
      terrain.rules?.some(
        (rule) =>
          rule.type === "status" &&
          content.statuses.find((s) => s.id === rule.status)?.flags?.includes("stun"),
      ),
    );
    if (!trap) throw new Error("the data has no terrain that stuns");
    return {
      ...state,
      arena: {
        ...state.arena,
        terrain: { [hexKey(at)]: { terrain: trap.id, turnsLeft: 3, potency: 0 } },
      },
    };
  }

  it("a walk onto charged ground stops there: one command, a walk cut short, the turn over", () => {
    const state = withTrap(skirmish([warrior(), foe(hex(3, -3))]), EAST);
    const mover = unitOn(state, HERE);
    const command: Command = { type: "move", to: hex(2, 0) };
    const result = applyCommand(content, state, command);
    if (!result.ok) throw new Error(result.error);

    // The engine stopped the unit on the trap and passed the turn on by itself.
    expect(result.state.units[mover.id]?.position).toEqual(EAST);
    expect(result.state.turn?.unit).not.toBe(mover.id);
    expect(result.events.filter((e) => e.type === "moved")).toEqual([
      { type: "moved", unit: mover.id, path: [HERE, EAST] },
    ]);
    expect(surpriseNotice(command, mover, result.state)).toBe(
      `${mover.name} is stunned: the turn is over.`,
    );
  });

  it("says nothing when the command did what was asked", () => {
    const state = skirmish([warrior(), foe(hex(3, -3))]);
    const mover = unitOn(state, HERE);
    const walk: Command = { type: "move", to: hex(-1, 0) };
    const walked = applyCommand(content, state, walk);
    if (!walked.ok) throw new Error(walked.error);
    expect(surpriseNotice(walk, mover, walked.state)).toBeNull();

    const pass: Command = { type: "endTurn" };
    const passed = applyCommand(content, state, pass);
    if (!passed.ok) throw new Error(passed.error);
    expect(surpriseNotice(pass, mover, passed.state)).toBeNull();
  });

  it("tells a walk that was stopped from a unit that went down or simply lost the turn", () => {
    const state = skirmish([warrior(), foe(hex(3, -3))]);
    const mover = unitOn(state, HERE);
    const other = unitOn(state, hex(3, -3));
    const walk: Command = { type: "move", to: hex(2, 0) };
    const at = (patch: Partial<typeof mover>, turn = state.turn): CombatState => ({
      ...state,
      turn,
      units: { ...state.units, [mover.id]: { ...mover, ...patch } },
    });
    const theirs = { unit: other.id, movementLeft: 0, actionPoints: 0 };

    expect(surpriseNotice(walk, mover, at({ position: EAST }))).toBe(
      `${mover.name} was stopped before reaching that hex.`,
    );
    expect(surpriseNotice(walk, mover, at({ position: EAST, downed: true }, theirs))).toBe(
      `${mover.name} went down.`,
    );
    const attack: Command = { type: "attack", target: other.id };
    expect(surpriseNotice(attack, mover, at({}, theirs))).toBe(`${mover.name}'s turn is over.`);
    // The fight ending is no surprise: the end screen says it.
    expect(surpriseNotice(attack, mover, { ...at({}, null), winner: "players" })).toBeNull();
  });
});
