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
import type { Content } from "@dungeonsurge/content";
import type { ActionState, Hex, UnitId } from "@dungeonsurge/core";
import { hexCorners, hexToPixel, type Point } from "../layout.ts";
import type { ArenaRenderer } from "../fight/renderer.ts";
import { THEME } from "../theme.ts";
import { isAreaSkill, isHarmfulArea } from "./autopause.ts";
import { castProgress, countdownText } from "./meters.ts";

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

/** Under the numbers, over the health bars. */
const LEVEL = { bars: 2, plates: 3, bubbles: 4 } as const;

export function createOverlay(
  renderer: Pick<
    ArenaRenderer,
    "pens" | "canvasPoint" | "headPoint" | "hexSize" | "stage" | "setWindups"
  >,
): {
  draw(frame: OverlayFrame): void;
  clear(): void;
} {
  const { under, over } = renderer.pens;
  const { hud, view } = renderer.stage;

  function draw(f: OverlayFrame): void {
    under.clear();
    over.clear();
    const { size } = f;
    const k = Math.max(0.85, Math.min(1.4, view.zoom));
    const hexPoly = (h: Hex, reach: number) => {
      const p = hexToPixel(h, size);
      return hexCorners(p.x, p.y, Math.max(1, reach));
    };
    const pulse = 0.5 + 0.5 * Math.sin(f.now / 140);
    /** How high over each head the next plate goes. */
    const tops = new Map<UnitId, number>();
    const top = (id: UnitId, head: Point): number => tops.get(id) ?? head.y - 4 * k;

    // --- the queue's ghosts and the walk order, under everything else
    for (const ghost of f.ghosts) {
      for (const h of ghost.hexes)
        under.outline(hexPoly(h, size - 5), 2, { color: GHOST, alpha: 0.6 });
      const first = ghost.hexes[0];
      if (!first) continue;
      const p = hexToPixel(first, size);
      const at = renderer.canvasPoint({ x: p.x, y: p.y + size * 0.5 });
      hud.add(LEVEL.bars, (pen) =>
        pen.text(String(ghost.number), at, { size: 13 * k, color: GHOST, weight: 800, halo: 3 }),
      );
    }
    if (f.walkTo) {
      if (f.aimFrom) under.line(f.aimFrom, f.walkTo, 1.5, { color: GHOST, alpha: 0.4 });
      under.ring(f.walkTo, size * 0.26, 2.5, { color: GHOST, alpha: 0.9 });
    }

    // --- blows being wound up
    const windups = new Map<UnitId, { skill: boolean; t: number }>();
    for (const unit of Object.values(f.state.combat.units)) {
      const cast = f.state.bodies[unit.id]?.cast;
      if (!cast || unit.downed) continue;
      const t = castProgress(cast, f.state.time);
      windups.set(unit.id, { skill: cast.kind === "skill", t });
      const hostile = f.team !== null && unit.team !== f.team;
      const wide =
        cast.kind === "skill" && (cast.area.length > 1 || isAreaSkill(f.content, cast.skill));
      const harmful = hostile && wide && isHarmfulArea(f.content, cast.skill);
      const color = hostile ? mix(DANGER, DUE, t) : FRIENDLY;
      const from = f.positions.get(unit.id);

      if (harmful) {
        for (const h of cast.area) {
          under.fill(hexPoly(h, size - 1.5), { color: DANGER, alpha: 0.26 + 0.16 * pulse });
          // Fills from the centre as the blow comes due.
          under.fill(hexPoly(h, (size - 4) * t), { color, alpha: 0.35 + 0.3 * t });
          under.outline(hexPoly(h, size - 1.5), 3, { color: BRIGHT, alpha: 0.75 + 0.25 * pulse });
        }
      } else {
        const ink = hostile && wide ? ENEMY_BUFF : color;
        const [fill, line] = !hostile
          ? [(wide ? 0.14 : 0.08) + 0.1 * t, wide ? 0.6 : 0.35]
          : wide
            ? [0.1 + 0.08 * t, 0.65]
            : [0.12 + 0.15 * t, 0.55 + 0.4 * t];
        for (const h of cast.area) {
          under.fill(hexPoly(h, size - 3), { color: ink, alpha: fill });
          under.outline(hexPoly(h, size - 3), 2, { color: ink, alpha: line });
        }
      }

      // An enemy blow aimed at a unit: a line to it and a mark on it.
      const aimed = cast.targetUnit !== undefined ? f.positions.get(cast.targetUnit) : undefined;
      if (hostile && from && aimed && cast.targetUnit !== unit.id) {
        over.line(from, aimed, 2.5, { color, alpha: 0.5 + 0.4 * t });
        const at = renderer.canvasPoint(aimed, size * 1.1);
        hud.add(LEVEL.bars, (pen) => pen.cross(at, 7 * k, 3 * k, color, 0.9));
      }

      // The countdown on an area: a ring round its centre that empties, and the seconds
      // left on a plate under it (the centre hex is often someone's).
      if (wide) {
        const centre = hexToPixel(cast.target, size);
        const ring = harmful ? BRIGHT : hostile ? ENEMY_BUFF : FRIENDLY;
        const start = -Math.PI / 2;
        const ink = { color: ring, alpha: 0.95 };
        under.ring(
          centre,
          size * 0.86,
          harmful ? 4 : 2.5,
          ink,
          start,
          start + Math.PI * 2 * (1 - t),
        );
        const at = renderer.canvasPoint(centre);
        const text = countdownText(cast, f.state.time);
        hud.add(LEVEL.plates, (pen) =>
          pen.plate(
            text,
            { x: at.x, y: at.y + 34 * k },
            { size: (harmful ? 15 : 12) * k, color: harmful ? 0xffffff : ring, weight: 800 },
            { fill: harmful ? 0x5c1512 : 0x000000, edge: ring, alpha: 0.88, pad: 3 },
          ),
        );
      }

      // A cast bar over the caster.
      const head = renderer.headPoint(unit.id);
      if (!head) continue;
      const y = top(unit.id, head) - 6 * k;
      tops.set(unit.id, y - 3 * k);
      hud.add(LEVEL.bars, (pen) =>
        pen.bar({ x: head.x, y }, 40 * k, 5 * k, t, hostile ? color : FRIENDLY),
      );
    }
    renderer.setWindups(windups);

    // --- banners: what each one is casting
    for (const banner of f.banners) {
      const head = renderer.headPoint(banner.unit);
      if (!head) continue;
      const y = top(banner.unit, head) - 2;
      const text = 12 * k;
      tops.set(banner.unit, y - text * 1.25 - 9);
      hud.add(LEVEL.plates, (pen) =>
        pen.plate(
          banner.text,
          { x: head.x, y },
          { size: text, color: banner.hostile ? 0xffe1dc : 0xe1efff },
          {
            fill: banner.hostile ? 0x5c1512 : 0x10304f,
            edge: banner.hostile ? BRIGHT : FRIENDLY,
          },
        ),
      );
    }

    // --- speech bubbles, above the banner if there is one
    // All at once, so that bubbles close together push each other apart.
    const speech = f.bubbles.flatMap((bubble) => {
      const head = renderer.headPoint(bubble.unit);
      if (!head) return [];
      return [
        {
          text: bubble.text,
          at: { x: head.x, y: top(bubble.unit, head) - 10 },
          ink: { size: 12 * k, color: 0x1b1d22, weight: 600 },
          box: { fill: 0xfbf7ea, edge: 0x1b1d22, alpha: 0.97, wrap: 170, tail: true },
        },
      ];
    });
    if (speech.length > 0) hud.add(LEVEL.bubbles, (pen) => pen.plates(speech));

    if (f.aimFrom && f.aimTo) {
      under.line(f.aimFrom, f.aimTo, 1.5, { color: 0xffffff, alpha: 0.2 });
      over.ring(f.aimTo, size * 0.14, 1.5, { color: 0xffffff, alpha: 0.6 });
    }

    const target = f.target !== null ? f.positions.get(f.target) : undefined;
    if (target) {
      const r = size * 0.82;
      const ink = { color: THEME.aims.enemy ?? DANGER, alpha: 0.9 };
      over.ring(target, r, 2, ink);
      for (let i = 0; i < 4; i++) {
        const a = (Math.PI / 2) * i;
        const at = (d: number): Point => ({
          x: target.x + Math.cos(a) * r * d,
          y: target.y + Math.sin(a) * r * d,
        });
        over.line(at(0.75), at(1.2), 2, ink);
      }
    }
  }

  return {
    draw,
    clear() {
      under.clear();
      over.clear();
      renderer.setWindups(null);
    },
  };
}
