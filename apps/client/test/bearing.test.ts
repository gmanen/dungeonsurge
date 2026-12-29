import { loadContent } from "@dungeonsurge/content";
import { moveOf } from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { bearingOf } from "../src/fight/bearing.ts";

const content = loadContent();
const anybody = { skills: {}, attack: { reach: 0 } } as unknown as Parameters<typeof moveOf>[1];
const moves = [
  ...content.skills.filter((s) => s.move).map((s) => s.id),
  ...content.combat.moves.map((m) => m.id),
].map((id) => ({ id, move: moveOf(content, anybody, id) }));
const bearing = (id: string) => bearingOf(content, id, moves.find((m) => m.id === id)!.move);

describe("what a body does for a move", () => {
  it("nobody draws back for a blow, or casts at anybody, to help their own side", () => {
    const helping = moves.filter(({ move }) => move.side === "allies" && !move.brace);
    expect(helping.length).toBeGreaterThan(5);
    for (const { id, move } of helping)
      expect(["bless", "shout"], id).toContain(bearingOf(content, id, move));
  });

  it("whatever hurts without magic is struck, but a skill thrown by hand leaves the free hand", () => {
    const plain = new Set(content.combat.moves.map((m) => m.id));
    for (const { id, move } of moves)
      if (move.power > 0 && !move.magic && move.shot !== "magic")
        expect(bearing(id), id).toBe(move.shot === "thrown" && !plain.has(id) ? "cast" : "strike");
  });

  it("magic is cast, but for the plain attacks of a wand and what is struck with the weapon", () => {
    expect(bearing("firebolt")).toBe("cast");
    expect(bearing("frost-nova")).toBe("cast");
    expect(bearing("smite")).toBe("strike");
    for (const { id, side } of content.combat.moves)
      expect(bearing(id), id).toBe(side === "allies" ? "bless" : "strike");
  });

  it("a war cry is shouted, a challenge too, and sand is thrown", () => {
    expect(bearing("war-cry")).toBe("shout");
    expect(bearing("challenge")).toBe("shout");
    expect(bearing("sand-in-the-eyes")).toBe("cast");
  });
});
