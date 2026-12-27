/**
 * What is written over the scene, always facing the player and never hidden
 * by a wall: health bars, names, speech, numbers. A plain 2D canvas on top of
 * the 3D one. Drawings are queued during a frame, each on a level, and all
 * drawn at its end, when every figure has its place.
 */
import type { Point } from "../layout.ts";

export const HUD_FONT = "'Alegreya Sans', system-ui, sans-serif";

export interface HudInk {
  size: number;
  color: number;
  weight?: number;
  alpha?: number;
  /** Width of a black outline round the letters. */
  halo?: number;
}

export interface HudPen {
  text(text: string, at: Point, ink: HudInk): void;
  /**
   * A plate with text in it, its bottom edge centred on `at`. Lines longer
   * than `wrap` pixels are broken. Returns its place.
   */
  plate(
    text: string,
    at: Point,
    ink: HudInk,
    box: {
      fill: number;
      edge: number;
      alpha?: number;
      pad?: number;
      wrap?: number;
      tail?: boolean;
    },
  ): PlateRect;
  /**
   * Several plates at once (speech bubbles) that push each other apart: a
   * plate that would overlap one nearer its anchor moves up above it, so
   * all of them stay readable. Its tail still points at its own anchor.
   * They also keep clear of what is `taken`, such as health bars and rising words, and below `top`.
   */
  plates(items: readonly PlateItem[], taken?: readonly PlateRect[], top?: number): void;
  bar(at: Point, width: number, height: number, share: number, color: number): void;
  dot(at: Point, radius: number, color: number, edge?: number): void;
  /** The dark plate of a small symbol: `pointed` downwards for what hurts, else round. */
  badge(at: Point, radius: number, form: "round" | "pointed", edge: number): void;
  /** A symbol drawn on a square of 48, this many pixels wide, its middle at `at`. */
  shape(path: Path2D, at: Point, width: number, color: number): void;
  star(at: Point, radius: number, color: number): void;
  cross(at: Point, radius: number, width: number, color: number, alpha?: number): void;
}

export interface PlateBox {
  fill: number;
  edge: number;
  alpha?: number;
  pad?: number;
  wrap?: number;
  tail?: boolean;
}

export interface PlateItem {
  /** Whose it is: a plate that has to move up or down then glides there. */
  key: string;
  text: string;
  at: Point;
  ink: HudInk;
  box: PlateBox;
}

/** A plate's place: centre x, bottom y, size. */
export interface PlateRect {
  x: number;
  bottom: number;
  w: number;
  h: number;
}

/** Whether two plates lie over each other, or nearer than `gap`. */
const over = (p: PlateRect, r: PlateRect, gap = 0): boolean =>
  Math.abs(p.x - r.x) * 2 < p.w + r.w + gap * 2 &&
  r.bottom > p.bottom - p.h - gap &&
  r.bottom - r.h < p.bottom + gap;

/**
 * Moves rects up until none overlaps another, keeping each as low (near its
 * anchor) as it can. The lowest anchors keep their place first. What is
 * `taken` never moves: the rects keep clear of that too. Pure.
 */
export function separate(
  rects: readonly PlateRect[],
  gap = 4,
  taken: readonly PlateRect[] = [],
): PlateRect[] {
  const order = rects.map((r, i) => i).sort((a, b) => rects[b]!.bottom - rects[a]!.bottom || a - b);
  const placed: PlateRect[] = [...taken];
  const out: PlateRect[] = rects.map((r) => ({ ...r }));
  for (const i of order) {
    const r = out[i]!;
    for (let tries = 0; tries < rects.length + taken.length + 1; tries++) {
      const hit = placed.find((p) => over(p, r, gap));
      if (!hit) break;
      r.bottom = hit.bottom - hit.h - gap;
    }
    placed.push(r);
  }
  return out;
}

/** A plate is out of the way in a few times this many milliseconds, and back without hurry. */
const AWAY = 30;
const BACK = 270;

export interface Hud {
  readonly canvas: HTMLCanvasElement;
  resize(width: number, height: number): void;
  /** Draws at the end of this frame, over lower levels. */
  add(level: number, draw: (pen: HudPen) => void): void;
  render(): void;
}

const css = (color: number, alpha = 1): string =>
  `rgba(${(color >> 16) & 255}, ${(color >> 8) & 255}, ${color & 255}, ${alpha})`;

