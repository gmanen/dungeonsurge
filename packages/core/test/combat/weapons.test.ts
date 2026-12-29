/** What a weapon does by itself: a tap, the button held, and its own trick. */
import { describe, expect, it } from "vitest";
import type { Content } from "@dungeonsurge/content";
import type { CombatEvent } from "../../src/index.ts";
import {
  begin,
  body,
  of,
  play,
  scene,
  suffer,
  tap,
  unit,
  type Place,
  type Scene,
} from "./helpers.ts";
import { content } from "../helpers.ts";

const east = { x: 1, y: 0 };
const foe = "goblin-shieldbearer";
const boss = "goblin-chief";
const armed = (leader: string, monsters: Array<[string, Place]>): Scene =>
  scene({ brakk: [0, 0], monsters }, { leader });
/** The preset `leader` with another weapon in hand, and nothing in the other. */
const swapped = (leader: string, item: string, monsters: Array<[string, Place]>): Scene => {
  const presets = content.presets.map((b) =>
    b.id === leader ? { ...b, equipment: [{ item, rarity: "common", affixes: [] }] } : b,
  );
  return scene({ brakk: [0, 0], monsters }, { leader, content: { ...content, presets } });
};
const has = (sc: Scene, id: string) => unit(sc, id).statuses.map((x) => x.status);
const started = (events: CombatEvent[]) => of(events, "moveStarted").map((e) => e.move);
const hurt = (events: CombatEvent[]) => [...new Set(of(events, "damaged").map((e) => e.unit))];
const lost = (events: CombatEvent[], id: string) =>
  of(events, "damaged").reduce((sum, e) => sum + (e.unit === id ? e.amount : 0), 0);

describe("the attack button", () => {
  it("tapped again and again goes through the combo, then starts it over", () => {
    const sc = armed("warrior-sword-and-board", [[boss, [1.3, 0]]]);
    const moves = [1, 2, 3, 4].flatMap(() => started(tap(sc, 0.45, east)));
    const { chain } = unit(sc, "brakk");
    expect(moves).toEqual([...chain, chain[0]]);
  });

  it("a tap during a blow counts when that blow is over", () => {
    const sc = armed("warrior-sword-and-board", [[boss, [1.3, 0]]]);
    tap(sc, 0.12, east);
    expect(started(tap(sc, 0.3, east))).toEqual(["blade-2"]);
  });

  it("held is one heavy attack after another, and no basic one", () => {
    const sc = armed("warrior-sword-and-board", [[boss, [1.3, 0]]]);
    const moves = started(play(sc, 2, { attack: true, aim: east }));
    const { heavy } = unit(sc, "brakk");
    expect(moves.slice(0, 3)).toEqual([heavy, "blade-heavy-2", heavy]);
  });

  it("held for a weapon without a heavy attack strings the basic ones together", () => {
    const sc = armed("knight-cleaver", [[boss, [1.3, 0]]]);
    const moves = started(play(sc, 1.5, { attack: true, aim: east }));
    expect(moves.slice(0, 2)).toEqual(unit(sc, "brakk").chain);
  });

  it("a dodge gives up a heavy attack that has not landed", () => {
    const sc = armed("warrior-sword-and-board", [[boss, [1.3, 0]]]);
    play(sc, 0.4, { attack: true, aim: east });
    const events = play(sc, 0.4, { dodge: true, move: { x: -1, y: 0 } });
    expect(hurt(events)).toEqual([]);
  });
});

