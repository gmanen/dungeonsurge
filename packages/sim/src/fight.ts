/**
 * `pnpm sim`: fights on autoplay, and what happened in them. The party
 * moments are counted, never scripted (nothing in the rules knows about
 * them), so that we can see whether they happen, and whether too often.
 */
import type { Content } from "@dungeonsurge/content";
import {
  autoInput,
  createCombat,
  createRng,
  encounterSetup,
  longCast,
  moveOf,
  standing,
  stepCombat,
  type CombatSetup,
  type CombatState,
} from "@dungeonsurge/core";
import type { PartyChoice } from "./options.ts";
import { oneDecimal, percent, type Column } from "./table.ts";

export interface FightReport {
  won: boolean;
  seconds: number;
  downed: number;
  /** Moves started by the player's character, and by everybody else together. */
  playerMoves: number;
  otherMoves: number;
  answers: number;
  openings: number;
  paidOff: number;
  /** Lines said, long spells' own words left out. */
  lines: number;
  /** Long spells begun, those with enemies on the caster and an ally on guard, and those that fell. */
  spells: number;
  guarded: number;
  released: number;
  /** Stretches of 5 s or more with a companion holding two enemies away from the player's own fight. */
  fronts: number;
  /** Big blows, and those that found two characters or more behind one shield. */
  bigBlows: number;
  huddles: number;
}

/** A fight still going on after this long counts as lost. */
export const MAX_SECONDS = 240;

/** A second front counts once it has lasted this long. */
const FRONT_SECONDS = 5;

/** Plays one fight, everybody on autoplay, for `limit` seconds at most. */
export function playFight(content: Content, setup: CombatSetup, limit = MAX_SECONDS): FightReport {
  let state = createCombat(content, setup);
  const rng = createRng(setup.seed + 7919);
  const r: FightReport = {
    won: false,
    seconds: 0,
    downed: 0,
    playerMoves: 0,
    otherMoves: 0,
    answers: 0,
    openings: 0,
    paidOff: 0,
    lines: 0,
    spells: 0,
    guarded: 0,
    released: 0,
    fronts: 0,
    bigBlows: 0,
    huddles: 0,
  };
  const dt = content.combat.tickSeconds;
  let front = 0;
  let guard: "none" | "seen" = "none";
  while (state.winner === null && state.time < limit) {
    const step = stepCombat(content, state, autoInput(content, state, rng));
    state = step.state;
    const shielded = new Map<string, Set<string>>();
    for (const e of step.events) {
      const by = "unit" in e ? state.units[e.unit] : undefined;
      if (e.type === "moveStarted") {
        if (by?.role === "leader") r.playerMoves++;
        else r.otherMoves++;
        if (by && moveOf(content, by, e.move).long) {
          r.spells++;
          guard = "none";
        }
      } else if (e.type === "answered") r.answers++;
      else if (e.type === "opened") r.openings++;
      else if (e.type === "paidOff" && by?.role === "leader") r.paidOff++;
      else if (e.type === "downed" && by?.team === "players") r.downed++;
      else if (e.type === "said") {
        if (e.kind === "release") r.released++;
        if (!["ask", "chant", "release", "broken"].includes(e.kind)) r.lines++;
      } else if (e.type === "moveStruck") {
        if (by?.team !== "monsters") continue;
        if (moveOf(content, by, e.move).power >= content.combat.minds.bigBlow) r.bigBlows++;
      } else if (e.type === "shielded") {
        const behind = shielded.get(e.by) ?? new Set<string>([e.by]);
        shielded.set(e.by, behind.add(e.unit));
      }
    }
    if ([...shielded.values()].some((x) => x.size >= 2)) r.huddles++;
    if (guard === "none" && isGuarded(content, state)) {
      guard = "seen";
      r.guarded++;
    }
    const before = front;
    front = hasSecondFront(content, state) ? front + dt : Math.max(0, front - dt * 2);
    if (before < FRONT_SECONDS && front >= FRONT_SECONDS) r.fronts++;
    if (front > FRONT_SECONDS + 1) front = FRONT_SECONDS + 1;
  }
  return { ...r, won: state.winner === "players", seconds: state.time };
}

const away = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);

/** Somebody in a long spell has enemies after them, and an ally stands guard within reach. */
function isGuarded(content: Content, s: CombatState): boolean {
  return standing(s, "players").some((caster) => {
    if (!longCast(content, s, caster.id)) return false;
    const pos = s.bodies[caster.id]?.pos;
    return (
      pos !== undefined &&
      standing(s, "monsters").some((m) => s.bodies[m.id]?.target === caster.id) &&
      standing(s, "players").some((c) => {
        const body = s.bodies[c.id];
        return body?.plan?.kind === "cover" && away(body.pos, pos) < 2.5;
      })
    );
  });
}