export function createHud(): Hud {
  const canvas = document.createElement("canvas");
  canvas.className = "arena-hud";
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  let queue: Array<{ level: number; draw: (pen: HudPen) => void }> = [];
  let width = 0;
  let height = 0;
  let ratio = 1;
  let drawn = false;
  /** How far each plate is lifted off its anchor now, by key. */
  let lifts = new Map<string, number>();
  let liftedAt = 0;

  function font(ink: HudInk): void {
    ctx.font = `${ink.weight ?? 700} ${ink.size.toFixed(1)}px ${HUD_FONT}`;
  }
  function wrapLines(text: string, wrap: number): string[] {
    const lines: string[] = [];
    let line = "";
    for (const word of text.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > wrap) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  }

  const pen: HudPen = {
    text(text, at, ink) {
      font(ink);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.globalAlpha = ink.alpha ?? 1;
      if (ink.halo) {
        ctx.lineJoin = "round";
        ctx.lineWidth = ink.halo;
        ctx.strokeStyle = "rgba(0, 0, 0, 0.9)";
        ctx.strokeText(text, at.x, at.y);
      }
      ctx.fillStyle = css(ink.color);
      ctx.fillText(text, at.x, at.y);
      ctx.globalAlpha = 1;
    },
    plate(text, at, ink, box) {
      font(ink);
      const pad = box.pad ?? 5;
      const lines = box.wrap ? wrapLines(text, box.wrap) : [text];
      const lineHeight = ink.size * 1.25;
      const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + pad * 2.6;
      const h = lines.length * lineHeight + pad * 1.4;
      const x = Math.min(Math.max(at.x, w / 2 + 2), Math.max(w / 2 + 2, width - w / 2 - 2));
      const top = at.y - h;
      ctx.globalAlpha = box.alpha ?? 0.95;
      ctx.beginPath();
      ctx.roundRect(x - w / 2, top, w, h, Math.min(8, h / 3));
      ctx.fillStyle = css(box.fill);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = css(box.edge);
      ctx.stroke();
      if (box.tail) {
        ctx.beginPath();
        ctx.moveTo(at.x - 6, at.y - 1);
        ctx.lineTo(at.x + 6, at.y - 1);
        ctx.lineTo(at.x, at.y + 8);
        ctx.fill();
        ctx.fillStyle = css(box.fill);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = css(ink.color);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      lines.forEach((line, i) =>
        ctx.fillText(line, x, top + pad * 0.7 + lineHeight * (i + 0.5) + ink.size * 0.05),
      );
      return { x, bottom: at.y, w, h };
    },
    plates(items, taken = [], top = 0) {
      const sized = items.map((item) => {
        font(item.ink);
        const pad = item.box.pad ?? 5;
        const lines = item.box.wrap ? wrapLines(item.text, item.box.wrap) : [item.text];
        const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + pad * 2.6;
        const h = lines.length * item.ink.size * 1.25 + pad * 1.4;
        // As `plate` keeps it inside the picture.
        const x = Math.min(Math.max(item.at.x, w / 2 + 2), Math.max(w / 2 + 2, width - w / 2 - 2));
        return { x, bottom: item.at.y, w, h };
      });
      const moved = separate(sized, 4, taken);
      const before = lifts;
      const now = performance.now();
      const passed = Math.min(now - liftedAt, 100);
      liftedAt = now;
      lifts = new Map();
      items.forEach((item, i) => {
        const r = moved[i] as PlateRect;
        const goal = sized[i]!.bottom - Math.max(r.bottom, r.h + 2 + top);
        const was = before.get(item.key) ?? goal;
        const step = (slowness: number): number =>
          was + (goal - was) * (1 - Math.exp(-passed / slowness));
        const slow = step(BACK);
        // Down again past something in between: quickly, not resting on it.
        const amid = { ...r, bottom: item.at.y - slow };
        const lifted = goal > was || taken.some((p) => over(p, amid)) ? step(AWAY) : slow;
        lifts.set(item.key, lifted);
        const bottom = item.at.y - lifted;
        if (lifted > 1 && item.box.tail) {
          // A thin stalk from the lifted plate down to its speaker.
          ctx.globalAlpha = 0.7;
          ctx.strokeStyle = css(item.box.edge);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(item.at.x, bottom);
          ctx.lineTo(item.at.x, item.at.y);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        pen.plate(item.text, { x: item.at.x, y: bottom }, item.ink, item.box);
      });
    },
    bar(at, w, h, share, color) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.8)";
      ctx.fillRect(at.x - w / 2 - 1, at.y - 1, w + 2, h + 2);
      const s = Math.max(0, Math.min(1, share));
      if (s <= 0) return;
      ctx.fillStyle = css(color);
      ctx.fillRect(at.x - w / 2, at.y, w * s, h);
      ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
      ctx.fillRect(at.x - w / 2, at.y, w * s, Math.max(1, h * 0.35));
    },
    dot(at, radius, color, edge = 0x000000) {
      ctx.beginPath();
      ctx.arc(at.x, at.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = css(color);
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = css(edge);
      ctx.stroke();
    },
    badge(at, r, form, edge) {
      ctx.beginPath();
      if (form === "round") ctx.arc(at.x, at.y, r, 0, Math.PI * 2);
      else {
        ctx.moveTo(at.x - r, at.y - r);
        ctx.lineTo(at.x + r, at.y - r);
        ctx.lineTo(at.x + r, at.y + r * 0.55);
        ctx.lineTo(at.x, at.y + r * 1.3);
        ctx.lineTo(at.x - r, at.y + r * 0.55);
        ctx.closePath();
      }
      ctx.lineJoin = "round";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(0, 0, 0, 0.85)";
      ctx.stroke();
      ctx.fillStyle = "#17131c";
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = css(edge);
      ctx.stroke();
    },
    shape(path, at, w, color) {
      ctx.save();
      ctx.translate(at.x - w / 2, at.y - w / 2);
      ctx.scale(w / 48, w / 48);
      ctx.fillStyle = css(color);
      ctx.fill(path, "evenodd");
      ctx.restore();
    },
    star(at, radius, color) {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? radius * 0.45 : radius;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        ctx.lineTo(at.x + Math.cos(a) * r, at.y + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = css(color);
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(0, 0, 0, 0.85)";
      ctx.stroke();
    },
    cross(at, r, w, color, alpha = 1) {
      ctx.beginPath();
      ctx.moveTo(at.x - r, at.y - r);
      ctx.lineTo(at.x + r, at.y + r);
      ctx.moveTo(at.x + r, at.y - r);
      ctx.lineTo(at.x - r, at.y + r);
      ctx.lineWidth = w;
      ctx.strokeStyle = css(color, alpha);
      ctx.stroke();
    },
  };

  return {
    canvas,
    resize(w, h) {
      width = w;
      height = h;
      ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    },
    add(level, draw) {
      queue.push({ level, draw });
    },
    render() {
      const batch = queue;
      queue = [];
      if (batch.length === 0 && !drawn) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      batch.sort((a, b) => a.level - b.level);
      for (const { draw } of batch) draw(pen);
      drawn = batch.length > 0;
    },
  };
}
