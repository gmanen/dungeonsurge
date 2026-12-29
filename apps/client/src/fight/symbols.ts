/**
 * The drawn symbol of a move, for its slot. It says what kind of move it is
 * (a sweep, a rush, a bolt), read from the move itself: a new skill has its
 * symbol without anybody drawing one.
 */
import {
  indexContent,
  masteredMoves,
  type Content,
  type MoveData,
  type Skill,
} from "@dungeonsurge/content";

export type MoveSymbol =
  | "shield"
  | "heal"
  | "boon"
  | "rush"
  | "arrow"
  | "bolt"
  | "throw"
  | "sweep"
  | "smash"
  | "ring"
  | "fall"
  | "thrust"
  | "parry"
  | "wall"
  | "mark"
  | "dodge"
  | "sprint"
  | "always";

/** An arc this many degrees wide is for a crowd. */
const WIDE = 150;

export function symbolOf(move: MoveData): MoveSymbol {
  if (move.parry) return "parry";
  if (move.brace) return "shield";
  if (move.heals !== undefined) return "heal";
  if (move.side === "allies") return "boon";
  if (move.shape.type === "spot") return "fall";
  if (move.shot === "thrown") return "throw";
  if (move.shot) return move.shot === "magic" ? "bolt" : "arrow";
  switch (move.shape.type) {
    case "dash":
      return "rush";
    case "arc":
      if (move.behind) return "thrust";
      return move.heavy && move.shape.degrees < WIDE ? "smash" : "sweep";
    case "wall":
      return "wall";
    case "circle":
      return "ring";
    case "line":
      return "thrust";
    case "single":
      return "mark";
  }
}

/** The symbol of a skill in a tree or a list: its move's, that of the attack it masters, or one for what is always at work. */
export function skillSymbol(skill: Skill, content: Content): MoveSymbol {
  const weapon = indexContent(content).weapons.get(skill.weapon ?? "");
  const [rule] = skill.mastery ?? [];
  const [attack] = weapon && rule ? masteredMoves(content, weapon, rule.of) : [];
  const move = skill.move ?? content.combat.moves.find((m) => m.id === attack);
  return move ? symbolOf(move) : "always";
}

