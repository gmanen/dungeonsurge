/**
 * The auto-map in a corner (GDD 6.6): every hex the party has explored, a
 * dot each, brighter where it sees now, and the party. A 2D canvas, redrawn
 * when the explored set or the leader's hex changes.
 */
import { hexFromKey, worldToHex, type HexKey, type RunState } from "@dungeonsurge/core";
import { hexToPixel } from "../layout.ts";
import { groundToScreen } from "../scene/iso.ts";

const SIZE = 150;

export interface Minimap {
  element: HTMLElement;
  /** `unnoticed`: floor that nobody knows to be more than wall. */
  draw(
    state: RunState,
    explored: ReadonlySet<HexKey>,
    visible: ReadonlySet<HexKey>,
    unnoticed: ReadonlySet<HexKey>,
  ): void;
}

export function createMinimap(floor: ReadonlySet<HexKey>): Minimap {
  const canvas = document.createElement("canvas");
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = SIZE * ratio;
  canvas.height = SIZE * ratio;
  canvas.style.width = `${SIZE}px`;
  canvas.style.height = `${SIZE}px`;
  canvas.className = "run-minimap-canvas";
  canvas.setAttribute("aria-label", "Map of the explored dungeon");
  canvas.setAttribute("role", "img");
  const element = document.createElement("div");
  element.className = "run-minimap";
  element.setAttribute("data-run-minimap", "");
  element.append(canvas);
  let shown = "";

  return {
    element,
    draw(state, explored, visible, unnoticed) {
      const leader = state.party[0];
      const at = leader ? worldToHex(leader.pos) : null;
      const key = `${explored.size}|${visible.size}|${unnoticed.size}|${at ? `${at.q},${at.r}` : ""}`;
      if (key === shown) return;
      shown = key;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const points: Array<{ x: number; y: number; on: boolean }> = [];
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const k of explored) {
        if (!floor.has(k) || unnoticed.has(k)) continue;
        const p = groundToScreen(hexToPixel(hexFromKey(k), 1));
        points.push({ ...p, on: visible.has(k) });
        minX = Math.min(minX, p.x);
        minY = Math.min(minY, p.y);
        maxX = Math.max(maxX, p.x);
        maxY = Math.max(maxY, p.y);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, SIZE, SIZE);
      if (points.length === 0) return;
      const span = Math.max(maxX - minX, maxY - minY, 12);
      const scale = (SIZE - 12) / span;
      const ox = 6 + (SIZE - 12 - (maxX - minX) * scale) / 2 - minX * scale;
      const oy = 6 + (SIZE - 12 - (maxY - minY) * scale) / 2 - minY * scale;
      const dot = Math.max(1.5, scale * 1.05);
      for (const p of points) {
        ctx.fillStyle = p.on ? "#c9b48c" : "#5d4c3c";
        ctx.fillRect(p.x * scale + ox - dot / 2, p.y * scale + oy - dot / 2, dot, dot);
      }
      if (at) {
        const p = groundToScreen(hexToPixel(at, 1));
        ctx.fillStyle = "#e0a050";
        ctx.beginPath();
        ctx.arc(p.x * scale + ox, p.y * scale + oy, Math.max(3, dot), 0, Math.PI * 2);
        ctx.fill();
      }
    },
  };
}
