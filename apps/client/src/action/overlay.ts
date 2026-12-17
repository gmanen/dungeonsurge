/**
 * What action combat draws over the arena, every frame, so that everyone's
 * doing reads at a glance (BG3 / DOS2 style):
 * - enemy area skills: the locked pattern painted strongly in red, pulsing,
 *   with a ring and the seconds left ("1.6 s") until it goes off; the party's
 *   in a lighter blue;
 * - enemy blows aimed at a unit: a red line from the caster to its target and
 *   a mark on the target;
 * - a banner with the skill's name over its caster for the windup and a
 *   moment after (red for enemies, blue for the party), and a cast bar;
 * - speech bubbles for callouts;
 * - the action queue's orders as ghost outlines, and the walk destination;
 * - the enemy a click would attack.
 */
import { Graphics, Text, type Container, type TextStyleOptions } from "pixi.js";
import type { Content } from "@dungeonsurge/content";
import type { ActionState, Hex, UnitId } from "@dungeonsurge/core";
import { hexCorners, hexToPixel, type Point } from "../layout.ts";
import { THEME } from "../theme.ts";
import { isAreaSkill, isHarmfulArea } from "./autopause.ts";
import { castProgress, countdownText } from "./meters.ts";

const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";

/** Enemy blows go from red to orange as they come due; the party's are a quiet blue. */
const DANGER = 0xff3b30;
const DUE = 0xffa53a;
const BRIGHT = 0xff7a6e;
const FRIENDLY = 0x58a6ff;
const GHOST = 0xf5d76e;
/** An enemy's area skill that only helps its own side (a war cry): shown, not alarming. */
const ENEMY_BUFF = 0xd9a441;

/** A skill's name over its caster: during the windup and a moment after. */
export interface Banner {
  unit: UnitId;
  text: string;
  hostile: boolean;
}

/** A line said by a character, over its head. */
export interface Bubble {
  unit: UnitId;
  text: string;
}

/** An order waiting in the queue, drawn as a ghost: the hexes it would hit, its place in line. */
export interface Ghost {
  hexes: Hex[];
  number: number;
}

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
  banners: readonly Banner[];
  bubbles: readonly Bubble[];
  ghosts: readonly Ghost[];
  /** Where the player's character walks to, in arena pixels. */
  walkTo: Point | null;
  /** Real milliseconds, for the pulse of enemy areas. */
  now: number;
}

function mix(a: number, b: number, t: number): number {
  const ch = (shift: number) => {
    const x = (a >> shift) & 0xff;
    const y = (b >> shift) & 0xff;
    return Math.round(x + (y - x) * t) << shift;
  };
  return ch(16) | ch(8) | ch(0);
}

/** A pool of texts in a layer: reused frame after frame, the unused ones hidden. */
function textPool(layer: Container, style: TextStyleOptions) {
  const texts: Text[] = [];
  let used = 0;
  return {
    next(): Text {
      let text = texts[used];
      if (!text) {
        text = new Text({ text: "", style });
        texts.push(text);
        layer.addChild(text);
      }
      used++;
      text.visible = true;
      return text;
    },
    done(): void {
      for (let i = used; i < texts.length; i++) (texts[i] as Text).visible = false;
      used = 0;
    },
  };
}

