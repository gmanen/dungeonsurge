/**
 * Flat drawings on the dungeon floor: hex highlights, area warnings, aim
 * lines, rings under figures. A pen collects shapes in ground pixels and
 * turns them into one mesh lying just over the floor, so figures and walls
 * stand in front of them. Shapes are convex; the later ones cover the earlier.
 */
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshBasicMaterial,
  Color,
} from "three";
import type { Point } from "../layout.ts";
import { WORLD_HEX } from "./iso.ts";

export interface Ink {
  color: number;
  alpha?: number;
}

export interface GroundPen {
  readonly mesh: Mesh;
  /** Where the pen's (0, 0) is, in world pixels. */
  moveOrigin(at: Point): void;
  clear(): void;
  /** Fills a convex shape given as a flat list of coordinates. */
  fill(corners: readonly number[], ink: Ink): void;
  /** Its outline, `width` pixels wide, inside the shape's edge. */
  outline(corners: readonly number[], width: number, ink: Ink): void;
  disc(at: Point, radius: number, ink: Ink): void;
  /** A ring or a part of it, from `start` to `end` radians. */
  ring(at: Point, radius: number, width: number, ink: Ink, start?: number, end?: number): void;
  line(a: Point, b: Point, width: number, ink: Ink): void;
  dashes(a: Point, b: Point, width: number, dash: number, ink: Ink): void;
  /** Sends what was drawn to the mesh. Call once a frame after drawing. */
  flush(): void;
  dispose(): void;
}

export function createGroundPen(height: number, order: number): GroundPen {
  let capacity = 3000;
  let positions = new Float32Array(capacity * 3);
  let colors = new Float32Array(capacity * 4);
  let count = 0;
  let dirty = true;
  const geometry = new BufferGeometry();
  const material = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    // All flat: one pass will do.
    forceSinglePass: true,
    toneMapped: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.position.y = height;
  const tone = new Color();

  function attach(): void {
    geometry.dispose();
    const p = new BufferAttribute(positions, 3);
    const c = new BufferAttribute(colors, 4);
    p.setUsage(DynamicDrawUsage);
    c.setUsage(DynamicDrawUsage);
    geometry.setAttribute("position", p);
    geometry.setAttribute("color", c);
  }
  attach();

  function ink(i: Ink): number {
    tone.setHex(i.color);
    return i.alpha ?? 1;
  }
  function vertex(x: number, y: number, alpha: number): void {
    if (count >= capacity) {
      capacity *= 2;
      const p = new Float32Array(capacity * 3);
      const c = new Float32Array(capacity * 4);
      p.set(positions);
      c.set(colors);
      positions = p;
      colors = c;
      attach();
    }
    positions[count * 3] = x / WORLD_HEX;
    positions[count * 3 + 1] = 0;
    positions[count * 3 + 2] = y / WORLD_HEX;
    colors[count * 4] = tone.r;
    colors[count * 4 + 1] = tone.g;
    colors[count * 4 + 2] = tone.b;
    colors[count * 4 + 3] = alpha;
    count++;
  }
  function quad(a: Point, b: Point, c: Point, d: Point, alpha: number): void {
    for (const p of [a, b, c, a, c, d]) vertex(p.x, p.y, alpha);
  }

  const pen: GroundPen = {
    mesh,
    moveOrigin(at) {
      mesh.position.x = at.x / WORLD_HEX;
      mesh.position.z = at.y / WORLD_HEX;
    },
    clear() {
      if (count > 0) dirty = true;
      count = 0;
    },
    fill(corners, i) {
      const alpha = ink(i);
      for (let k = 2; k + 3 < corners.length; k += 2) {
        vertex(corners[0] as number, corners[1] as number, alpha);
        vertex(corners[k] as number, corners[k + 1] as number, alpha);
        vertex(corners[k + 2] as number, corners[k + 3] as number, alpha);
      }
      dirty = true;
    },
    outline(corners, width, i) {
      const alpha = ink(i);
      const n = corners.length / 2;
      let cx = 0;
      let cy = 0;
      for (let k = 0; k < n; k++) {
        cx += (corners[k * 2] as number) / n;
        cy += (corners[k * 2 + 1] as number) / n;
      }
      const outer = (k: number): Point => ({
        x: corners[(k % n) * 2] as number,
        y: corners[(k % n) * 2 + 1] as number,
      });
      const inner = (k: number): Point => {
        const p = outer(k);
        const d = Math.hypot(p.x - cx, p.y - cy);
        const f = d > 0 ? Math.max(0, d - width * 1.15) / d : 0;
        return { x: cx + (p.x - cx) * f, y: cy + (p.y - cy) * f };
      };
      for (let k = 0; k < n; k++) quad(outer(k), outer(k + 1), inner(k + 1), inner(k), alpha);
      dirty = true;
    },
    disc(at, radius, i) {
      const alpha = ink(i);
      for (let k = 0; k < 20; k++) {
        const a = (k / 20) * Math.PI * 2;
        const b = ((k + 1) / 20) * Math.PI * 2;
        vertex(at.x, at.y, alpha);
        vertex(at.x + Math.cos(a) * radius, at.y + Math.sin(a) * radius, alpha);
        vertex(at.x + Math.cos(b) * radius, at.y + Math.sin(b) * radius, alpha);
      }
      dirty = true;
    },
    ring(at, radius, width, i, start = 0, end = Math.PI * 2) {
      const alpha = ink(i);
      const steps = Math.max(2, Math.ceil(((end - start) / (Math.PI * 2)) * 36));
      const point = (k: number, r: number): Point => {
        const a = start + ((end - start) * k) / steps;
        return { x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r };
      };
      const r0 = radius - width / 2;
      const r1 = radius + width / 2;
      for (let k = 0; k < steps; k++)
        quad(point(k, r1), point(k + 1, r1), point(k + 1, r0), point(k, r0), alpha);
      dirty = true;
    },
    line(a, b, width, i) {
      const alpha = ink(i);
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length <= 0) return;
      const nx = (-(b.y - a.y) / length) * (width / 2);
      const ny = ((b.x - a.x) / length) * (width / 2);
      quad(
        { x: a.x + nx, y: a.y + ny },
        { x: b.x + nx, y: b.y + ny },
        { x: b.x - nx, y: b.y - ny },
        { x: a.x - nx, y: a.y - ny },
        alpha,
      );
      dirty = true;
    },
    dashes(a, b, width, dash, i) {
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length <= 0) return;
      const at = (d: number): Point => ({
        x: a.x + ((b.x - a.x) * d) / length,
        y: a.y + ((b.y - a.y) * d) / length,
      });
      for (let d = 0; d < length; d += dash * 2)
        pen.line(at(d), at(Math.min(length, d + dash)), width, i);
    },
    flush() {
      if (!dirty) return;
      dirty = false;
      geometry.setDrawRange(0, count);
      mesh.visible = count > 0;
      (geometry.getAttribute("position") as BufferAttribute).needsUpdate = true;
      (geometry.getAttribute("color") as BufferAttribute).needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
  return pen;
}