describe("sword and shield", () => {
  it("the heavy attack is two cuts that leave a bleeding wound", () => {
    const sc = armed("warrior-sword-and-board", [[boss, [1.3, 0]]]);
    play(sc, 0.3, { attack: true, aim: east });
    const events = play(sc, 1, { aim: east });
    expect(of(events, "moveStruck").map((e) => e.hit)).toEqual([["m1"], ["m1"]]);
    expect(unit(sc, "m1").statuses.map((x) => x.status)).toContain("bleed");
  });

  /** Parries `early` seconds before a blow lands. */
  function parried(monster: string, move: string, early: number, at: Place = [1.2, 0]) {
    const sc = armed("warrior-sword-and-board", [[monster, at]]);
    begin(sc, "m1", move, "brakk");
    const { hitsAt } = body(sc, "m1").move!;
    play(sc, hitsAt - sc.state.time - early);
    const events = play(sc, early + 0.2, { special: true, aim: { x: at[0], y: at[1] } });
    return { sc, events };
  }

  it("a parry just before a blow lands undoes it, and leaves its striker reeling", () => {
    const { sc, events } = parried(foe, "goblin-club", 0.2);
    expect(of(events, "parried")).toMatchObject([{ unit: "p1", source: "m1" }]);
    expect(unit(sc, "brakk").hp).toBe(unit(sc, "brakk").maxHp);
    expect(unit(sc, "m1").statuses.map((x) => x.status)).toContain("stunned");
    expect(of(play(sc, 0.02, { special: true }), "refused")).toEqual([]);
  });

  it("a parry too early is over when the blow lands, and has to come back first", () => {
    const { sc, events } = parried(foe, "goblin-club", 0.5);
    expect(of(events, "parried")).toEqual([]);
    expect(hurt(events)).toEqual(["p1"]);
    expect(of(play(sc, 0.02, { special: true }), "refused")[0]?.reason).toMatch(/^Parry is ready/);
  });

  it("a boss reels for less long", () => {
    const left = (monster: string, move: string) =>
      parried(monster, move, 0.2).sc.state.units["m1"]?.statuses.find((x) => x.status === "stunned")
        ?.secondsLeft ?? 0;
    const [usual, strong] = [left(foe, "goblin-club"), left(boss, "chief-cleave")];
    expect(strong).toBeGreaterThan(0);
    expect(strong).toBeLessThan(usual);
  });

  it("an arrow is parried too, but whoever shot it stands too far away to reel", () => {
    const { sc, events } = parried("goblin-scout", "goblin-arrow", 0.1, [5, 0]);
    expect(of(events, "parried")).toHaveLength(1);
    expect(unit(sc, "m1").statuses).toEqual([]);
  });

  it("what bursts all round cannot be parried", () => {
    const { events } = parried(boss, "ground-slam", 0.2);
    expect(of(events, "parried")).toEqual([]);
    expect(hurt(events)).toEqual(["p1"]);
  });
});

describe("the bow", () => {
  const row: Array<[string, Place]> = [
    [foe, [2, 0]],
    [foe, [4, 0]],
    [foe, [6, 0]],
  ];
  it("a quick arrow stops at the first enemy, a drawn one goes through them all", () => {
    expect(hurt(tap(armed("thief-archer", row), 0.6, east))).toEqual(["m1"]);
    const drawn = play(armed("thief-archer", row), 1, { attack: true, aim: east });
    expect(hurt(drawn)).toEqual(["m1", "m2", "m3"]);
  });

  it("arrows rain on the same place for a while, whatever the archer does meanwhile", () => {
    const sc = armed("thief-archer", [[boss, [5, 0]]]);
    const first = play(sc, 0.8, { special: true, aim: { x: 5, y: 0 } });
    expect(hurt(first)).toEqual(["m1"]);
    const later = play(sc, 2, { move: { x: -1, y: 0 } });
    expect(of(later, "fell").length).toBeGreaterThan(2);
    expect(lost(later, "m1")).toBeGreaterThan(lost(first, "m1"));
    expect(sc.state.falling).toEqual([]);
    body(sc, "m1").pos = { x: 5, y: 0 };
    expect(of(play(sc, 1), "damaged")).toEqual([]);
  });

  it("stepping out of the rain is enough", () => {
    const sc = armed("thief-archer", [[boss, [5, 0]]]);
    play(sc, 0.5, { special: true, aim: { x: 5, y: 0 } });
    body(sc, "m1").pos = { x: 5, y: 4 };
    expect(hurt(play(sc, 2))).toEqual([]);
  });
});

