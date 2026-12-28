import { describe, expect, it } from "vitest";
import { applyRunCommand } from "../../src/run/commands.ts";
import { createRun } from "../../src/run/create.ts";
import { roomAt } from "../../src/run/shared.ts";
import type { Room, RunState } from "../../src/run/types.ts";
import { content } from "./helpers.ts";

describe("maps drawn in town", () => {
  const territory = content.territories.find((t) => !t.newcomers)!.id;
  const party = content.presets.slice(0, 1);
  const chart = (shows: string) =>
    content.supplies.find((s) => s.use.kind === "chart" && s.use.shows === shows)!.id;
  const layOut = (shows: string) => {
    const supply = chart(shows);
    const before = createRun(content, { territory, party, seed: 3, supplies: { [supply]: 2 } });
    const result = applyRunCommand(content, before, { type: "useSupply", supply });
    if (!result.ok) throw new Error(result.error);
    return { supply, before, ...result };
  };
  const isShown = (state: RunState, room: Room) =>
    room.hexes.every((key) => state.explored.includes(key));

  it("a route map shows every room on the way to the boss, and no side path", () => {
    const { state, before } = layOut("way");
    for (const room of Object.values(state.map.rooms)) {
      if (room.path.main) expect(isShown(state, room)).toBe(true);
      else expect(room.seen).toBe(before.map.rooms[room.id]!.seen);
    }
  });

  it("a treasure map shows the rooms with a chest, but gives no secret room away", () => {
    const { state } = layOut("chests");
    expect(Object.values(state.map.rooms).some((room) => room.behind)).toBe(true);
    const chests = state.map.props.filter((p) => content.props.find((d) => d.id === p.prop)?.chest);
    expect(chests.length).toBeGreaterThan(0);
    for (const { hex } of chests) {
      const id = roomAt(state.map, hex)!;
      const room = state.map.rooms[id]!;
      expect(isShown(state, room)).toBe(!room.behind);
    }
  });

  it("the same map laid out twice shows nothing new, and is not used up", () => {
    const { state, supply } = layOut("way");
    const again = applyRunCommand(content, state, { type: "useSupply", supply });
    expect(again.ok).toBe(false);
    expect(state.supplies[supply]).toBe(1);
  });
});
