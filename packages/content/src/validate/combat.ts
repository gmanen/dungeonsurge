import { buildHolder } from "../jobs.ts";
import type { MoveData, Status } from "../schemas/index.ts";
import type { CheckContext, Checker } from "./context.ts";

/** Everything a move names exists, and its parts fit together. Used for skills and plain attacks. */
export function checkMove({ err, ids }: CheckContext, where: string, move: MoveData): void {
  const status = (what: string, id: string) => {
    if (!ids.statuses.has(id)) err(`${where}: ${what} names unknown status "${id}"`);
  };
  for (const a of move.applies ?? []) status("applies", a.status);
  for (const id of move.cleanses ?? []) status("cleanses", id);
  const { payoff } = move;
  if (payoff) {
    for (const id of payoff.statuses) status("payoff", id);
    for (const a of payoff.applies ?? []) status("payoff", a.status);
    if (payoff.power === undefined && !payoff.applies && !payoff.readies)
      err(`${where}: payoff gives nothing: it needs power, applies or readies`);
    if (move.side === "allies") err(`${where}: a payoff is on an enemy, and this helps allies`);
  }
  if (move.stat !== undefined && !ids.stats.has(move.stat))
    err(`${where}: unknown stat "${move.stat}"`);
  if (move.leaves && !ids.terrains.has(move.leaves.ground))
    err(`${where}: leaves unknown ground "${move.leaves.ground}"`);
  if (move.long && move.shape.type !== "spot")
    err(`${where}: a long spell falls on a spot, so its shape must be "spot"`);
  if (move.side === "allies" && !["single", "circle"].includes(move.shape.type))
    err(`${where}: what helps allies is aimed at one of them ("single") or all near ("circle")`);
  if (move.heals !== undefined && move.side !== "allies" && move.shape.type !== "single")
    err(`${where}: heals, so it needs \`"side": "allies"\``);
}

/** How fights play: every id named exists, every weapon and every companion has a way to fight. */
export const checkCombat: Checker = (ctx) => {
  const { c, err, ids } = ctx;
  const { combat } = c;
  const attacks = new Set(combat.moves.map((m) => m.id));
  if (attacks.size < combat.moves.length) err("combat.moves: two moves have the same id");
  const used = new Set<string>();
  const attack = (where: string, id: string) => {
    used.add(id);
    if (!attacks.has(id)) err(`${where}: unknown move "${id}"`);
  };
  for (const m of combat.moves) {
    if (ids.skills.has(m.id)) err(`combat.moves.${m.id}: a skill has the same id`);
    checkMove(ctx, `combat.moves.${m.id}`, m);
  }

  const styles = new Set(combat.styles.map((s) => s.id));
  if (styles.size < combat.styles.length) err("combat.styles: two styles have the same id");
  for (const s of combat.styles)
    for (const id of [...s.chain, s.strike]) attack(`combat.styles.${s.id}`, id);
  const style = (where: string, id: string) => {
    if (!styles.has(id)) err(`${where}: unknown attack style "${id}" (combat.json styles)`);
  };
  for (const i of c.items) if (i.attack) style(`items.${i.id}`, i.attack.style);
  style("rules.combat.unarmed", c.rules.combat.unarmed.style);
  if (!ids.stats.has(c.rules.combat.unarmed.stat))
    err(`rules.combat.unarmed: unknown stat "${c.rules.combat.unarmed.stat}"`);
  for (const m of c.monsters) attack(`monsters.${m.id}.attack`, m.attack.move);
  for (const id of attacks) if (!used.has(id)) err(`combat.moves.${id}: nobody uses it`);

  // Whoever comes along as a companion needs to know how to behave.
  const presets = new Map(c.presets.map((p) => [p.id, p]));
  const skills = new Map(c.skills.map((s) => [s.id, s]));
  const described = new Set<string>();
  for (const p of combat.companions) {
    const where = `combat.companions.${p.preset}`;
    if (described.has(p.preset)) err(`${where}: listed twice`);
    described.add(p.preset);
    const build = presets.get(p.preset);
    if (!build) {
      err(`${where}: unknown preset`);
      continue;
    }
    for (const [kind, lines] of Object.entries(p.lines))
      checkRecorded(ctx, `${where}.lines.${kind}`, lines);
    if (p.attack === undefined) continue;
    const skill = skills.get(p.attack);
    if (!skill?.move) err(`${where}: attacks with "${p.attack}", which is not an active skill`);
    else if (!(p.attack in build.skills)) err(`${where}: has not learned "${p.attack}"`);
  }
  for (const p of c.presets)
    if (buildHolder(c, p) === "companion" && !described.has(p.id))
      err(`presets.${p.id}: is a companion, so it needs an entry in combat.json companions`);

  const wanted = new Set(
    c.skills.flatMap((s) => [
      ...(s.move?.payoff?.statuses ?? []),
      ...(s.use?.when === "answer" ? s.use.statuses : []),
    ]),
  );
  for (const { id, move } of c.skills)
    for (const kind of ["ask", "chant", "release", "broken"] as const)
      checkRecorded(ctx, `skills.${id}.move.long.${kind}`, move?.long?.[kind]);
  for (const s of c.statuses) checkCallouts(ctx, s, wanted.has(s.id));
};

/** A recorded line names nobody, since who is in the party depends on the run, and has no blank to fill in. */
function checkRecorded({ c, err }: CheckContext, where: string, lines: readonly string[] = []) {
  for (const line of lines) {
    const named = c.presets.find((p) => new RegExp(`\\b${p.name}\\b`, "i").test(line));
    if (named) err(`${where}: "${line}" names ${named.name}, who may not be in the party`);
    if (/[{}]/.test(line)) err(`${where}: "${line}" has a blank to fill in, but it is a recording`);
  }
}

/** Every status somebody pays off on has lines, and lines only use the target's name. */
function checkCallouts({ err }: CheckContext, status: Status, wanted: boolean): void {
  const where = `statuses.${status.id}`;
  if (wanted && !status.callouts)
    err(`${where}: skills pay off on it, so it needs callouts (setup and payoff lines)`);
  for (const [kind, lines] of Object.entries(status.callouts ?? {}))
    for (const line of lines)
      for (const [, name] of line.matchAll(/\{(\w*)\}/g))
        if (name !== "target")
          err(`${where}.callouts.${kind}: unknown placeholder "{${name}}" in "${line}"`);
}
