/**
 * What a fight draws over the scene each frame: where enemy blows
 * will land and how soon, long spells and raised shields, the opening a
 * companion made, and who says what.
 */
import type { Content, Move } from "@dungeonsurge/content";
import { moveOf, type CombatState, type UnitId } from "@dungeonsurge/core";
import type { Point } from "../layout.ts";
import { toPixels, UNIT } from "../scene/iso.ts";
import { THEME } from "../theme.ts";
import type { FightRenderer, Placed, Windup } from "./renderer.ts";

const DANGER = 0xff3b30;
const BRIGHT = 0xff8a7c;
const FRIENDLY = 0x7fb8ff;
const SPELL = 0xffa040;

export interface Speech {
  unit: UnitId;
  text: string;
  /** Loud lines (a spell's name) are written larger. */
  loud: boolean;
  until: number;
}

export interface Slash {
  at: Point;
  angle: number;
  reach: number;
  degrees: number;
  /** Real milliseconds. */
  from: number;
  heavy: boolean;
}

export interface Frame {
  content: Content;
  state: CombatState;
  positions: ReadonlyMap<UnitId, Placed>;
  speech: readonly Speech[];
  slashes: readonly Slash[];
  now: number;
  aim: Point | null;
}

export const SLASH_MS = 170;

/** A pie slice as triangles' corners, a few degrees each so that it stays convex. */
function slices(at: Point, angle: number, degrees: number, inner: number, outer: number) {
  const full = (degrees * Math.PI) / 180;
  const steps = Math.max(2, Math.ceil(degrees / 12));
  return Array.from({ length: steps }, (_, i) => {
    const a = angle - full / 2 + (full * i) / steps;
    const b = angle - full / 2 + (full * (i + 1)) / steps;
    const p = (t: number, r: number) => [at.x + Math.cos(t) * r, at.y + Math.sin(t) * r];
    return [...p(a, inner), ...p(a, outer), ...p(b, outer), ...p(b, inner)];
  });
}

