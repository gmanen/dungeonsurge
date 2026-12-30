/** The fight screen's pure parts: the keys, the clock a fight runs on, and what it says. */
import { describe, expect, it } from "vitest";
import { loadContent } from "@dungeonsurge/content";
import {
  createCombat,
  encounterSetup,
  partyBuilds,
  type CombatEvent,
  type CombatInput,
  type CombatState,
} from "@dungeonsurge/core";
import { endSummary } from "../src/fight/end.ts";
import { encounterFight, startFight, type Source } from "../src/fight/fight.ts";
import {
  ANY_WALK_KEYS,
  DODGE_CODE,
  isPauseKey,
  isWalkKey,
  keepMenuShut,
  SPECIAL_CODE,
  skillSlotOf,
  foeToStrike,
  stickWay,
  walkDirection,
  walkKeysLabel,
} from "../src/fight/input.ts";
import { symbolOf } from "../src/fight/symbols.ts";
import { createShouts, late } from "../src/fight/shout.ts";
import { clockText, doing, durationText } from "../src/fight/words.ts";

const content = loadContent();
const TICK = content.combat.tickSeconds;
const choice = {
  encounter: content.encounters[0]?.id ?? "",
  party: partyBuilds(content, content.parties[0]?.id ?? ""),
  seed: 7,
};
const opening = (): CombatState => createCombat(content, encounterSetup(content, choice));
const LEADER = "p1";
const COMPANION = "p2";

describe("the symbol of a skill", () => {
  const move = { windup: 0.2, recover: 0.2, power: 1 };
  it("tells a sweep through a crowd from one heavy blow and a stab in the back", () => {
    const arc = (degrees: number) => ({ type: "arc" as const, reach: 2, degrees });
    expect(symbolOf({ ...move, shape: arc(240), heavy: true })).toBe("sweep");
    expect(symbolOf({ ...move, shape: arc(90), heavy: true })).toBe("smash");
    expect(symbolOf({ ...move, shape: arc(70), heavy: true, behind: 2 })).toBe("thrust");
  });

  it("shows a heal and a boon for what they are, however they are aimed", () => {
    const single = { type: "single" as const, range: 5 };
    expect(symbolOf({ ...move, power: 0, side: "allies", shape: single, heals: 0.3 })).toBe("heal");
    expect(symbolOf({ ...move, power: 0, side: "allies", shape: single })).toBe("boon");
  });

  it("tells an arrow from a spell that flies", () => {
    const single = { type: "single" as const, range: 5 };
    expect(symbolOf({ ...move, shape: single, shot: "arrow" })).toBe("arrow");
    expect(symbolOf({ ...move, shape: single, shot: "magic" })).toBe("bolt");
  });
});

describe("the keys of a fight", () => {
  it("skills go by the place of the digit keys, with or without Shift, and the number pad", () => {
    expect(skillSlotOf("Digit1")).toBe(0);
    expect(skillSlotOf("Numpad5")).toBe(4);
    expect(skillSlotOf("KeyE")).toBeNull();
  });

  it("two walking keys make a diagonal no faster than one, and opposite ones cancel out", () => {
    const diagonal = walkDirection(["KeyW", "KeyD"]);
    expect(Math.hypot(diagonal?.x ?? 0, diagonal?.y ?? 0)).toBeCloseTo(1);
    expect(walkDirection(["KeyW", "ArrowUp"])).toEqual({ x: 0, y: -1 });
    expect(walkDirection(["KeyA", "KeyD"])).toBeNull();
  });

  it("Escape and P pause; Space is for dodging", () => {
    expect(["Escape", "KeyP", "Space"].map(isPauseKey)).toEqual([true, true, false]);
  });

  it("the right button is the game's: no menu opens over it, but where one writes", () => {
    let menu: (e: Event) => void = () => {};
    keepMenuShut({
      addEventListener: (_: string, act: unknown) => (menu = act as typeof menu),
    } as unknown as Window);
    const opens = (writing: boolean) => {
      let open = true;
      const target = { closest: () => (writing ? {} : null) };
      menu({ target, preventDefault: () => (open = false) } as unknown as Event);
      return open;
    };
    expect(opens(false)).toBe(false);
    expect(opens(true)).toBe(true);
  });

  it("the key of the special attack is no key of anything else in a fight", () => {
    expect(isWalkKey(SPECIAL_CODE) || isPauseKey(SPECIAL_CODE)).toBe(false);
    expect(skillSlotOf(SPECIAL_CODE)).toBeNull();
    expect(SPECIAL_CODE).not.toBe(DODGE_CODE);
  });

  it("names the walking keys as they are printed: ZQSD on an AZERTY keyboard", () => {
    const azerty = new Map([
      ["KeyW", "z"],
      ["KeyA", "q"],
      ["KeyS", "s"],
      ["KeyD", "d"],
    ]);
    expect(walkKeysLabel(azerty)).toBe("ZQSD");
    expect(walkKeysLabel(null)).toBe(ANY_WALK_KEYS);
  });
});

