/**
 * `pnpm sim:brawl`: plays the fully action fights on autoplay with every trio
 * of companions, and counts the party moments that came up by themselves
 * (nothing in the rules knows about them), so that we can see whether they
 * happen, and whether they happen too often.
 */
import {
  indexContent,
  loadContent,
  type CharacterBuild,
  type Content,
} from "@dungeonsurge/content";
import {
  autoBrawlInput,
  createBrawl,
  createRng,
  longCast,
  stepBrawl,
  type BrawlState,
} from "@dungeonsurge/core";

export interface BrawlReport {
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

/** A second front counts once it has lasted this long. */
const FRONT_SECONDS = 5;

export function playBrawl(
  content: Content,
  setup: { fight: string; leader: CharacterBuild; companions: CharacterBuild[]; seed: number },
  limit = 240,
): BrawlReport {
  let state = createBrawl(content, setup);
  const rng = createRng(setup.seed + 7919);
  const r: BrawlReport = {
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
  const dt = content.brawl.tickSeconds;
  let front = 0;
  let guard: "none" | "seen" = "none";
  while (state.combat.winner === null && state.time < limit) {
    const step = stepBrawl(content, state, autoBrawlInput(content, state, rng));
    state = step.state;
    const shielded = new Map<string, Set<string>>();
    for (const e of step.events) {
      const by = "unit" in e ? state.combat.units[e.unit] : undefined;
      if (e.type === "moveStarted") {
        if (by?.role === "leader") r.playerMoves++;
        else r.otherMoves++;
        if (content.brawl.moves.find((m) => m.id === e.move)?.long) {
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
        const move = content.brawl.moves.find((m) => m.id === e.move);
        if (by?.team === "monsters" && move && move.power >= content.brawl.minds.bigBlow)
          r.bigBlows++;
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
  return { ...r, won: state.combat.winner === "players", seconds: state.time };
}

const away = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);
const standing = (s: BrawlState, team: string) =>
  Object.values(s.combat.units).filter((u) => u.team === team && !u.downed);

/** Somebody in a long spell has enemies after them, and an ally stands guard within reach. */
function isGuarded(content: Content, s: BrawlState): boolean {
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
function hasSecondFront(content: Content, s: BrawlState): boolean {
  const { secondFront } = content.brawl.minds;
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

function main(argv: string[]): void {
  const content = loadContent();
  const index = indexContent(content);
  const seeds = Number(argv[argv.indexOf("--seeds") + 1]) || 6;
  const preset = (id: string) => {
    const build = index.presets.get(id);
    if (!build) throw new Error(`unknown preset "${id}"`);
    return build;
  };
  const everyone = content.brawl.companions.map((c) => c.preset);
  console.log("Per fight, on average. Moments are counted, never scripted.\n");
  console.log(
    "fight         without   won  secs  down | you/min others/min | answers opens payoffs lines | spells guarded fell | fronts | big huddles",
  );
  for (const fight of content.brawl.fights)
    for (const left of everyone) {
      const companions = everyone.filter((id) => id !== left).map(preset);
      const runs = Array.from({ length: seeds }, (_, i) =>
        playBrawl(content, {
          fight: fight.id,
          leader: preset(fight.leader),
          companions,
          seed: i + 1,
        }),
      );
      const mean = (of: (r: BrawlReport) => number) =>
        runs.reduce((sum, r) => sum + of(r), 0) / runs.length;
      const cell = (n: number, width: number, digits = 1) => n.toFixed(digits).padStart(width);
      console.log(
        [
          fight.id.padEnd(13),
          preset(left).name.padEnd(7),
          `${Math.round(mean((r) => (r.won ? 100 : 0)))}%`.padStart(5),
          cell(
            mean((r) => r.seconds),
            5,
            0,
          ),
          cell(
            mean((r) => r.downed),
            5,
          ),
          "|",
          cell(
            mean((r) => (r.playerMoves * 60) / r.seconds),
            7,
            0,
          ),
          cell(
            mean((r) => (r.otherMoves * 60) / r.seconds),
            10,
            0,
          ),
          "|",
          cell(
            mean((r) => r.answers),
            7,
          ),
          cell(
            mean((r) => r.openings),
            5,
          ),
          cell(
            mean((r) => r.paidOff),
            7,
          ),
          cell(
            mean((r) => r.lines),
            5,
          ),
          "|",
          cell(
            mean((r) => r.spells),
            6,
          ),
          cell(
            mean((r) => r.guarded),
            7,
          ),
          cell(
            mean((r) => r.released),
            4,
          ),
          "|",
          cell(
            mean((r) => r.fronts),
            6,
          ),
          "|",
          cell(
            mean((r) => r.bigBlows),
            3,
          ),
          cell(
            mean((r) => r.huddles),
            7,
          ),
        ].join(" "),
      );
    }
}

if (process.argv[1]?.endsWith("brawl.ts")) main(process.argv.slice(2));
