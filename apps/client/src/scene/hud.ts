/**
 * What is written over the scene, always facing the player and never hidden
 * by a wall: health bars, names, speech, numbers. A plain 2D canvas on top of
 * the 3D one. Drawings are queued during a frame, each on a level, and all
 * drawn at its end, when every figure has its place.
 */
import type { Point } from "../layout.ts";

export const HUD_FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";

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
   * than `wrap` pixels are broken. Returns the y of its top edge.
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
  ): number;
  bar(at: Point, width: number, height: number, share: number, color: number): void;
  dot(at: Point, radius: number, color: number, edge?: number): void;
  star(at: Point, radius: number, color: number): void;
  cross(at: Point, radius: number, width: number, color: number, alpha?: number): void;
}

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
      return top;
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
