/**
 * A text picture of a generated dungeon, for eyeballing the generator:
 * `pnpm --filter @dungeonsurge/core exec tsx test/map/ascii.ts [seed] [territory]`.
 *
 * Each hex is two characters wide and odd rows are shifted half a hex, so the
 * picture keeps the pointy-top grid's shape. `#` wall, `.` room floor, `:`
 * corridor, `@` start, a prop its glyph from props.json, an
 * upper-case letter a monster (its id's first letter), digits room ids at the
 * rooms' middles when free.
 */
import type { Content } from "@dungeonsurge/content";
import { cellOfHex } from "../../src/map/cells.ts";
import {
  corridorHexes,
  generateDungeon,
  mapBounds,
  wallHexes,
  createRng,
  hexFromKey,
  type DungeonMap,
  type MonsterGroup,
} from "../../src/index.ts";

export function asciiMap(
  content: Content,
  map: DungeonMap,
  groups: readonly MonsterGroup[] = [],
): string {
  const glyph = new Map(content.props.map((p) => [p.id, p.glyph]));
  const b = mapBounds(map);
  const marks = new Map<number, string>();
  for (const key of wallHexes(map)) marks.set(cellOfHex(hexFromKey(key)), "#");
  for (const key of map.floor) marks.set(cellOfHex(hexFromKey(key)), ".");
  for (const key of corridorHexes(map)) marks.set(cellOfHex(hexFromKey(key)), ":");
  for (const room of Object.values(map.rooms)) {
    marks.set(cellOfHex(room.centre), room.id.slice(1).slice(-1));
  }
  for (const p of map.props) marks.set(cellOfHex(p.hex), glyph.get(p.prop) ?? "?");
  for (const g of groups) {
    for (const m of g.monsters) marks.set(cellOfHex(m.home), (m.monster[0] ?? "?").toUpperCase());
  }
  marks.set(cellOfHex(map.start), "@");
  const lines: string[] = [];
  for (let r = b.minR; r <= b.maxR; r++) {
    let line = "";
    // Column of hex (q, r) is 2q + r: half a hex shift per row.
    const minCol = 2 * b.minQ + b.minR - (b.maxR - b.minR);
    const cols = new Map<number, string>();
    for (let q = b.minQ - (b.maxR - b.minR); q <= b.maxQ + (b.maxR - b.minR); q++) {
      const mark = marks.get(cellOfHex({ q, r }));
      if (mark) cols.set(2 * q + r, mark);
    }
    if (cols.size === 0) continue;
    const maxCol = Math.max(...cols.keys());
    for (let c = minCol; c <= maxCol; c++) line += cols.get(c) ?? " ";
    lines.push(line.replace(/\s+$/, ""));
  }
  // Trim the common left margin.
  const margin = Math.min(
    ...lines.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length),
  );
  return lines.map((l) => l.slice(margin)).join("\n");
}

export function describe(content: Content, seed: number, territory: string): string {
  const { map, groups } = generateDungeon(content, territory, createRng(seed));
  const rooms = Object.values(map.rooms)
    .map(
      (r) =>
        `${r.id} ${r.template}${r.path.main ? ` leg ${r.path.leg}` : ` branch ${r.path.branch}`} -> ${r.links.join(",")}`,
    )
    .join("\n");
  const legs = map.legs.map((l) => `${l.heading} ${l.rooms}`).join(", ");
  return `seed ${seed}: legs ${legs}; end ${map.end}\n${rooms}\n\n${asciiMap(content, map, groups)}`;
}

// Run as a script (the tests' type setup has no Node globals, hence the casts).
const host = globalThis as unknown as {
  process?: { argv: string[] };
  console: { log(text: string): void };
};
const argv = host.process?.argv ?? [];
if (argv[1]?.endsWith("ascii.ts")) {
  const { loadContent } = await import("@dungeonsurge/content");
  host.console.log(describe(loadContent(), Number(argv[2] ?? 1), argv[3] ?? "upper-warrens"));
}
