import { describe, expect, it, vi } from "vitest";
import { indexContent, type Content } from "@dungeonsurge/content";
import { hex, hexNeighbors } from "../../src/hex.ts";
import { applyRunCommand } from "../../src/run/commands.ts";
import { idleOf } from "../../src/run/explore.ts";
import { besideProp, inReach, isLooking, lookFor } from "../../src/run/look.ts";
import type { PlacedProp, RunEvent, RunState } from "../../src/run/types.ts";
import { hexToWorld } from "../../src/space.ts";
import { asciiMap, content, deepFreeze, hexOf, placed, play, runOn } from "./helpers.ts";

vi.mock("../../src/run/geometry.ts", () => import("./fake-map.ts"));

const index = indexContent(content);
const { interactSeconds } = content.rules.run.explore;
const propWhere = (what: string, is: (p: Content["props"][number]) => unknown) => {
  const found = content.props.find((p) => !p.chest && is(p));
  if (!found) throw new Error(`no prop ${what}`);
  return found;
};
const interestOf = (p: Content["props"][number]) => index.interests.get(p.interests?.[0] ?? "");
const BOOKS = propWhere(
  "to handle, with lines",
  (p) =>
    (p.lines?.length ?? 0) > 1 && !p.warm && p.blocksMove && interestOf(p) && !interestOf(p)?.look,
);
const CURIO = propWhere("to look over", (p) => !p.warm && p.blocksMove && interestOf(p)?.look);
const FIRE = propWhere("warm, to walk into", (p) => p.warm && !p.blocksMove);
const PLAIN = propWhere("without interest", (p) => !p.warm && !p.interests?.length);
const CHEST = content.props.find((p) => p.chest)!;

const made = () =>
  asciiMap(["###########", "#.........#", "#.B.C.F.P.#", "#@.......X#", "###########"], {
    rooms: [{ id: "start", template: "warren-entrance", at: "C", radius: 6 }],
    props: { B: BOOKS.id, C: CURIO.id, F: FIRE.id, P: PLAIN.id, X: CHEST.id },
  });
const thing = (s: RunState, prop: { id: string }): PlacedProp =>
  s.map.props.find((p) => p.prop === prop.id)!;
/** The leader to the left of a prop, looking away from it. */
function beside(prop: { id: string }): RunState {
  const s = runOn(made());
  const { q, r } = thing(s, prop).hex;
  const at = placed(s, 0, hex(q - 1, r));
  return { ...at, party: at.party.map((m, i) => (i === 0 ? { ...m, angle: Math.PI } : m)) };
}
function look(state: RunState, prop: { id: string }): { state: RunState; events: RunEvent[] } {
  const result = applyRunCommand(content, state, { type: "lookAt", prop: thing(state, prop).id });
  if (!result.ok) throw new Error(`refused: ${result.error}`);
  return result;
}
function refusal(state: RunState, prop: string): string {
  const result = applyRunCommand(content, state, { type: "lookAt", prop });
  if (result.ok) throw new Error("not refused");
  return result.error;
}

