/**
 * What action combat draws over the arena, every frame: the areas of blows
 * being wound up (enemy ones red to orange as they come due, allied ones a
 * quiet blue), cast bars over the casters, and the enemy a click would attack.
 */
import { Graphics, Text, type Container } from "pixi.js";
import { indexContent, type Content } from "@dungeonsurge/content";
import type { ActionState, Hex, UnitId } from "@dungeonsurge/core";
import { hexCorners, hexToPixel, type Point } from "../layout.ts";
import { THEME } from "../theme.ts";
import { castProgress } from "./meters.ts";

const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";

/** Enemy blows go from red to orange as they come due; the party's are a quiet blue. */
const DANGER = 0xff3b30;
const DUE = 0xffa53a;
const FRIENDLY = 0x58a6ff;

export interface OverlayFrame {
  content: Content;
  state: ActionState;
  /** The player's team: blows from the other side are the dangerous ones. */
  team: string | null;
  /** Where each unit is drawn this frame, in arena pixels. */
  positions: ReadonlyMap<UnitId, Point>;
  size: number;
  /** The enemy a click would attack. */
  target: UnitId | null;
  /** The player's character and the pointer, in arena pixels: a faint aim line. */
  aimFrom: Point | null;
  aimTo: Point | null;
}

function mix(a: number, b: number, t: number): number {
  const ch = (shift: number) => {
    const x = (a >> shift) & 0xff;
    const y = (b >> shift) & 0xff;
    return Math.round(x + (y - x) * t) << shift;
  };
  return ch(16) | ch(8) | ch(0);
}

export function createOverlay(layers: { under: Container; over: Container }): {
  draw(frame: OverlayFrame): void;
  clear(): void;
} {
  const areas = new Graphics();
  const marks = new Graphics();
  const bars = new Graphics();
  layers.under.addChild(areas);
  layers.over.addChild(marks, bars);
  const labels: Text[] = [];

  function label(i: number): Text {
    let text = labels[i];
    if (!text) {
      text = new Text({
        text: "",
        style: {
          fontFamily: FONT,
          fontSize: 11,
          fontWeight: "700",
          fill: 0xffffff,
          stroke: { color: 0x000000, width: 3 },
        },
      });
      text.anchor.set(0.5, 1);
      labels.push(text);
      layers.over.addChild(text);
    }
    return text;
  }

  return {
    draw(f) {
      areas.clear();
      marks.clear();
      bars.clear();
      const { size } = f;
      const skills = indexContent(f.content).skills;
      const hexPoly = (h: Hex, inset: number) => {
        const p = hexToPixel(h, size);
        return hexCorners(p.x, p.y, Math.max(1, inset));
      };

      let used = 0;
      for (const unit of Object.values(f.state.combat.units)) {
        const cast = f.state.bodies[unit.id]?.cast;
        if (!cast || unit.downed) continue;
        const t = castProgress(cast, f.state.time);
        const hostile = f.team !== null && unit.team !== f.team;
        const color = hostile ? mix(DANGER, DUE, t) : FRIENDLY;
        for (const h of cast.area) {
          if (hostile) {
            areas
              .poly(hexPoly(h, size - 2))
              .fill({ color, alpha: 0.12 + 0.2 * t })
              .stroke({ width: 2, color, alpha: 0.55 + 0.45 * t });
            // Fills from the centre as the blow comes due.
            areas.poly(hexPoly(h, (size - 4) * t)).fill({ color, alpha: 0.35 + 0.25 * t });
          } else {
            areas
              .poly(hexPoly(h, size - 3))
              .fill({ color, alpha: 0.08 + 0.1 * t })
              .stroke({ width: 1.5, color, alpha: 0.35 });
          }
        }

        // A cast bar over the caster, with what it is.
        const at = f.positions.get(unit.id);
        if (!at) continue;
        const width = size * 1.3;
        const height = Math.max(4, size * 0.13);
        const top = at.y - size * 1.42;
        bars
          .rect(at.x - width / 2 - 1, top - 1, width + 2, height + 2)
          .fill({ color: 0x000000, alpha: 0.85 });
        bars.rect(at.x - width / 2, top, width * t, height).fill(hostile ? color : FRIENDLY);
        const text = label(used++);
        text.visible = true;
        text.text =
          cast.kind === "skill" && cast.skill
            ? (skills.get(cast.skill)?.name ?? cast.skill)
            : "Attack";
        text.style.fontSize = Math.max(9, size * 0.34);
        text.position.set(at.x, top - 2);
      }
      for (let i = used; i < labels.length; i++) (labels[i] as Text).visible = false;

      if (f.aimFrom && f.aimTo) {
        marks
          .moveTo(f.aimFrom.x, f.aimFrom.y)
          .lineTo(f.aimTo.x, f.aimTo.y)
          .stroke({ width: 1.5, color: 0xffffff, alpha: 0.18 });
        marks
          .circle(f.aimTo.x, f.aimTo.y, Math.max(3, size * 0.12))
          .stroke({ width: 1.5, color: 0xffffff, alpha: 0.6 });
      }

      const target = f.target !== null ? f.positions.get(f.target) : undefined;
      if (target) {
        const r = size * 0.82;
        marks
          .circle(target.x, target.y, r)
          .stroke({ width: 2, color: THEME.aims.enemy ?? DANGER, alpha: 0.85 });
        for (let i = 0; i < 4; i++) {
          const a = (Math.PI / 2) * i;
          marks
            .moveTo(target.x + Math.cos(a) * r * 0.75, target.y + Math.sin(a) * r * 0.75)
            .lineTo(target.x + Math.cos(a) * r * 1.2, target.y + Math.sin(a) * r * 1.2)
            .stroke({ width: 2, color: THEME.aims.enemy ?? DANGER, alpha: 0.85 });
        }
      }
    },
    clear() {
      areas.clear();
      marks.clear();
      bars.clear();
      for (const text of labels) text.visible = false;
    },
  };
}