export function createOverlay(layers: { under: Container; over: Container }): {
  draw(frame: OverlayFrame): void;
  clear(): void;
} {
  const areas = new Graphics();
  const marks = new Graphics();
  const bars = new Graphics();
  const plates = new Graphics();
  layers.under.addChild(areas);
  // Texts are added later, on demand: they always come over these plates.
  layers.over.addChild(marks, bars, plates);
  const outline = { color: 0x000000, width: 3 };
  const countdowns = textPool(layers.over, {
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: "800",
    fill: 0xffffff,
    stroke: { color: 0x000000, width: 4 },
  });
  const ghostNumbers = textPool(layers.under, {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: "800",
    fill: GHOST,
    stroke: outline,
  });
  const bannerTexts = textPool(layers.over, {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: "700",
    fill: 0xffffff,
  });
  const bubbleTexts = textPool(layers.over, {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: "600",
    fill: 0x1b1d22,
    wordWrap: true,
    wordWrapWidth: 170,
    align: "center",
  });

  return {
    draw(f) {
      areas.clear();
      marks.clear();
      bars.clear();
      plates.clear();
      const { size } = f;
      const hexPoly = (h: Hex, inset: number) => {
        const p = hexToPixel(h, size);
        return hexCorners(p.x, p.y, Math.max(1, inset));
      };
      const pulse = 0.5 + 0.5 * Math.sin(f.now / 140);

      // --- the queue's ghosts and the walk order, under everything else
      for (const ghost of f.ghosts) {
        for (const h of ghost.hexes) {
          areas.poly(hexPoly(h, size - 5)).stroke({ width: 2, color: GHOST, alpha: 0.55 });
        }
        const first = ghost.hexes[0];
        if (!first) continue;
        const p = hexToPixel(first, size);
        const text = ghostNumbers.next();
        text.text = String(ghost.number);
        text.anchor.set(0.5, 0.5);
        text.style.fontSize = Math.max(10, size * 0.36);
        text.position.set(p.x, p.y + size * 0.45);
      }
      if (f.walkTo) {
        if (f.aimFrom) {
          areas
            .moveTo(f.aimFrom.x, f.aimFrom.y)
            .lineTo(f.walkTo.x, f.walkTo.y)
            .stroke({ width: 1.5, color: GHOST, alpha: 0.35 });
        }
        areas
          .circle(f.walkTo.x, f.walkTo.y, Math.max(4, size * 0.22))
          .stroke({ width: 2, color: GHOST, alpha: 0.8 });
      }

      // --- blows being wound up
      for (const unit of Object.values(f.state.combat.units)) {
        const cast = f.state.bodies[unit.id]?.cast;
        if (!cast || unit.downed) continue;
        const t = castProgress(cast, f.state.time);
        const hostile = f.team !== null && unit.team !== f.team;
        const wide =
          cast.kind === "skill" && (cast.area.length > 1 || isAreaSkill(f.content, cast.skill));
        const harmful = hostile && wide && isHarmfulArea(f.content, cast.skill);
        const color = hostile ? mix(DANGER, DUE, t) : FRIENDLY;
        const from = f.positions.get(unit.id);

        if (harmful) {
          for (const h of cast.area) {
            areas
              .poly(hexPoly(h, size - 1.5))
              .fill({ color: DANGER, alpha: 0.22 + 0.16 * pulse })
              .stroke({ width: 3, color: BRIGHT, alpha: 0.75 + 0.25 * pulse });
            // Fills from the centre as the blow comes due.
            areas.poly(hexPoly(h, (size - 4) * t)).fill({ color, alpha: 0.35 + 0.3 * t });
          }
        } else if (hostile && wide) {
          for (const h of cast.area) {
            areas
              .poly(hexPoly(h, size - 3))
              .fill({ color: ENEMY_BUFF, alpha: 0.08 + 0.08 * t })
              .stroke({ width: 1.5, color: ENEMY_BUFF, alpha: 0.6 });
          }
        } else if (hostile) {
          for (const h of cast.area) {
            areas
              .poly(hexPoly(h, size - 3))
              .fill({ color, alpha: 0.1 + 0.15 * t })
              .stroke({ width: 2, color, alpha: 0.5 + 0.4 * t });
          }
        } else {
          for (const h of cast.area) {
            areas
              .poly(hexPoly(h, size - 3))
              .fill({ color, alpha: (wide ? 0.12 : 0.06) + 0.1 * t })
              .stroke({ width: 1.5, color, alpha: wide ? 0.55 : 0.3 });
          }
        }

        // An enemy blow aimed at a unit: a line to it and a mark on it.
        const aimed = cast.targetUnit !== undefined ? f.positions.get(cast.targetUnit) : undefined;
        if (hostile && from && aimed && cast.targetUnit !== unit.id) {
          marks
            .moveTo(from.x, from.y)
            .lineTo(aimed.x, aimed.y)
            .stroke({ width: 2.5, color, alpha: 0.45 + 0.4 * t });
          const r = size * 0.3;
          marks
            .moveTo(aimed.x - r, aimed.y - r)
            .lineTo(aimed.x + r, aimed.y + r)
            .moveTo(aimed.x + r, aimed.y - r)
            .lineTo(aimed.x - r, aimed.y + r)
            .stroke({ width: 3, color, alpha: 0.9 });
        }

        // The countdown on an area: a ring round its centre that empties, and the seconds
        // left on a plate under it (the centre hex is often someone's).
        if (wide) {
          const centre = hexToPixel(cast.target, size);
          const r = size * 0.86;
          const ring = harmful ? BRIGHT : hostile ? ENEMY_BUFF : FRIENDLY;
          const start = -Math.PI / 2;
          const end = start + Math.PI * 2 * (1 - t);
          areas
            .moveTo(centre.x + Math.cos(start) * r, centre.y + Math.sin(start) * r)
            .arc(centre.x, centre.y, r, start, end)
            .stroke({ width: harmful ? 4 : 2.5, color: ring, alpha: 0.95 });
          const text = countdowns.next();
          text.text = countdownText(cast, f.state.time);
          text.anchor.set(0.5, 0.5);
          text.style.fontSize = Math.max(11, size * (harmful ? 0.42 : 0.32));
          text.style.fill = harmful ? 0xffffff : ring;
          const y = centre.y + size * 0.95;
          text.position.set(centre.x, y);
          const w = text.width + 10;
          const hgt = text.height + 2;
          plates
            .roundRect(centre.x - w / 2, y - hgt / 2, w, hgt, 4)
            .fill({ color: harmful ? 0x5c1512 : 0x000000, alpha: 0.85 })
            .stroke({ width: 1, color: ring, alpha: 0.9 });
        }

        // A cast bar over the caster.
        if (!from) continue;
        const width = size * 1.3;
        const height = Math.max(4, size * 0.13);
        const top = from.y - size * 1.12;
        bars
          .rect(from.x - width / 2 - 1, top - 1, width + 2, height + 2)
          .fill({ color: 0x000000, alpha: 0.85 });
        bars.rect(from.x - width / 2, top, width * t, height).fill(hostile ? color : FRIENDLY);
      }

      // --- banners: what each one is casting
      const bannerTop = new Map<UnitId, number>();
      for (const banner of f.banners) {
        const at = f.positions.get(banner.unit);
        if (!at) continue;
        const text = bannerTexts.next();
        text.text = banner.text;
        text.style.fontSize = Math.max(11, size * 0.36);
        text.style.fill = banner.hostile ? 0xffe1dc : 0xe1efff;
        text.anchor.set(0.5, 1);
        const bottom = at.y - size * 1.22;
        text.position.set(at.x, bottom - 3);
        const w = text.width + 14;
        const hgt = text.height + 6;
        plates
          .roundRect(at.x - w / 2, bottom - hgt, w, hgt, 6)
          .fill({ color: banner.hostile ? 0x5c1512 : 0x10304f, alpha: 0.95 })
          .stroke({ width: 1.5, color: banner.hostile ? BRIGHT : FRIENDLY, alpha: 1 });
        bannerTop.set(banner.unit, bottom - hgt);
      }

      // --- speech bubbles, above the banner if there is one
      for (const bubble of f.bubbles) {
        const at = f.positions.get(bubble.unit);
        if (!at) continue;
        const text = bubbleTexts.next();
        text.text = bubble.text;
        text.style.fontSize = Math.max(11, size * 0.33);
        text.anchor.set(0.5, 1);
        const bottom = (bannerTop.get(bubble.unit) ?? at.y - size * 1.22) - 10;
        text.position.set(at.x, bottom - 5);
        const w = text.width + 16;
        const hgt = text.height + 10;
        plates
          .roundRect(at.x - w / 2, bottom - hgt, w, hgt, 8)
          .fill({ color: 0xfbf7ea, alpha: 0.97 })
          .stroke({ width: 1.5, color: 0x1b1d22, alpha: 0.9 });
        plates
          .poly([at.x - 6, bottom - 1, at.x + 6, bottom - 1, at.x, bottom + 8])
          .fill({ color: 0xfbf7ea, alpha: 0.97 });
      }
      countdowns.done();
      ghostNumbers.done();
      bannerTexts.done();
      bubbleTexts.done();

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
      plates.clear();
      countdowns.done();
      ghostNumbers.done();
      bannerTexts.done();
      bubbleTexts.done();
    },
  };
}
