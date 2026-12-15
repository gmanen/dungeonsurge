/** A small SVG picture of an encounter's arena: walls, where the party starts, where the monsters stand. */
import type { Encounter } from "@dungeonsurge/content";
import { hex, hexKey, hexesWithin } from "@dungeonsurge/core";
import { hexCorners, hexToPixel } from "../layout.ts";

const SVG = "http://www.w3.org/2000/svg";

function svg(tag: string, attrs: Record<string, string | number>): SVGElement {
  const el = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
  return el;
}

/**
 * `hexSize` is the size of a hex in pixels; with `maxWidth` the hexes shrink
 * so that a large arena is no wider than that.
 */
export function miniMap(encounter: Encounter, hexSize = 6.5, maxWidth?: number): SVGElement {
  const radius = encounter.arenaRadius;
  const across = Math.sqrt(3) * (2 * radius + 1);
  const size = maxWidth === undefined ? hexSize : Math.min(hexSize, (maxWidth - 4) / across);
  const width = across * size + 4;
  const height = size * (3 * radius + 2) + 4;
  const root = svg("svg", {
    class: "mini-map",
    width: Math.ceil(width),
    height: Math.ceil(height),
    viewBox: `${-width / 2} ${-height / 2} ${width} ${height}`,
    role: "img",
    "aria-label": `Map of ${encounter.name}`,
  });

  const walls = new Set(encounter.blocked.map(hexKey));
  for (const h of hexesWithin(hex(0, 0), radius)) {
    const { x, y } = hexToPixel(h, size);
    root.appendChild(
      svg("polygon", {
        points: hexCorners(x, y, size - 0.6).join(" "),
        class: walls.has(hexKey(h)) ? "mini-wall" : "mini-floor",
      }),
    );
  }
  for (const start of encounter.playerStarts) {
    const { x, y } = hexToPixel(start, size);
    root.appendChild(svg("circle", { cx: x, cy: y, r: size * 0.55, class: "mini-player" }));
  }
  for (const monster of encounter.monsters) {
    const { x, y } = hexToPixel(monster.position, size);
    const half = size * 0.5;
    root.appendChild(
      svg("rect", {
        x: x - half,
        y: y - half,
        width: half * 2,
        height: half * 2,
        rx: 1,
        class: monster.elite ? "mini-monster mini-elite" : "mini-monster",
      }),
    );
  }
  return root;
}
