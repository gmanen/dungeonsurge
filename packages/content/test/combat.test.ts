import { describe, expect, it } from "vitest";
import { loadContent } from "../src/index.ts";
import { issuesFor } from "./helpers.ts";

const fires = (mutate: (combat: any, d: any) => void, text: string) =>
  expect(issuesFor((d) => mutate(d.combat, d))).toContainEqual(expect.stringContaining(text));

describe("how fights play, in the data", () => {
  it("two moves with the same id are refused, and a move nobody uses", () => {
    fires((c) => c.moves.push({ ...c.moves[0] }), "two moves have the same id");
    fires((c) => (c.moves[0].id = "swipe"), "combat.moves.swipe: a skill has the same id");
    fires((c) => (c.minds.takeOn = c.minds.leash + 1), "combat.minds: takeOn is farther");
    fires(
      (c) => c.moves.push({ ...c.moves[0], id: "spare" }),
      "combat.moves.spare: nobody uses it",
    );
  });

  it("somebody alone never faces more monsters at once than a party", () => {
    fires((c) => (c.attackers.party.onOne = c.attackers.party.total + 1), "attackers.party: more");
    fires((c) => (c.attackers.alone.onOne = c.attackers.alone.total + 1), "attackers.alone: more");
    fires((c) => (c.attackers.alone.apart = 0), "somebody alone would face more");
  });

  it("a row of blows that leaves no time to dodge is refused, and one that leads nowhere", () => {
    const cleave = (c: any) => c.moves.find((m: any) => m.id === "chief-cleave");
    fires((c) => (cleave(c).then = ["moonwalk"]), 'then names unknown move "moonwalk"');
    fires((c) => (cleave(c).then = ["blade-1"]), "but a dodge takes");
    fires((c) => {
      cleave(c).then = ["heavy-club"];
      c.moves.find((m: any) => m.id === "heavy-club").then = ["goblin-club"];
    }, "can't have a `then` of its own");
    fires((c) => (c.attackers.chained = 0.5), "chained is shorter");
  });

  it("every move of the game says what kind of magic or blow it is drawn as, and only known ones", () => {
    const { skills, combat } = loadContent();
    const without = [
      ...skills.flatMap((s) => (s.move ? [{ id: s.id, ...s.move }] : [])),
      ...combat.moves,
    ]
      .filter((m) => m.look === undefined)
      .map((m) => m.id);
    expect(without).toEqual([]);
    fires((c) => (c.moves[0].look = "glitter"), 'unknown look "glitter"');
  });

  it("no kind is drawn in the red of the enemies' warnings", () => {
    for (const { id, core, color, edge } of loadContent().looks)
      for (const hex of [core, color, edge]) {
        const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
        expect(r! > 200 && g! < 100 && b! < 100, `${id} ${hex}`).toBe(false);
      }
  });

  it("a weapon style with an unknown move is refused", () => {
    fires((c) => (c.styles[0].chain[0] = "moonwalk"), 'unknown move "moonwalk"');
    fires((c) => (c.styles[0].strike = "moonwalk"), 'unknown move "moonwalk"');
  });

  it("a weapon or bare hands with an unknown style are refused, and a monster with an unknown move", () => {
    fires(
      (_, d) => (d.items.find((i: any) => i.attack).attack.style = "flail"),
      'attack style "flail"',
    );
    fires(
      (_, d) => (d.rules.combat.unarmed.style = "flail"),
      "rules.combat.unarmed: unknown attack",
    );
    fires((_, d) => (d.monsters[0].attack.move = "moonwalk"), 'unknown move "moonwalk"');
  });

  it("the flank cannot start behind the rear", () => {
    fires((_, d) => (d.rules.combat.facing = { flank: 150, rear: 90 }), "rules.combat.facing");
  });
});