describe("the player's character looks at things", () => {
  it("turns to the thing and plays what companions do with it", () => {
    const { state, events } = look(beside(BOOKS), BOOKS);
    expect(state.party[0]?.angle).toBeCloseTo(0);
    expect(events).toEqual([
      {
        type: "lookedAt",
        prop: thing(state, BOOKS).id,
        action: interestOf(BOOKS)?.action,
        line: (BOOKS.lines ?? [BOOKS.description])[0],
      },
    ]);
    expect(isLooking(state)).toBe(true);
    expect(isLooking(play(state, interactSeconds + 0.1).state)).toBe(false);
  });

  it("looks over what is not to be handled until it walks on", () => {
    const { state, events } = look(beside(CURIO), CURIO);
    expect(events[0]).toMatchObject({ action: null });
    const later = play(state, 30).state;
    expect(idleOf(later, 0)).toBe(interestOf(CURIO)?.look);
    const off = play(later, 0.1, { move: { x: -1, y: 0 } }).state;
    expect(idleOf(off, 0)).toBeNull();
    expect(isLooking(off)).toBe(false);
  });

  it("warms its hands beside a fire until it walks on, but not in it", () => {
    const { state } = look(beside(FIRE), FIRE);
    expect(index.idles.get(idleOf(state, 0) ?? "")?.warmth).toBe(true);
    const goal = hexOf(state, 0);
    const off = play(state, 0.3, { goTo: hex(goal.q - 1, goal.r) }).state;
    expect(idleOf(off, 0)).toBeNull();

    const inIt = placed(state, 0, thing(state, FIRE).hex);
    expect(refusal(inIt, thing(state, FIRE).id)).toMatch(/too hot to stand in/);
  });

  it("is told something else each time, and then from the start", () => {
    const lines = BOOKS.lines!;
    expect(lines.length).toBeGreaterThan(1);
    let state = beside(BOOKS);
    const told = [...lines, lines[0]].map(() => {
      const next = look(state, BOOKS);
      state = next.state;
      return (next.events[0] as { line: string }).line;
    });
    expect(told).toEqual([...lines, lines[0]]);
  });

  it("gets nothing for it, and no dice are rolled", () => {
    const before = deepFreeze(beside(CURIO));
    const { state } = look(before, CURIO);
    const { party, roam, looked, goal, ...rest } = state;
    expect(rest).toEqual(
      Object.fromEntries(Object.keys(rest).map((k) => [k, before[k as keyof RunState]])),
    );
    expect(party.map(({ angle: _, ...m }) => m)).toEqual(
      before.party.map(({ angle: _, ...m }) => m),
    );
    expect([roam[1], goal]).toEqual([before.roam[1], null]);
    expect(looked).toEqual({ [thing(state, CURIO).id]: 1 });
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  });

  it("stops where it is to look", () => {
    const state = play(beside(BOOKS), 0.02, { goTo: thing(beside(BOOKS), PLAIN).hex }).state;
    expect(state.goal).not.toBeNull();
    expect(look(state, BOOKS).state.goal).toBeNull();
  });

  it("must stand beside it, out of a fight, and there must be something to see", () => {
    const s = beside(BOOKS);
    const id = (p: { id: string }) => thing(s, p).id;
    expect(refusal(s, id(CURIO))).toBe(`Walk up to the ${CURIO.name} first.`);
    expect(refusal(beside(PLAIN), id(PLAIN))).toBe(`There is nothing to see at the ${PLAIN.name}.`);
    expect(refusal(beside(CHEST), id(CHEST))).toBe(`There is nothing to see at the ${CHEST.name}.`);
    expect(refusal(s, "nowhere")).toBe("There is no such thing here.");
    expect(refusal({ ...s, fight: {} as RunState["fight"] }, id(BOOKS))).toBe(
      "You can't look around during a fight.",
    );
  });

  it("walks to the nearest free place beside a thing", () => {
    const s = runOn(made());
    const curio = thing(s, CURIO);
    const to = besideProp(content, s, curio)!;
    expect(hexNeighbors(curio.hex)).toContainEqual(to);
    const there = play(s, 6, (now) => (now.time === 0 ? { goTo: to } : {})).state;
    expect(there.goal).toBeNull();
    expect(inReach(content, there, curio)).toBe(true);
    expect(there.party[0]?.pos).toEqual(hexToWorld(to));
  });

  it("every prop with an interest or a fire can be looked at, unless it is a chest", () => {
    for (const p of content.props) {
      const what = lookFor(content, { id: "x", prop: p.id, hex: hex(0, 0) });
      expect(what, p.id).toBe(
        p.chest ? null : p.warm ? "warm" : p.interests?.length ? "look" : null,
      );
    }
  });
});
