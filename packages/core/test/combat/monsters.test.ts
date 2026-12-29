import type { Content, MoveData } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { content } from "../helpers.ts";
import { begin, body, of, play, scene, suffer, unit } from "./helpers.ts";

/** The game with some plain moves changed. */
const tuned = (changes: Record<string, Partial<MoveData>>): Content => ({
  ...content,
  combat: {
    ...content.combat,
    moves: content.combat.moves.map((m) => ({ ...m, ...changes[m.id] })),
  },
});

describe("a monster's blow", () => {
  it("goes where it was aimed: whoever walks out of it is not followed", () => {
    const sc = scene({ brakk: [1.5, 0], monsters: [["goblin-chief", [0, 0]]] });
    begin(sc, "m1", "chief-cleave", "brakk");
    play(sc, 0.4);
    const aimed = body(sc, "m1").angle;
    play(sc, 0.8, { move: { x: 0, y: 1 } });
    expect(body(sc, "m1").angle).toBe(aimed);
    expect(unit(sc, "brakk").hp).toBe(unit(sc, "brakk").maxHp);
  });

  it("strikes whoever stays", () => {
    const sc = scene({ brakk: [1.5, 0], monsters: [["goblin-chief", [0, 0]]] });
    begin(sc, "m1", "chief-cleave", "brakk");
    expect(of(play(sc, 1.2), "damaged")).toHaveLength(1);
  });
});

describe("blows in a row", () => {
  const twice = tuned({ "chief-cleave": { then: ["hammer-swing", "hammer-swing"] } });
  const row = () => {
    const sc = scene(
      { brakk: [1.5, 0], monsters: [["goblin-chief", [0, 0]]] },
      { content: twice, awake: true },
    );
    unit(sc, "brakk").hp = unit(sc, "brakk").maxHp = 999;
    body(sc, "m1").ready = Object.fromEntries(unit(sc, "m1").loadout.map((id) => [id, 1e6]));
    return sc;
  };

  it("follow by themselves, each with time for a dodge before it", () => {
    const sc = row();
    const fell: Array<{ move: string; at: number }> = [];
    while (sc.state.time < 9)
      for (const e of of(play(sc, content.combat.tickSeconds), "moveStruck"))
        fell.push({ move: e.move, at: sc.state.time });
    expect(fell.slice(0, 3).map((f) => f.move)).toEqual([
      "chief-cleave",
      "hammer-swing",
      "hammer-swing",
    ]);
    const { seconds, cooldown } = content.combat.player.dodge;
    fell
      .slice(1, 3)
      .forEach((f, i) => expect(f.at - fell[i]!.at).toBeGreaterThan(seconds + cooldown));
  });

  it("each is aimed anew", () => {
    const sc = row();
    play(sc, 2);
    body(sc, "brakk").pos = { x: -1.5, y: 0 };
    play(sc, 1);
    expect(body(sc, "m1").move?.id).toBe("hammer-swing");
    expect(Math.abs(body(sc, "m1").angle)).toBeGreaterThan(3);
  });

  it("end when whoever strikes them is stunned", () => {
    const sc = row();
    play(sc, 0.5);
    suffer(sc, "m1", "stunned", 0.3);
    play(sc, 0.1);
    expect(body(sc, "m1").move).toBeNull();
    expect(body(sc, "m1").next).toBeNull();
  });

  it("the player's go on the same way, without another press", () => {
    const sc = scene(
      { brakk: [0, 0], monsters: [["goblin-chief", [1.4, 0]]] },
      { content: tuned({ "blade-1": { then: ["blade-3"] } }) },
    );
    const first = play(sc, 0.02, { attack: true, aim: { x: 5, y: 0 } });
    const started = of([...first, ...play(sc, 1)], "moveStarted").map((e) => e.move);
    expect(started).toEqual(["blade-1", "blade-3"]);
  });
});

describe("several shots at once", () => {
  const fan = tuned({
    "goblin-arrow": {
      shape: { type: "line", length: 8, width: 0.4, fan: { shots: 3, degrees: 60 } },
    },
  });

  it("each stops at the first in its way, and between them one is safe", () => {
    const at = (degrees: number, far: number): [number, number] => [
      Math.cos((degrees * Math.PI) / 180) * far,
      Math.sin((degrees * Math.PI) / 180) * far,
    ];
    const sc = scene(
      {
        brakk: at(0, 3),
        companions: { dorn: at(0, 5), finch: at(30, 4), odo: at(-15, 5) },
        monsters: [["goblin-scout", [0, 0]]],
      },
      { content: fan },
    );
    for (const who of ["dorn", "finch", "odo"]) unit(sc, who).speed = 0;
    begin(sc, "m1", "goblin-arrow", "brakk");
    const [struck] = of(play(sc, 1.2), "moveStruck").filter((e) => e.move === "goblin-arrow");
    expect(struck?.hit.toSorted()).toEqual([sc.ids.brakk, sc.ids.finch].toSorted());
  });
});