describe("the fire staff", () => {
  it("a fireball goes off on the first enemy in its way and burns those beside them", () => {
    const sc = armed("mage-fire", [
      [foe, [4, 0]],
      [foe, [4.6, 0.9]],
      [foe, [7, 0]],
    ]);
    const events = play(sc, 0.95, { attack: true, aim: east });
    expect(hurt(events)).toEqual(["m1", "m2"]);
    expect(unit(sc, "m2").statuses.map((x) => x.status)).toContain("burning");
  });

  it("a wall of fire stands across the way and sets whoever steps on it alight", () => {
    const sc = armed("mage-fire", [[boss, [4, 5]]]);
    play(sc, 0.6, { special: true, aim: { x: 4, y: 0 } });
    const { grounds } = sc.state;
    expect(grounds.length).toBeGreaterThan(2);
    for (const { at } of grounds) expect(at.x).toBeCloseTo(4);
    const ys = grounds.map((g) => g.at.y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(2.5);
    expect(unit(sc, "m1").statuses).toEqual([]);
    body(sc, "m1").pos = { x: 4, y: 1.5 };
    play(sc, 0.1);
    expect(unit(sc, "m1").statuses.map((x) => x.status)).toContain("burning");
  });
});

describe("the ice staff", () => {
  it("shards fly out side by side, through everybody, and slow them down", () => {
    const sc = armed("mage-frost", [
      [foe, [2, 0]],
      [foe, [4, 0]],
      [foe, [3.5, 1.1]],
      [foe, [0, 4]],
    ]);
    const events = play(sc, 0.95, { attack: true, aim: east });
    expect(hurt(events)).toEqual(["m1", "m2", "m3"]);
    expect(unit(sc, "m3").statuses.map((x) => x.status)).toContain("slow");
  });

  it("ice bursts out all round and stays on the ground", () => {
    const sc = armed("mage-frost", [[foe, [-1.5, 0]]]);
    expect(hurt(play(sc, 0.4, { special: true, aim: east }))).toEqual(["m1"]);
    expect(sc.state.grounds).toMatchObject([{ ground: "frozen-ground" }]);
  });
});

describe("the spear", () => {
  it("the long thrust goes through a row, further than any other blow", () => {
    const sc = armed("warrior-spear", [
      [foe, [1.5, 0]],
      [foe, [3, 0]],
    ]);
    expect(hurt(play(sc, 0.8, { attack: true, aim: east }))).toEqual(["m1", "m2"]);
  });

  it("the whirl throws back whoever stands round, on every side", () => {
    const sc = armed("warrior-spear", [
      [boss, [1.2, 0]],
      [boss, [-1.2, 0]],
    ]);
    expect(hurt(play(sc, 1, { special: true, aim: east }))).toEqual(["m1", "m2"]);
    expect(body(sc, "m1").pos.x).toBeGreaterThan(2);
    expect(body(sc, "m2").pos.x).toBeLessThan(-2);
  });
});

describe("the mace", () => {
  it("the heavy blow leaves an enemy open to all others", () => {
    const sc = armed("acolyte-shield", [[boss, [1.2, 0]]]);
    play(sc, 0.8, { attack: true, aim: east });
    expect(has(sc, "m1")).toContain("exposed");
  });

  it("the slam stuns everybody round for a moment", () => {
    const sc = armed("acolyte-shield", [
      [foe, [1.2, 0]],
      [foe, [-1.2, 0]],
    ]);
    play(sc, 0.5, { special: true, aim: east });
    for (const id of ["m1", "m2"]) expect(has(sc, id)).toContain("stunned");
  });
});

describe("the daggers", () => {
  it("held, three quick stabs follow each other, and the last one leaves a wound", () => {
    const sc = armed("thief-daggers", [[boss, [1.1, 0]]]);
    const events = play(sc, 0.45, { attack: true, aim: east });
    events.push(...play(sc, 0.6, { aim: east }));
    expect(of(events, "moveStruck").map((e) => e.hit)).toEqual([["m1"], ["m1"], ["m1"]]);
    expect(has(sc, "m1")).toContain("bleed");
  });

  it("slipping past ends behind the enemy, who bleeds", () => {
    const sc = armed("thief-daggers", [[foe, [1.2, 0]]]);
    play(sc, 0.6, { special: true, aim: east });
    expect(body(sc, "brakk").pos.x).toBeGreaterThan(body(sc, "m1").pos.x);
    expect(has(sc, "m1")).toContain("bleed");
  });
});

describe("the holy staff", () => {
  it("the lance of light goes through everybody and leaves them weak", () => {
    const sc = swapped("acolyte-healer", "holy-staff", [
      [foe, [2, 0]],
      [foe, [5, 0]],
    ]);
    expect(hurt(play(sc, 0.95, { attack: true, aim: east }))).toEqual(["m1", "m2"]);
    expect(has(sc, "m2")).toContain("weak");
  });

  it("the circle heals whoever of the party stands near, and nobody else", () => {
    const sc = swapped("acolyte-healer", "holy-staff", [[boss, [2, 0]]]);
    unit(sc, "brakk").hp = 5;
    unit(sc, "m1").hp = 5;
    play(sc, 0.5, { special: true, aim: east });
    expect(unit(sc, "brakk").hp).toBeGreaterThan(5);
    expect(unit(sc, "m1").hp).toBe(5);
  });
});

describe("throwing knives", () => {
  it("a handful spreads out: each knife stops at the first enemy in its way", () => {
    const sc = swapped("thief-daggers", "throwing-knives", [
      [foe, [3, 0]],
      [foe, [2.7, 1.25]],
      [foe, [4.5, 0]],
    ]);
    expect(hurt(play(sc, 0.8, { attack: true, aim: east })).sort()).toEqual(["m1", "m2"]);
  });

  it("the pinning knife holds an enemy where they stand", () => {
    const sc = swapped("thief-daggers", "throwing-knives", [[foe, [4, 0]]]);
    play(sc, 0.4, { special: true, aim: east });
    expect(has(sc, "m1")).toContain("root");
  });
});

it("a stunned character can neither strike, hold nor parry", () => {
  const sc = armed("warrior-sword-and-board", [[foe, [1.2, 0]]]);
  suffer(sc, "brakk", "stunned", 2);
  expect(started(play(sc, 1, { attack: true, special: true, aim: east }))).toEqual([]);
});
