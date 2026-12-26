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
  dangers,
  foesOf,
  hunters,
  isReady,
  leader,
  longCast,
  moveOf,
} from "./context.ts";
import { wayOut } from "./minds.ts";
import { reaches, reachOf } from "./reach.ts";
import type { CombatInput, CombatState, Unit } from "./types.ts";

/** Seconds before it reacts to a blow on its way, and the share of blows it notices at all. */
const REACTION = 0.3;
const NOTICES = 0.7;
/** Chance a tick to use a skill whose moment it is. */
const USES = 0.06;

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
  if (foes.length === 0) return {};
  const go = (to: Vec) => heading(s.arena, body.pos, to, content.combat.bodyRadius);

  const [danger] = dangers(content, s, "players");
  if (danger && danger.move.windup - danger.left > REACTION * 2) {
    const out = wayOut({ s, content }, body.pos, danger);
    if (out) return { move: go(out), dodge: notices > 0 && danger.left < 0.8 };
  }
  for (const foe of foes) {
    const other = bodyOf(s, foe.id);
    if (!other.move || other.move.struck) continue;
    const move = moveOf(content, foe, other.move.id);
    const left = other.move.hitsAt - s.time;
    // Notices a blow once, as it is about to land.
    if (left > 0.25 || left <= 0.25 - content.combat.tickSeconds) continue;
    if (move.windup > REACTION && reaches(content, move, other, body.pos, other.move.at))
      if (rng.chance(notices)) return { move: sub(body.pos, other.pos), dodge: true };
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
  if (clear && away < reach + 0.05) input.attack = true;
  if (body.move || body.buffer) return input;

  const opened = s.opening && s.units[s.opening.on];
  if (s.opening && opened && !opened.downed && rng.chance(USES / 2)) {
    const { pos } = bodyOf(s, opened.id);
    const { skill } = s.opening;
    if (distance(pos, body.pos) < reachOf(moveOf(content, player, skill)))
      return { ...input, aim: pos, skill };
  }
  for (const skill of player.loadout) {
    if (!isReady(s, body, skill)) continue;
    const move = moveOf(content, player, skill);
    const good =
      move.side === "allies" ? helps(s, player, move) : clear && isWorth(s, player, target, move);
    if (good && rng.chance(USES)) return { ...input, skill };
  }
  return input;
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
  const around = move.shape.type === "spot" ? at : pos;
  const wide = move.shape.type === "spot" ? move.shape.radius : reachOf(move);
  const near = foesOf(s, player).filter((f) => distance(bodyOf(s, f.id).pos, around) <= wide);
  return near.length >= 2 || foesOf(s, player).length === 1;
}

function nearest(s: CombatState, to: Unit, units: Unit[]): Unit | undefined {
  const { pos } = bodyOf(s, to.id);
  const away = (u: Unit) => distance(bodyOf(s, u.id).pos, pos);
  return [...units].sort((a, b) => away(a) - away(b))[0];
}
