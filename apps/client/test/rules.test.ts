import { describe, expect, it } from "vitest";
import {
  applyCommand,
  attackArc,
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
import { hintFor, previewText, surpriseNotice } from "../src/hint.ts";
import { strikePreviews, type AimedAction, type StrikePreview } from "../src/rules.ts";
import { content, skirmish, unitOn } from "./helpers.ts";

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
    const strike = { hex: HERE, followUp: false };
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
    expect(hintFor(content, { ...ui(state), mode: { kind: "move" }, highlights: hl })).toBe(
      `Attack [${target.id}]: ${previewText(hl.previews, name)}. Click to attack.`,
    );

    // Hovering anything else previews nothing, and says a click on an enemy attacks.
    const idle = computeHighlights(content, state, { kind: "move" }, hex(-2, 0));
    expect(idle.focus).toBeNull();
    expect(idle.previews).toEqual([]);
    expect(hintFor(content, { ...ui(state), mode: { kind: "move" }, highlights: idle })).toContain(
      "click an enemy in reach to attack",
    );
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
