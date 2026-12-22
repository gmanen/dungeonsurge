/**
 * Plays the player's character in simulations and tests, about as well as
 * somebody who knows the game: it notices things late, and misses some.
 */
import type { Content } from "@dungeonsurge/content";
import { distance } from "../action/space.ts";
import type { Unit } from "../combat/types.ts";
import type { Rng } from "../rng.ts";
import {
  bodyOf,
  brawlMove,
  characters,
  dangers,
  hunters,
  isReady,
  leader,
  longCast,
  monsters,
} from "./context.ts";
import { wayOut } from "./minds.ts";
import { heading, reaches, reachOf, sub } from "./space.ts";
import type { BrawlInput, BrawlState } from "./types.ts";

/** Seconds before it reacts to a blow on its way, and the share of blows it notices at all. */
const REACTION = 0.3;
const NOTICES = 0.7;

export function autoBrawlInput(content: Content, s: BrawlState, rng: Rng): BrawlInput {
  const player = leader(s);
  if (!player || player.downed) return {};
  const body = bodyOf(s, player.id);
  const foes = monsters(s);
  if (foes.length === 0) return {};
  const go = (to: { x: number; y: number }) =>
    heading(s.combat.arena, body.pos, to, content.brawl.bodyRadius);

  const [danger] = dangers(content, s, "players");
  if (danger && danger.move.windup - danger.left > REACTION * 2) {
    const out = wayOut({ s, content }, body.pos, danger);
    if (out) return { move: go(out), dodge: danger.left < 0.8 };
  }
  for (const foe of foes) {
    const other = bodyOf(s, foe.id);
    if (!other.move || other.move.struck) continue;
    const move = brawlMove(content, other.move.id);
    const left = other.move.hitsAt - s.time;
    // Notices a blow once, as it is about to land.
    if (left > 0.25 || left <= 0.25 - content.brawl.tickSeconds) continue;
    if (move.windup > REACTION && reaches(content.brawl, move, other, body.pos)) {
      if (rng.chance(NOTICES)) return { move: sub(body.pos, other.pos), dodge: true };
    }
  }

  // Goes to an ally in a long spell who has enemies on them, else fights whoever is near.
  const caster = characters(s).find((c) => longCast(content, s, c.id));
  const after = caster ? hunters(s, caster.id) : [];
  const target = nearest(s, player, after.length > 0 ? after : foes);
  if (!target) return {};
  const at = bodyOf(s, target.id).pos;
  const away = distance(body.pos, at);
  const opened = s.opening && s.combat.units[s.opening.on];
  const input: BrawlInput = { aim: at };
  if (away > 1.3) input.move = go(at);
  if (away < 1.7) input.attack = true;

  for (const skill of player.loadout) {
    if (!isReady(s, body, skill) || body.move || body.buffer) continue;
    const move = brawlMove(content, skill);
    const near = foes.filter((f) => distance(bodyOf(s, f.id).pos, body.pos) <= reachOf(move));
    const good = move.heals
      ? player.hp < player.maxHp * 0.5
      : move.payoff
        ? target.statuses.some((x) => move.payoff?.statuses.includes(x.status)) && away < 1.8
        : move.shape.type === "dash"
          ? away > 2 && away < reachOf(move)
          : move.power === 0
            ? after.length >= 2 || near.length >= 4
            : near.length >= 2;
    if (good && rng.chance(0.06)) return { ...input, skill };
  }
  if (opened && !opened.downed && s.opening && distance(bodyOf(s, opened.id).pos, body.pos) < 2)
    return {
      aim: bodyOf(s, opened.id).pos,
      ...(rng.chance(0.03) ? { skill: s.opening.skill } : {}),
    };
  return input;
}

function nearest(s: BrawlState, to: Unit, units: Unit[]): Unit | undefined {
  const { pos } = bodyOf(s, to.id);
  const away = (u: Unit) => distance(bodyOf(s, u.id).pos, pos);
  return [...units].sort((a, b) => away(a) - away(b))[0];
}
