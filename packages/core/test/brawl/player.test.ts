import { describe, expect, it } from "vitest";
import { begin, body, of, play, scene, unit } from "./helpers.ts";

const swing = { attack: true, aim: { x: 1, y: 0 } };

describe("the player's character answers at once", () => {
  it("a blow lands within a seventh of a second of the button", () => {
    const sc = scene({ brakk: [0, 0], monsters: [["goblin-shieldbearer", [1.3, 0]]] });
    const events = play(sc, 0.14, swing);
    expect(of(events, "damaged")).toMatchObject([{ unit: "m1", source: "p1" }]);
  });

  it("holding the button strings different blows together", () => {
    const sc = scene({ brakk: [0, 0], monsters: [["goblin-chief", [1.3, 0]]] });
    const moves = of(play(sc, 1.2, swing), "moveStarted").map((e) => e.move);
    expect(moves.slice(0, 3)).toEqual(sc.content.brawl.player.chain);
  });

  it("walks while striking, only slower", () => {
    const sc = scene({ brakk: [0, 0], monsters: [["goblin-chief", [0, 9]]] });
    play(sc, 0.08, { ...swing, move: { x: -1, y: 0 } });
    expect(body(sc, "p1").walking.x).toBeLessThan(0);
  });

  it("a skill cuts a plain blow short, and a second press of it is refused with a reason", () => {
    const sc = scene({ brakk: [0, 0], monsters: [["goblin-chief", [1.3, 0]]] });
    play(sc, 0.04, swing);
    const events = play(sc, 0.3, { skill: "swipe", aim: { x: 1, y: 0 } });
    expect(of(events, "moveStruck")).toMatchObject([{ move: "swipe", hit: ["m1"] }]);
    const again = play(sc, 0.02, { skill: "swipe" });
    expect(of(again, "refused")[0]?.reason).toMatch(/^Swipe is ready in \d seconds\.$/);
  });

  it("a blow passes through a dodge", () => {
    const sc = scene({ brakk: [0, 0], monsters: [["goblin-chief", [1.2, 0]]] });
    begin(sc, "m1", "chief-cleave", "p1");
    play(sc, 0.95);
    const events = play(sc, 0.2, { dodge: true, move: { x: 0, y: 1 } });
    expect(of(events, "damaged")).toEqual([]);
    expect(unit(sc, "p1").hp).toBe(unit(sc, "p1").maxHp);
  });

  it("a dodge gives back a skill that has not landed yet", () => {
    const sc = scene({ brakk: [0, 0], monsters: [["goblin-chief", [1.3, 0]]] });
    play(sc, 0.1, { skill: "crushing-blow", aim: { x: 1, y: 0 } });
    play(sc, 0.4, { dodge: true });
    expect(body(sc, "p1").ready["crushing-blow"] ?? 0).toBe(0);
  });

  it("a rush strikes everybody on its way and leaves them weakened", () => {
    const sc = scene({
      brakk: [0, 0],
      monsters: [
        ["goblin-shieldbearer", [2, 0.2]],
        ["goblin-shieldbearer", [3.4, -0.2]],
      ],
    });
    play(sc, 0.5, { skill: "charge", aim: { x: 4, y: 0 } });
    for (const id of ["m1", "m2"])
      expect(unit(sc, id).statuses.map((x) => x.status)).toContain("weak");
  });

  it("Crushing Blow hurts a weakened enemy far more", () => {
    const damage = (weak: boolean) => {
      const sc = scene({ brakk: [0, 0], monsters: [["goblin-chief", [1.3, 0]]] });
      if (weak) unit(sc, "m1").statuses = [{ status: "weak", turnsLeft: 5, potency: 1 }];
      const events = play(sc, 0.4, { skill: "crushing-blow", aim: { x: 1, y: 0 } });
      return of(events, "damaged")[0]?.amount ?? 0;
    };
    expect(damage(true)).toBeGreaterThan(damage(false) * 1.5);
  });
});

describe("standing in the way", () => {
  it("an arrow meant for somebody else stops at whoever stands in front of them", () => {
    const sc = scene({
      brakk: [2, 0],
      companions: { quill: [0, 0] },
      monsters: [["goblin-scout", [6, 0]]],
    });
    begin(sc, "m1", "goblin-arrow", "p2");
    body(sc, "p2").staggerUntil = 99;
    const events = play(sc, 1.2);
    expect(of(events, "damaged").map((e) => e.unit)).toEqual(["p1"]);
  });
});

describe("the fight", () => {
  it("is lost when the player's character is down, whoever still stands", () => {
    const sc = scene({
      brakk: [0, 0],
      companions: { dorn: [5, 5] },
      monsters: [["goblin-chief", [1.2, 0]]],
    });
    unit(sc, "p1").hp = 1;
    begin(sc, "m1", "chief-cleave", "p1");
    play(sc, 1.2);
    expect(sc.state.combat.winner).toBe("monsters");
  });

  it("the same seed and the same keys give the same fight", () => {
    const run = () => {
      const sc = scene(
        { brakk: [0, 0], companions: { dorn: [1, 1] }, monsters: [["giant-rat", [3, 0]]] },
        { awake: true },
      );
      play(sc, 4, swing);
      return JSON.stringify(sc.state);
    };
    expect(run()).toBe(run());
  });
});
