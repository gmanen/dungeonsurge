/**
 * Doors that a puzzle opens (puzzles.json): things to touch in the right order, fires on one chain, dials whose signs
 * are carved in stones near by. The generator draws the pieces and the answer (map/secrets.ts); nobody has to solve one
 * to get through a dungeon.
 */
import { indexContent, type Content, type Prop, type PuzzleRule } from "@dungeonsurge/content";
import { open } from "./secrets.ts";
import { capitalise, patchProp, type Ctx } from "./shared.ts";
import type { PlacedProp, RunPuzzle, RunState } from "./types.ts";

const WHICH = ["first", "second", "third", "fourth"];

/** The puzzle a prop is a part of: its door, a piece or a clue. */
export function puzzleOf(state: RunState, prop: string): RunPuzzle | undefined {
  return state.puzzles.find((p) => p.door === prop || p.pieces.includes(prop));
}

const rules = <K extends PuzzleRule["kind"]>(content: Content, p: RunPuzzle, kind: K) => {
  const rule = indexContent(content).puzzles.get(p.puzzle)?.rule;
  return rule?.kind === kind ? (rule as Extract<PuzzleRule, { kind: K }>) : undefined;
};

/** What a piece of an order puzzle is, whether it has been touched or not. */
const pieceAt = (content: Content, state: RunState, p: RunPuzzle, i: number) => {
  const prop = state.map.props.find((x) => x.id === p.pieces[i])?.prop;
  return rules(content, p, "order")?.pieces.find((x) => x.prop === prop || x.lit === prop);
};

/** Whether a piece has nothing more to do: its door is open, or it has been touched in its turn. */
export function isSpent(content: Content, state: RunState, prop: string): boolean {
  const p = puzzleOf(state, prop);
  if (!p) return true;
  return p.solved || (!!rules(content, p, "order") && p.at.includes(p.pieces.indexOf(prop)));
}

/** What the player reads at the door: what there is to do. */
export function riddle(content: Content, state: RunState, p: RunPuzzle): string {
  const { text = "" } = indexContent(content).puzzles.get(p.puzzle) ?? {};
  const hints = p.answer.map((i) => pieceAt(content, state, p, i)?.hint ?? "");
  return text.replaceAll("{order}", hints.join(", then "));
}

/** The dials of a door: the sign each shows, and the right one where the party has read it. None on other doors. */
export function dialsOf(
  content: Content,
  state: RunState,
  p: RunPuzzle,
): Array<{ which: string; sign: string; carved: string | null }> {
  const puzzle = rules(content, p, "dials");
  if (!puzzle) return [];
  return p.at.map((sign, i) => {
    const read = state.map.props.find((x) => x.id === p.pieces[i])?.used;
    return {
      which: WHICH[i] ?? "",
      sign: puzzle.signs[sign] ?? "",
      carved: read ? (puzzle.signs[p.answer[i] ?? 0] ?? "") : null,
    };
  });
}

function change(ctx: Ctx, p: RunPuzzle, at: number[]): RunPuzzle {
  const next = { ...p, at };
  ctx.s.puzzles = ctx.s.puzzles.map((x) => (x.door === p.door ? next : x));
  return next;
}

/** The door gives way. */
function solve(ctx: Ctx, p: RunPuzzle): void {
  const placed = ctx.s.map.props.find((x) => x.id === p.door);
  const door = indexContent(ctx.content).props.get(placed?.prop ?? "")?.door;
  if (!placed || !door) return;
  ctx.s.puzzles = ctx.s.puzzles.map((x) => (x.door === p.door ? { ...x, solved: true } : x));
  open(ctx, placed, door);
}

/** The leader uses a part of a puzzle, standing next to it. Returns why not, if there is nothing to be done. */
export function touch(ctx: Ctx, placed: PlacedProp, prop: Prop): string | null {
  const { content } = ctx;
  const p = puzzleOf(ctx.s, placed.id);
  if (!p) return `There is nothing to do with the ${prop.name}.`;
  if (p.door === placed.id) return "It has no handle. Read what it says first.";
  const i = p.pieces.indexOf(placed.id);
  const tell = (line: string, back = false) =>
    ctx.events.push({ type: "puzzleTouched", prop: placed.id, line, back });

  const dials = rules(content, p, "dials");
  if (dials) {
    patchProp(ctx, placed.id, { used: true });
    tell(
      dials.lines.clue
        .replaceAll("{which}", WHICH[i] ?? "")
        .replaceAll("{sign}", dials.signs[p.answer[i] ?? 0] ?? ""),
    );
    return null;
  }
  if (p.solved) return "There is nothing more to do here.";

  const order = rules(content, p, "order");
  if (order) {
    if (p.at.includes(i)) return `${capitalise(`the ${prop.name}`)} is awake already.`;
    if (p.answer[p.at.length] !== i) {
      for (const k of p.at) {
        const piece = pieceAt(content, ctx.s, p, k);
        if (piece) patchProp(ctx, p.pieces[k] as string, { prop: piece.prop });
      }
      change(ctx, p, []);
      tell(order.lines.wrong, true);
      return null;
    }
    patchProp(ctx, placed.id, { prop: pieceAt(content, ctx.s, p, i)?.lit ?? placed.prop });
    const next = change(ctx, p, [...p.at, i]);
    tell(order.lines.right);
    if (next.at.length === p.answer.length) solve(ctx, next);
    return null;
  }

  const lights = rules(content, p, "lights");
  if (!lights) return "There is nothing to do here.";
  const next = change(ctx, p, turned(p.at, i));
  next.at.forEach((lit, k) => {
    if (lit !== p.at[k])
      patchProp(ctx, p.pieces[k] as string, { prop: lit ? lights.piece.lit : lights.piece.prop });
  });
  tell(lights.lines.touched);
  if (next.at.every(Boolean)) solve(ctx, next);
  return null;
}

/** A row of fires after somebody touched one: it and those next to it have turned. */
export const turned = (row: readonly number[], i: number): number[] =>
  row.map((lit, k) => (Math.abs(k - i) <= 1 ? 1 - lit : lit));

/** Turns a dial of a door to its next sign; with the last one right the door opens. Returns why not, if it can't be. */
export function turnDial(ctx: Ctx, placed: PlacedProp, dial: number): string | null {
  const p = ctx.s.puzzles.find((x) => x.door === placed.id);
  const puzzle = p && rules(ctx.content, p, "dials");
  if (!p || !puzzle) return "There is nothing to turn here.";
  if (p.solved) return "The door is open already.";
  if (p.at[dial] === undefined) return "There is no such dial.";
  const next = change(
    ctx,
    p,
    p.at.map((sign, i) => (i === dial ? (sign + 1) % puzzle.signs.length : sign)),
  );
  if (next.at.every((sign, i) => sign === p.answer[i])) solve(ctx, next);
  return null;
}