describe("the clock of a fight", () => {
  /** A fight where nothing happens but what a test wants, and every input it was given. */
  function quiet(events: CombatEvent[] = []) {
    const inputs: Array<CombatInput | null> = [];
    const source: Source = {
      state: opening(),
      over: false,
      step(input) {
        inputs.push(input);
        return inputs.length === 1 ? events : [];
      },
    };
    return { inputs, fight: startFight(content, source) };
  }

  it("moves on by whole ticks and keeps the rest for the next frame", () => {
    const { inputs, fight } = quiet();
    fight.advance(TICK * 0.75, {});
    expect(inputs).toHaveLength(0);
    expect(fight.blend).toBeCloseTo(0.75);
    fight.advance(TICK * 0.75, {});
    expect(inputs).toHaveLength(1);
    expect(fight.blend).toBeCloseTo(0.5);
  });

  it("a press between two ticks is not lost, and counts once", () => {
    const { inputs, fight } = quiet();
    fight.press({ skill: "charge" });
    fight.press("dodge");
    fight.press("special");
    fight.advance(TICK * 2.5, { attack: true });
    const once = { skill: "charge", dodge: true, special: true };
    expect(inputs).toEqual([{ attack: true, ...once }, { attack: true }]);
  });

  it("the shortest tap of the attack button is a tap, even between two frames", () => {
    const { inputs, fight } = quiet();
    fight.press("attack");
    fight.advance(TICK * 2.5, { attack: false });
    expect(inputs).toEqual([{ attack: true }, { attack: false }]);
  });

  it("stands still while paused, and does not catch up on a page left behind", () => {
    const { inputs, fight } = quiet();
    fight.paused = true;
    fight.advance(1, {});
    expect(inputs).toHaveLength(0);
    fight.paused = false;
    fight.advance(60, {});
    expect(inputs.length * TICK).toBeLessThanOrEqual(0.1 + 1e-9);
  });

  it("freezes for a moment when the player lands a heavy blow, not when it misses", () => {
    const heavy = content.combat.moves.find((m) => m.heavy)?.id ?? "";
    const struck = (hit: string[]): CombatEvent => ({
      type: "moveStruck",
      unit: LEADER,
      move: heavy,
      hit,
    });
    const landed = quiet([struck(["m1"])]);
    landed.fight.advance(TICK, {});
    landed.fight.advance(TICK, {});
    expect(landed.inputs).toHaveLength(1);
    const missed = quiet([struck([])]);
    missed.fight.advance(TICK, {});
    missed.fight.advance(TICK, {});
    expect(missed.inputs).toHaveLength(2);
  });

  it("with Auto on, the game plays the player's character to the end", () => {
    const fight = startFight(content, encounterFight(content, choice), true);
    for (let i = 0; i < 6000 && !fight.over; i++) fight.advance(0.1, {});
    expect(fight.state.winner).not.toBeNull();
    expect(fight.events.at(-1)?.type).toBe("combatEnded");
  });
});

describe("what a fight says", () => {
  const name = (id: string) => (id === LEADER ? "you" : id);

  it("says what a companion is doing", () => {
    const s = opening();
    const body = s.bodies[COMPANION]!;
    expect(doing(content, s, COMPANION, name)).toBe("Looking around");
    body.plan = { kind: "cover", on: LEADER } as typeof body.plan;
    expect(doing(content, s, COMPANION, name)).toBe("Guarding you");
    s.units[COMPANION]!.downed = true;
    expect(doing(content, s, COMPANION, name)).toBe("Down");
  });

  it("tells time as a clock and as a length", () => {
    expect(clockText(65.4)).toBe("1:05");
    expect([42, 60, 65].map(durationText)).toEqual(["42 s", "1 min", "1 min 5 s"]);
  });

  it("a lost fight says that it ended with the player's character, whoever still stood", () => {
    const s = { ...opening(), time: 42, winner: "monsters" as const };
    s.units[LEADER]!.downed = true;
    const { sentence, note } = endSummary(s);
    expect(sentence).toBe(`${s.units[LEADER]!.name} went down after 42 s: the fight is lost.`);
    expect(note).toContain(s.units[COMPANION]!.name);
    expect(endSummary({ ...s, winner: "players" })).toEqual({
      sentence: "Every enemy is down after 42 s.",
      note: null,
    });
  });
});

