/**
 * Plays the player's character in simulations and tests, about as well as
 * somebody who knows the game: it notices things late, and misses some.
 */
import type { Content, Move } from "@dungeonsurge/content";
import type { Rng } from "../rng.ts";
import { add, angleTo, distance, fromAngle, scale, sub, type Vec } from "../space.ts";
import { heading, wallBetween } from "./arena.ts";
import {
  bodyOf,
  characters,
  foesOf,
  hunters,
  isReady,
  leader,
  longCast,
  moveOf,
} from "./context.ts";
import { canParry } from "./moves.ts";
import { isBig, perils, safePlace } from "./peril.ts";
import { reaches, reachOf } from "./reach.ts";
import type { CombatInput, CombatState, Unit } from "./types.ts";

/** Seconds before it reacts to a blow on its way, and the share of blows it notices at all. */
const REACTION = 0.3;
const NOTICES = 0.7;
/** Chance a tick to use a skill whose moment it is. */
const USES = 0.06;

/** Share of the time it holds the attack button for heavy blows rather than tapping it, and of the blows it notices that it parries when it can. */
const HOLDS = 0.35;
const PARRIES = 0.5;

/** Whose hands it plays with. */
export interface Hands {
  /** Share of the blows on their way it notices (default 0.7). With 0 it never dodges, and only walks away from what is long announced. */
  notices?: number;
  /** Share of the time it does nothing at all: looks for a button, or at the wrong thing (default 0). */
  idles?: number;
  /** How far off it walks from where it means to go, in degrees to either side (default 0). */
  strays?: number;
}