/** The player has a fight of their own, and a companion holds two enemies in another place. */
function hasSecondFront(content: Content, s: CombatState): boolean {
  const { secondFront } = content.combat.minds;
  const player = standing(s, "players").find((u) => u.role === "leader");
  const at = player && s.bodies[player.id]?.pos;
  if (!at) return false;
  const foes = standing(s, "monsters").map((m) => ({ id: m.id, pos: s.bodies[m.id]?.pos ?? at }));
  if (!foes.some((f) => away(f.pos, at) < 2.5)) return false;
  return standing(s, "players").some((c) => {
    const pos = s.bodies[c.id]?.pos;
    if (!pos || c.role === "leader" || away(pos, at) < secondFront) return false;
    return foes.filter((f) => away(f.pos, pos) < 3 && away(f.pos, at) >= secondFront).length >= 2;
  });
}

/** One party's fights in one encounter: every number is the mean of the fights'. */
export interface PairingSummary extends Omit<FightReport, "won"> {
  encounter: string;
  party: string;
  fights: number;
  winRate: number;
}

export function playPairing(
  content: Content,
  options: {
    encounter: string;
    party: PartyChoice;
    seeds: number;
  },
): PairingSummary {
  const { encounter, party, seeds } = options;
  const reports = Array.from({ length: seeds }, (_, i) =>
    playFight(content, encounterSetup(content, { encounter, party: party.builds, seed: i + 1 })),
  );
  return { encounter, party: party.id, fights: seeds, ...summarize(reports) };
}

export function summarize(
  reports: readonly FightReport[],
): Omit<PairingSummary, "encounter" | "party" | "fights"> {
  const mean = (of: (r: FightReport) => number) =>
    reports.reduce((sum, r) => sum + of(r), 0) / Math.max(1, reports.length);
  return {
    winRate: mean((r) => (r.won ? 1 : 0)),
    seconds: mean((r) => r.seconds),
    downed: mean((r) => r.downed),
    playerMoves: mean((r) => r.playerMoves),
    otherMoves: mean((r) => r.otherMoves),
    answers: mean((r) => r.answers),
    openings: mean((r) => r.openings),
    paidOff: mean((r) => r.paidOff),
    lines: mean((r) => r.lines),
    spells: mean((r) => r.spells),
    guarded: mean((r) => r.guarded),
    released: mean((r) => r.released),
    fronts: mean((r) => r.fronts),
    bigBlows: mean((r) => r.bigBlows),
    huddles: mean((r) => r.huddles),
  };
}

export function fightColumns(encounters: readonly string[], parties: readonly string[]): Column[] {
  const widest = (ids: readonly string[]) => Math.max(0, ...ids.map((id) => id.length));
  const number = (title: string, help: string): Column => ({ title, right: true, help });
  return [
    { title: "Encounter", width: widest(encounters) },
    { title: "Party", width: widest(parties) },
    number("Won", "fights won"),
    number("Secs", "seconds a fight lasts"),
    number("Down", "characters downed per fight"),
    number("You/min", "moves the player's character starts per minute"),
    number("Rest/min", "moves everybody else starts per minute, together"),
    number("Answers", "times a companion followed up on the player's setup, per fight"),
    number("Opens", "times a companion opened an enemy for the player, per fight"),
    number("Payoffs", "payoffs of the player's skills, per fight"),
    number("Lines", "lines companions said, per fight"),
    number("Spells", "long spells begun, guarded by an ally, and finished, per fight"),
    number("Fronts", "times a companion held a second front for 5 seconds, per fight"),
    number("Big", "big blows of monsters, and those met by several behind one shield, per fight"),
  ];
}

export function fightRow(s: PairingSummary): string[] {
  const perMinute = (moves: number) => String(Math.round((moves * 60) / Math.max(1, s.seconds)));
  return [
    s.encounter,
    s.party,
    percent(s.winRate),
    String(Math.round(s.seconds)),
    oneDecimal(s.downed),
    perMinute(s.playerMoves),
    perMinute(s.otherMoves),
    oneDecimal(s.answers),
    oneDecimal(s.openings),
    oneDecimal(s.paidOff),
    oneDecimal(s.lines),
    [s.spells, s.guarded, s.released].map(oneDecimal).join("/"),
    oneDecimal(s.fronts),
    [s.bigBlows, s.huddles].map(oneDecimal).join("/"),
  ];
}