describe("the shout of a long spell", () => {
  it("comes when its place is settled, once, and lasts until it hits", () => {
    const fight = encounterFight(content, {
      encounter: "goblin-raid",
      party: partyBuilds(content, "veteran-strike-team"),
      seed: 1,
    });
    const shouts = createShouts(content);
    let caster = "";
    let shouted = -1;
    let hit = -1;
    for (let i = 0; i < 3000 && hit < 0; i++) {
      const events = fight.step(null);
      const { time } = fight.state;
      if (events.some(late)) {
        hit = time;
        break;
      }
      const due = shouts.due(fight.state);
      for (const said of due) {
        expect(said.kind).toBe("release");
        expect(shouted).toBe(-1);
        caster = said.unit;
        shouted = time;
      }
      if (shouted >= 0) expect(shouts.going(fight.state, caster)).toBe(true);
    }
    expect(shouted).toBeGreaterThan(0);
    expect(hit - shouted).toBeGreaterThanOrEqual(1.3);
    expect(shouts.going(fight.state, caster)).toBe(false);
  });
});

describe("fingers", () => {
  it("the stick walks at one pace whichever way it is pushed, and not from a thumb at rest", () => {
    expect(stickWay(0.1, -0.2)).toBeNull();
    expect(stickWay(0, -0.5)).toEqual({ x: 0, y: -1 });
    const far = stickWay(3, 4)!;
    expect(Math.hypot(far.x, far.y)).toBeCloseTo(1);
    expect(far.y / far.x).toBeCloseTo(4 / 3);
  });

  it("a skill tapped without pointing goes to the nearest enemy who stands and is seen", () => {
    const who = (id: string, team: string, x: number, downed = false) => ({ id, team, x, downed });
    const all = [
      who("me", "players", 0),
      who("friend", "players", 1),
      who("fallen", "monsters", 2, true),
      who("unseen", "monsters", 3),
      who("near", "monsters", 4),
      who("far", "monsters", 9),
    ];
    const state = {
      units: Object.fromEntries(all.map((u) => [u.id, u])),
      bodies: Object.fromEntries(all.map((u) => [u.id, { pos: { x: u.x, y: 0 } }])),
    } as unknown as Parameters<typeof foeToStrike>[0];
    expect(foeToStrike(state, "me", { hidden: new Set(["unseen"]) })).toBe("near");
    expect(foeToStrike(state, "me", { hidden: new Set(["unseen", "near", "far"]) })).toBeNull();
    // Up on the roof, there is nothing to strike.
    Object.assign(state.bodies.near!, { aloft: { since: 0 } });
    expect(foeToStrike(state, "me", { hidden: new Set(["unseen"]) })).toBe("far");
  });

  it("whoever holds Strike stays with the one they fight, until they walk towards another", () => {
    const who = (id: string, team: string, x: number) => ({ id, team, x, downed: false });
    const at = (left: number, right: number) => {
      const all = [
        who("me", "players", 0),
        who("left", "monsters", -left),
        who("right", "monsters", right),
      ];
      return {
        units: Object.fromEntries(all.map((u) => [u.id, u])),
        bodies: Object.fromEntries(all.map((u) => [u.id, { pos: { x: u.x, y: 0 } }])),
      } as unknown as Parameters<typeof foeToStrike>[0];
    };
    const west = { x: -1, y: 0 };
    const east = { x: 1, y: 0 };
    // The other comes a little nearer: no jumping to and fro.
    expect(foeToStrike(at(1, 1.2), "me", { before: "right" })).toBe("right");
    // The one being fought has run off, and somebody else is on top of them.
    expect(foeToStrike(at(1, 4), "me", { before: "right" })).toBe("left");
    // Of two as near, the one they walk towards, also when they fought the other.
    expect(foeToStrike(at(1.2, 1), "me", { way: west })).toBe("left");
    expect(foeToStrike(at(1, 1), "me", { before: "right", way: west })).toBe("left");
    expect(foeToStrike(at(1, 1), "me", { before: "right", way: east })).toBe("right");
  });
});