/** Seconds somebody clumsy stands still, or walks the same wrong way, before they think again. */
const SPELL = 1.1;
/** Between 0 and 1, another each spell: the fight's own dice stay as they are. */
const luck = (time: number, salt: number): number => {
  const n = Math.sin((Math.floor(time / SPELL) + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return n - Math.floor(n);
};

export function autoInput(
  content: Content,
  s: CombatState,
  rng: Rng,
  hands: Hands = {},
): CombatInput {
  if (luck(s.time, 1) < (hands.idles ?? 0)) return {};
  const input = playedWell(content, s, rng, hands.notices ?? NOTICES);
  const off = ((hands.strays ?? 0) * Math.PI) / 180;
  if (!input.move || off === 0) return input;
  const way = angleTo({ x: 0, y: 0 }, input.move) + off * (2 * luck(s.time, 2) - 1);
  return { ...input, move: scale(fromAngle(way), distance({ x: 0, y: 0 }, input.move)) };
}

function playedWell(content: Content, s: CombatState, rng: Rng, notices: number): CombatInput {
  const player = leader(s);
  if (!player || player.downed) return {};
  const body = bodyOf(s, player.id);
  const foes = foesOf(s, player);
  const go = (to: Vec) => heading(s.arena, body.pos, to, content.combat.bodyRadius);

  const big = perils({ s, content }, "players").filter((b) => isBig(content, b));
  const [danger] = big;
  if (danger && danger.move.windup - danger.left > REACTION * 2) {
    const out = danger.hits(body.pos, 0.2) ? safePlace({ s, content }, player, big) : null;
    if (out) return { move: go(out), dodge: notices > 0 && danger.left < 0.8 };
  }
  if (foes.length === 0) return {};
  for (const foe of foes) {
    const other = bodyOf(s, foe.id);
    if (!other.move || other.move.struck) continue;
    const move = moveOf(content, foe, other.move.id);
    const left = other.move.hitsAt - s.time;
    // Notices a blow once, as it is about to land.
    if (left > 0.25 || left <= 0.25 - content.combat.tickSeconds) continue;
    if (move.windup > REACTION && reaches(content, move, other, body.pos, other.move.at))
      if (rng.chance(notices)) {
        const ready = parries(content, s, player) && canParry(move);
        if (ready && rng.chance(PARRIES)) return { aim: other.pos, special: true };
        return { move: sub(body.pos, other.pos), dodge: true };
      }
  }

  // Goes to an ally in a long spell who has enemies on them, else fights whoever is near.
  const caster = characters(s).find((c) => longCast(content, s, c.id));
  const after = caster ? hunters(s, caster.id) : [];
  const target = nearest(s, player, after.length > 0 ? after : foes);
  if (!target) return {};
  const at = bodyOf(s, target.id).pos;
  const away = distance(body.pos, at);
  const clear = !wallBetween(s.arena, body.pos, at);
  const reach = Math.max(...player.chain.map((id) => reachOf(moveOf(content, player, id))));
  const shoots = reach > 4;
  const input: CombatInput = { aim: at };
  if (!clear || away > reach * 0.8) input.move = go(at);
  else if (shoots && away < 2)
    input.move = go(add(body.pos, scale(fromAngle(angleTo(at, body.pos)), 2)));
  if (clear && away < reach + 0.05) {
    // Taps, or keeps the button down for a while: then its weapon strikes its heavy blow.
    const holds = player.heavy !== undefined && luck(s.time, 3) < HOLDS;
    input.attack = holds || player.heavy === undefined || !body.press;
  }
  if (body.move || body.buffer) return input;

  const opened = s.opening && s.units[s.opening.on];
  if (s.opening && opened && !opened.downed && rng.chance(USES / 2)) {
    const { pos } = bodyOf(s, opened.id);
    const { skill } = s.opening;
    if (distance(pos, body.pos) < reachOf(moveOf(content, player, skill)))
      return { ...input, aim: pos, ...(skill === player.heavy ? { attack: true } : { skill }) };
  }
  for (const id of [...player.loadout, ...(player.special ? [player.special] : [])]) {
    if (!isReady(s, body, id)) continue;
    const move = moveOf(content, player, id);
    if (move.parry) continue;
    const good =
      move.side === "allies" ? helps(s, player, move) : clear && isWorth(s, player, target, move);
    if (good && rng.chance(USES))
      return { ...input, ...(id === player.special ? { special: true } : { skill: id }) };
  }
  return input;
}

/** Whether the player's weapon can parry now. */
function parries(content: Content, s: CombatState, player: Unit): boolean {
  const { special } = player;
  if (!special || !isReady(s, bodyOf(s, player.id), special)) return false;
  return moveOf(content, player, special).parry !== undefined;
}

/** Whether something that helps allies is worth it now. */
function helps(s: CombatState, player: Unit, move: Move): boolean {
  const { pos } = bodyOf(s, player.id);
  if (move.heals)
    return characters(s).some(
      (c) =>
        c.hp < c.maxHp * 0.5 &&
        (c.id === player.id || distance(bodyOf(s, c.id).pos, pos) <= reachOf(move)),
    );
  const has = move.applies?.some((a) => player.statuses.some((x) => x.status === a.status));
  return !has && hunters(s, player.id).length > 0;
}

/** Whether a blow is worth its wait on this enemy: it pays off, or strikes several. */
function isWorth(s: CombatState, player: Unit, target: Unit, move: Move): boolean {
  const { pos } = bodyOf(s, player.id);
  const at = bodyOf(s, target.id).pos;
  const away = distance(pos, at);
  if (away > reachOf(move)) return false;
  if (move.shape.type === "dash") return away > 2;
  if (move.payoff && target.statuses.some((x) => move.payoff?.statuses.includes(x.status)))
    return true;
  if (move.power === 0) return hunters(s, player.id).length <= 1;
  if (move.shape.type === "line") return true;
  const { shape } = move;
  const around = shape.type === "spot" || shape.type === "wall" ? at : pos;
  const wide =
    shape.type === "spot" ? shape.radius : shape.type === "wall" ? shape.length / 2 : reachOf(move);
  const near = foesOf(s, player).filter((f) => distance(bodyOf(s, f.id).pos, around) <= wide);
  return near.length >= 2 || foesOf(s, player).length === 1;
}

function nearest(s: CombatState, to: Unit, units: Unit[]): Unit | undefined {
  const { pos } = bodyOf(s, to.id);
  const away = (u: Unit) => distance(bodyOf(s, u.id).pos, pos);
  return [...units].sort((a, b) => away(a) - away(b))[0];
}
