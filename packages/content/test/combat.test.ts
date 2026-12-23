import { describe, expect, it } from "vitest";
import { issuesFor } from "./helpers.ts";

const fires = (mutate: (combat: any, d: any) => void, text: string) =>
  expect(issuesFor((d) => mutate(d.combat, d))).toContainEqual(expect.stringContaining(text));

describe("how fights play, in the data", () => {
  it("two moves with the same id are refused, and a move nobody uses", () => {
    fires((c) => c.moves.push({ ...c.moves[0] }), "two moves have the same id");
    fires((c) => (c.moves[0].id = "swipe"), "combat.moves.swipe: a skill has the same id");
    fires(
      (c) => c.moves.push({ ...c.moves[0], id: "spare" }),
      "combat.moves.spare: nobody uses it",
    );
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

  it("every companion says how it behaves, once", () => {
    fires((c) => c.companions.shift(), "needs an entry in combat.json companions");
    fires((c) => c.companions.push({ ...c.companions[0] }), "listed twice");
    fires((c) => (c.companions[0].preset = "nobody"), "combat.companions.nobody: unknown preset");
  });

  it("a companion attacks with a skill it knows", () => {
    const mage = (c: any) => c.companions.find((x: any) => x.attack);
    fires((c) => (mage(c).attack = "toughness"), "is not an active skill");
    fires((c) => (mage(c).attack = "swipe"), 'has not learned "swipe"');
  });

  it("the flank cannot start behind the rear", () => {
    fires((_, d) => (d.rules.combat.facing = { flank: 150, rear: 90 }), "rules.combat.facing");
  });
});
