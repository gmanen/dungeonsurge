/**
 * What a fight draws over the scene each frame: where enemy blows
 * will land and how soon, long spells and raised shields, the opening a
 * companion made, and who says what.
 */
import type { Content } from "@dungeonsurge/content";
import {
  harms,
  moveOf,
  placesOf,
  type CombatState,
  type Unit,
  type UnitId,
} from "@dungeonsurge/core";
import type { Point } from "../layout.ts";
import { toPixels, UNIT } from "../scene/iso.ts";
import { THEME } from "../theme.ts";
import { bearingOf } from "./bearing.ts";
import type { FightRenderer, Placed, Windup } from "./renderer.ts";
import type { PlateRect } from "../scene/hud.ts";
import { createWarnings } from "./warnings.ts";

export const DANGER = 0xff3b30;
/** What a monster does for its own side: the pale rose of the monsters' own rings. */
const HELP = 0xffb3a6;
const BRIGHT = 0xff8a7c;
const FRIENDLY = 0x7fb8ff;
const SPELL = 0xffa040;

/** The player's drawn blow swings this long before it lands, so that weapon and wound meet (seconds). */
export const SWINGS = 0.11;
/** Whether a move is a swing of the weapon, round its user too, and not something sent out. */
export const swings = ({ shape, shot, magic, power }: ReturnType<typeof moveOf>): boolean =>
  shape.type === "arc" || (shape.type === "circle" && !shot && !magic && power > 0);

export interface Speech {
  unit: UnitId;
  text: string;
  /** Loud lines (a spell's name) are written larger. */
  loud: boolean;
  until: number;
}

export interface Frame {
  content: Content;
  state: CombatState;
  positions: ReadonlyMap<UnitId, Placed>;
  speech: readonly Speech[];
  now: number;
  aim: Point | null;
  /** What is said stays below this (CSS pixels): a boss's bar lies there. */
  top: number;
  /** The player's moves that are seen drawn back before they land, as everybody else's are. */
  drawn: ReadonlySet<string>;
}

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

/** How far the heavy blow is drawn back while the button has been held for `seconds` and nothing is sure yet. */
function held(content: Content, unit: Unit, seconds: number): number {
  const { windup } = moveOf(content, unit, unit.heavy ?? "");
  return Math.min(1, seconds / (content.combat.player.hold + windup));
}

export function createFightOverlay(renderer: FightRenderer) {
  const { under, over } = renderer.pens;
  const { hud, view } = renderer.stage;
  const warnings = createWarnings(under);

  return {
    draw(f: Frame): void {
      under.clear();
      over.clear();
      const k = Math.max(0.85, Math.min(1.4, view.zoom));
      const windups = new Map<UnitId, Windup>();
      /** Where the names of great blows stand: nothing that is said covers them. */
      const names: PlateRect[] = [];
      const { time } = f.state;

      for (const unit of Object.values(f.state.units)) {
        const body = f.state.bodies[unit.id];
        const move = body?.move;
        const at = f.positions.get(unit.id);
        if (!move && body?.press && !body.press.used && unit.heavy && !unit.downed)
          windups.set(unit.id, { spell: null, t: held(f.content, unit, time - body.press.at) });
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
        const own = unit.role === "leader";
        // Holding the button is a part of the drawing back.
        const before = own && move.id === unit.heavy ? f.content.combat.player.hold : 0;
        const whole = move.hitsAt - move.startedAt + before;
        const t =
          whole <= 0 ? 1 : Math.max(0, Math.min(1, (time - move.startedAt + before) / whole));
        const bearing = bearingOf(f.content, move.id, rules);
        // Its weapon is on the way already: see `SWINGS`.
        const lands = own && swings(rules) && move.hitsAt - time <= SWINGS;
        if (!own || (f.drawn.has(move.id) && !lands))
          windups.set(unit.id, {
            spell: bearing === "strike" ? null : bearing,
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
        // Meant for its own side (a war cry, mending, a call): nobody need step out of it.
        const help = hostile && !harms(rules);
        const color = help ? HELP : hostile ? DANGER : SPELL;
        const big = rules.power >= f.content.combat.minds.bigBlow;
        if (hostile || rules.long)
          // One that falls on several places warns of each.
          (move.at && move.around ? placesOf(f.state.arena, move.at, move.around) : [null]).forEach(
            (place, i) =>
              warnings.draw(`${unit.id}#${i}`, {
                content: f.content,
                arena: f.state.arena,
                move: rules,
                at,
                spot: place ? toPixels(place) : spot,
                t,
                left: move.hitsAt - time,
                whole,
                color,
                hostile,
                help,
                big,
              }),
          );

        // Something long or big has its name and a bar over whoever does it.
        if (!rules.long && !help && !(hostile && big)) continue;
        const head = renderer.headPoint(unit.id);
        if (!head) continue;
        // Up at the edge the name would slip under the boss's bar: it stays below.
        const y = Math.max(head.y - 9 * k, f.top + 26 * k);
        hud.add(2, (pen) => {
          pen.bar({ x: head.x, y }, 74 * k, 7 * k, t, color);
          // Shouted, it need not be written as well.
          if (f.speech.some((line) => line.loud && line.unit === unit.id)) return;
          const name = pen.plate(
            rules.name,
            { x: head.x, y: y - 3 * k },
            { size: 12 * k, color: 0xffffff },
            help
              ? { fill: 0x5c3f3c, edge: HELP }
              : { fill: hostile ? 0x5c1512 : 0x5a3208, edge: hostile ? BRIGHT : SPELL },
          );
          names.push({ ...name, bottom: y + 8 * k, h: name.h + 11 * k });
        });
      }
      warnings.sweep();
      // Where something keeps falling.
      for (const { by, move, at } of f.state.falling) {
        const unit = f.state.units[by];
        const shape = unit && moveOf(f.content, unit, move).shape;
        if (shape?.type !== "spot") continue;
        const color = unit?.team === "monsters" ? DANGER : FRIENDLY;
        under.disc(toPixels(at), shape.radius * UNIT, { color, alpha: 0.14 });
        under.ring(toPixels(at), shape.radius * UNIT, 2, { color, alpha: 0.65 });
      }
      renderer.setWindups(windups);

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

      // On a phone a bubble of the usual size would cover the fight.
      const { clientWidth, clientHeight } = hud.canvas;
      const small = Math.min(k, Math.min(clientWidth, clientHeight) / 370);
      const said = f.speech.flatMap((line) => {
        const head = renderer.headPoint(line.unit);
        const unit = f.state.units[line.unit];
        const casting = f.state.bodies[line.unit]?.move;
        if (!head || !unit) return [];
        const lift =
          casting && moveOf(f.content, unit, casting.id).long ? (line.loud ? 20 : 40) * k : 8 * k;
        return [
          {
            key: line.unit,
            text: line.text,
            at: { x: head.x, y: head.y - lift },
            ink: {
              size: (line.loud ? 18 : 12) * small,
              color: 0x1b1d22,
              weight: line.loud ? 800 : 600,
            },
            box: {
              fill: line.loud ? 0xffd9a0 : 0xfbf7ea,
              edge: 0x1b1d22,
              alpha: 0.97,
              wrap: 160 * small,
              pad: 4,
              tail: true,
            },
          },
        ];
      });
      if (said.length > 0)
        hud.add(4, (pen) =>
          pen.plates(said, [...names, ...renderer.bars, ...renderer.rising], f.top),
        );
    },
  };
}