/** Filled shapes with pointed ends, on a square of 48. */
const DRAWINGS: Record<MoveSymbol, readonly string[]> = {
  shield: ["M24 5L40 10C41 25 36 36 24 43C12 36 7 25 8 10ZM24 10L13 13.5C13 24 16.5 31.5 24 37Z"],
  heal: [
    "M24 7C31 17 36 23 36 30C36 37 31 41 24 41C17 41 12 37 12 30C12 23 17 17 24 7ZM22 21V27H16V31H22V37H26V31H32V27H26V21Z",
  ],
  boon: [
    "M24 4C25.5 14 28 17 37 19C28 21 25.5 24 24 34C22.5 24 20 21 11 19C20 17 22.5 14 24 4Z",
    "M8 31C14 39 34 39 40 31C36 44 12 44 8 31Z",
  ],
  rush: ["M20 9L43 24L20 39L27 24Z", "M4 16L19 17.5L4 19ZM8 23L22 24L8 25ZM4 29L19 30.5L4 32Z"],
  arrow: ["M42 6L38 21L34.5 17L14 37.5L10.5 34L31 13.5L27 10Z", "M12 31L4 33L7 36L6 44L14 37.5Z"],
  bolt: [
    "M35 4C44 5 45 14 39 19C33 24 28 20 28 15C28 9 30 5 35 4Z",
    "M27 18C22 25 13 32 3 38C10 28 17 20 25 14ZM32 23C28 31 21 38 12 44C18 36 24 29 29 22Z",
  ],
  throw: [
    "M27 7L38 6L45 14L43 25L33 30L23 26L20 15ZM28 11L25 16L33 18L39 10Z",
    "M19 24L23 29L4 43ZM15 19L17 22L3 31ZM27 31L31 33L16 45Z",
  ],
  sweep: ["M5 30C10 13 27 4 44 10C32 11 23 17 19 26C16 33 18 39 22 44C12 42 5 38 5 30Z"],
  smash: [
    "M29 3L35 6L29 28L24 37L21 27Z",
    "M24 37L36 32L43 34L34 38L45 44L30 42L24 46L19 42L4 44L14 38L6 33L15 33Z",
  ],
  ring: [
    "M24 9C37 9 45 16 45 24C45 33 36 39 24 39C12 39 3 33 3 24C3 16 11 9 24 9ZM24 14C15 14 8 18 8 24C8 30 15 35 25 35C34 35 41 30 41 24C41 18 34 14 24 14Z",
    "M24 18L26.5 22.5L32 24L26.5 25.5L24 30L21.5 25.5L16 24L21.5 22.5Z",
  ],
  fall: [
    "M38 3C33 12 31 17 30 23C28 30 22 33 17 31C12 29 11 23 15 19C20 14 29 10 38 3Z",
    "M4 38C14 32 34 32 44 38C34 45 14 45 4 38ZM11 38C18 41 30 41 37 38C30 35 18 35 11 38Z",
  ],
  thrust: ["M44 4L30 25L25.5 22.5L23 18Z", "M22 20L28 26L17 34L14 31ZM13 32L16 35L8 43L5 40Z"],
  // Two blades crossed.
  parry: [
    "M7 4L15 8L38 34L34 38L10 13ZM30 41L41 30L44 33L38.5 35.5L43 41L41 43L35.5 38.5L33 44Z",
    "M41 4L33 8L25.5 16.5L29.5 21L38 13ZM18.5 24.5L10 34L14 38L22.5 29ZM18 41L7 30L4 33L9.5 35.5L5 41L7 43L12.5 38.5L15 44Z",
  ],
  // Three flames side by side on one strip.
  wall: [
    "M24 4C31 14 33 20 32 27C31 33 28 35 24 35C20 35 17 33 16 27C15 20 19 14 24 4Z",
    "M10 14C15 21 15.5 25 15 29C14.5 33 12.5 35 9.5 35C6 35 4 32 4 28C4 23 7 20 10 14ZM38 14C41 20 44 23 44 28C44 32 42 35 38.5 35C35.5 35 33.5 33 33 29C32.5 25 33 21 38 14Z",
    "M4 39C16 37 32 37 44 39C32 43 16 43 4 39Z",
  ],
  mark: [
    "M24 13C33 13 40 18 45 24C40 30 33 35 24 35C15 35 8 30 3 24C8 18 15 13 24 13ZM24 17C17 17 12 20 8.5 24C12 28 17 31 24 31C31 31 36 28 39.5 24C36 20 31 17 24 17Z",
    "M24 18.5A5.5 5.5 0 1 0 24 29.5A5.5 5.5 0 1 0 24 18.5Z",
  ],
  dodge: [
    "M6 34C9 18 22 10 34 14L32 6L45 17L32 28L33.5 20C23 17 13 23 6 34Z",
    "M12 40C18 35 25 33 33 34C26 36 20 38 12 40Z",
  ],
  sprint: ["M10 8L27 24L10 40L16 24Z", "M25 8L42 24L25 40L31 24Z"],
  always: [
    "M24 5C29 13 35 18 43 22L41 28C34 25 28 21 24 15C20 21 14 25 7 28L5 22C13 18 19 13 24 5Z",
    "M24 23C28 29 33 33 40 36L38 41C32 39 27 36 24 32C21 36 16 39 10 41L8 36C15 33 20 29 24 23Z",
  ],
};

const SVG = "http://www.w3.org/2000/svg";

/** Shapes on a square of 48; `turn`: degrees, for what is drawn standing and shown aslant. */
export interface Shapes {
  readonly paths: readonly string[];
  readonly turn?: number;
}

export const drawSymbol = (symbol: MoveSymbol): SVGSVGElement =>
  drawShapes({ paths: DRAWINGS[symbol] });

export function drawShapes({ paths, turn }: Shapes): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 48 48");
  svg.setAttribute("class", "move-symbol");
  svg.setAttribute("aria-hidden", "true");
  // What is turned may stand out a little.
  svg.setAttribute("overflow", "visible");
  for (const d of paths) {
    const shape = document.createElementNS(SVG, "path");
    shape.setAttribute("d", d);
    shape.setAttribute("fill-rule", "evenodd");
    if (turn) shape.setAttribute("transform", `rotate(${turn} 24 24)`);
    svg.append(shape);
  }
  return svg;
}