export function createFightOverlay(renderer: FightRenderer) {
  const { under, over } = renderer.pens;
  const { hud, view } = renderer.stage;

  /** Where a blow will land, filling up as it comes due. */
  function footprint(
    move: Move,
    at: Point,
    angle: number,
    spot: Point | null,
    t: number,
    color: number,
    strength: number,
  ): void {
    const { shape } = move;
    const fill = { color, alpha: 0.16 * strength };
    const due = { color, alpha: 0.34 * strength };
    const line = { color, alpha: Math.min(1, 0.85 * strength) };
    const px = (d: number) => d * UNIT;
    if (shape.type === "arc") {
      for (const s of slices(at, angle, shape.degrees, 0, px(shape.reach))) under.fill(s, fill);
      for (const s of slices(at, angle, shape.degrees, 0, px(shape.reach) * t)) under.fill(s, due);
      const half = (shape.degrees * Math.PI) / 360;
      under.ring(at, px(shape.reach), 2.5, line, angle - half, angle + half);
    } else if (shape.type === "single") {
      // Meant for one, wherever they go: a ring closing on them.
      if (spot) under.ring(spot, px(0.5 + 0.5 * (1 - t)), 2.5, line);
    } else if (shape.type === "circle" || shape.type === "spot") {
      const middle = shape.type === "spot" ? (spot ?? at) : at;
      under.disc(middle, px(shape.radius), fill);
      under.disc(middle, px(shape.radius) * t, due);
      under.ring(middle, px(shape.radius), 4, line);
    } else {
      const end = (d: number) => ({ x: at.x + Math.cos(angle) * d, y: at.y + Math.sin(angle) * d });
      under.line(at, end(px(shape.length)), px(shape.width), fill);
      under.line(at, end(px(shape.length) * t), px(shape.width), due);
    }
  }

  return {
    draw(f: Frame): void {
      under.clear();
      over.clear();
      const k = Math.max(0.85, Math.min(1.4, view.zoom));
      const windups = new Map<UnitId, Windup>();
      const { time } = f.state;

      for (const unit of Object.values(f.state.units)) {
        const move = f.state.bodies[unit.id]?.move;
        const at = f.positions.get(unit.id);
        if (!move || !at || unit.downed) continue;
        const rules = moveOf(f.content, unit, move.id);
        if (rules.brace) {
          const half = (rules.brace.degrees * Math.PI) / 360;
          const behind = at.angle + Math.PI;
          for (const s of slices(at, behind, rules.brace.degrees, 0, rules.brace.reach * UNIT))
            under.fill(s, { color: FRIENDLY, alpha: 0.22 });
          under.ring(
            at,
            rules.brace.reach * UNIT,
            2,
            { color: FRIENDLY, alpha: 0.7 },
            behind - half,
            behind + half,
          );
          over.ring(
            at,
            UNIT * 0.62,
            6,
            { color: 0xffffff, alpha: 0.9 },
            at.angle - 1,
            at.angle + 1,
          );
          continue;
        }
        if (move.struck) continue;
        const whole = move.hitsAt - move.startedAt;
        const t = whole <= 0 ? 1 : Math.max(0, Math.min(1, (time - move.startedAt) / whole));
        if (unit.role !== "leader")
          windups.set(unit.id, {
            skill: rules.magic === true || rules.shot === "magic",
            t,
            ...(rules.long &&
              rules.shape.type === "spot" && {
                long: {
                  left: move.hitsAt - time,
                  spot:
                    move.at && move.hitsAt - time < rules.long.lockBefore
                      ? toPixels(move.at)
                      : null,
                  radius: rules.shape.radius * UNIT,
                  look: rules.look,
                },
              }),
          });
        const target = f.positions.get(move.target ?? "");
        const spot = move.at ? toPixels(move.at) : (target ?? null);
        const hostile = unit.team === "monsters";
        const big = rules.power >= f.content.combat.minds.bigBlow;
        if (hostile) footprint(rules, at, at.angle, spot, t, DANGER, big ? 1.4 : 0.75);
        else if (rules.long) footprint(rules, at, at.angle, spot, t, SPELL, 0.55);

        // Something long or big has its name and a bar over whoever does it.
        if (!rules.long && !(hostile && big)) continue;
        const head = renderer.headPoint(unit.id);
        if (!head) continue;
        const y = head.y - 9 * k;
        hud.add(2, (pen) => {
          pen.bar({ x: head.x, y }, 74 * k, 7 * k, t, hostile ? DANGER : SPELL);
          pen.plate(
            rules.name,
            { x: head.x, y: y - 3 * k },
            { size: 12 * k, color: 0xffffff },
            { fill: hostile ? 0x5c1512 : 0x5a3208, edge: hostile ? BRIGHT : SPELL },
          );
        });
      }
      renderer.setWindups(windups);

      for (const slash of f.slashes) {
        const t = (f.now - slash.from) / SLASH_MS;
        if (t < 0 || t >= 1) continue;
        const reach = slash.reach * UNIT;
        const inner = reach * (slash.heavy ? 0.35 : 0.55);
        for (const s of slices(slash.at, slash.angle, slash.degrees * 0.85, inner, reach))
          over.fill(s, { color: slash.heavy ? 0xffe2a0 : 0xffffff, alpha: 0.5 * (1 - t) });
      }

      // The opening: a bright ring on the enemy, closing as it runs out.
      const { opening } = f.state;
      const opened = opening && f.positions.get(opening.on);
      if (opening && opened) {
        const left = Math.max(0, (opening.until - time) / f.content.combat.openings.seconds);
        const pulse = 0.5 + 0.5 * Math.sin(f.now / 90);
        over.ring(opened, UNIT * (0.6 + 0.35 * left), 5, {
          color: THEME.payoff,
          alpha: 0.7 + 0.3 * pulse,
        });
      }
      if (f.aim) over.ring(f.aim, UNIT * 0.1, 2, { color: 0xffffff, alpha: 0.7 });

      const said = f.speech.flatMap((line) => {
        const head = renderer.headPoint(line.unit);
        const unit = f.state.units[line.unit];
        const casting = f.state.bodies[line.unit]?.move;
        if (!head || !unit) return [];
        const lift = casting && moveOf(f.content, unit, casting.id).long ? 40 * k : 8 * k;
        return [
          {
            text: line.text,
            at: { x: head.x, y: head.y - lift },
            ink: {
              size: (line.loud ? 20 : 13) * k,
              color: 0x1b1d22,
              weight: line.loud ? 800 : 600,
            },
            box: {
              fill: line.loud ? 0xffd9a0 : 0xfbf7ea,
              edge: 0x1b1d22,
              alpha: 0.97,
              wrap: 200,
              tail: true,
            },
          },
        ];
      });
      if (said.length > 0) hud.add(4, (pen) => pen.plates(said));
    },
  };
}
