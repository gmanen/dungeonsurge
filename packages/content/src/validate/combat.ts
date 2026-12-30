import { skillsOf } from "../families.ts";
import type { MoveData, Status } from "../schemas/index.ts";
import type { CheckContext, Checker } from "./context.ts";

/** Everything a move names exists, and its parts fit together. Used for skills and plain attacks. */
export function checkMove({ c, err, ids }: CheckContext, where: string, move: MoveData): void {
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
  if (move.look !== undefined && !ids.looks.has(move.look))
    err(`${where}: unknown look "${move.look}" (looks.json)`);
  for (const id of move.then ?? []) {
    const next = c.combat.moves.find((m) => m.id === id);
    if (!next) err(`${where}: then names unknown move "${id}" (combat.json moves)`);
    else if (next.then) err(`${where}: "${id}" follows it, so it can't have a \`then\` of its own`);
    else if (next.side !== move.side) err(`${where}: "${id}" follows it, but is for another side`);
  }
  if (move.long && move.shape.type !== "spot")
    err(`${where}: a long spell falls on a spot, so its shape must be "spot"`);
  if (move.parry) {
    status("parry", move.parry.leaves.status);
    if (move.power !== 0) err(`${where}: a parry strikes nobody, so its power is 0`);
  }
  if (move.bursts && (move.shape.type !== "line" || move.shape.through))
    err(`${where}: only a shot that stops at somebody ("line", not through) bursts`);
  if (move.repeats && move.shape.type !== "spot")
    err(`${where}: only what falls on a spot repeats`);
  if (move.side === "allies" && !["single", "circle"].includes(move.shape.type))
    err(`${where}: what helps allies is aimed at one of them ("single") or all near ("circle")`);
  const { calls, climbs } = move;
  if (calls) {
    const called = c.monsters.find((m) => m.id === calls.monster);
    if (!called) err(`${where}: calls unknown monster "${calls.monster}"`);
    else if (skillsOf(called).some((id) => c.skills.find((s) => s.id === id)?.move?.calls))
      err(
        `${where}: calls "${calls.monster}", which calls others itself: there would be no end to them`,
      );
  }
  if (climbs) {
    const lands = c.combat.moves.find((m) => m.id === climbs.lands);
    if (!lands) err(`${where}: comes down with unknown move "${climbs.lands}" (combat.json moves)`);
    else if (lands.shape.type !== "circle")
      err(`${where}: comes down with "${climbs.lands}", which must strike all round ("circle")`);
  }
  if (move.heals !== undefined && move.side !== "allies")
    err(`${where}: heals, so it needs \`"side": "allies"\``);
}

/** How fights play: every id named exists, every weapon has a way to fight. */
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
    if (m.climbs || m.calls) err(`combat.moves.${m.id}: only a skill calls others or climbs`);
    for (const id of m.then ?? []) used.add(id);
  }
  for (const { id, job, move } of c.skills) {
    for (const next of move?.then ?? []) used.add(next);
    if (move?.climbs) used.add(move.climbs.lands);
    if (job !== undefined && (move?.climbs || move?.calls))
      err(`skills.${id}: only monsters call others or climb`);
  }

  if (combat.minds.takeOn > combat.minds.leash)
    err("combat.minds: takeOn is farther than the leash, so companions would turn back at once");

  for (const id of combat.answers.together.statuses)
    if (!ids.statuses.has(id)) err(`combat.answers.together: unknown status "${id}"`);

  const { party, alone } = combat.attackers;
  for (const [who, limits] of Object.entries({ party, alone }))
    if (limits.onOne > limits.total)
      err(`combat.attackers.${who}: more blows on one character (onOne) than in all (total)`);
  if (alone.onOne > party.onOne || alone.apart < party.apart)
    err("combat.attackers: somebody alone would face more at once than a party");

  for (const w of c.weapons) {
    const where = `weapons.${w.id}`;
    for (const id of [...w.basic, w.strike]) attack(where, id);
    if (w.heavy !== undefined) attack(where, w.heavy);
    if (w.special === undefined) continue;
    attack(where, w.special);
    if (combat.moves.some((m) => m.id === w.special && m.cooldown === undefined))
      err(`${where}: its special attack "${w.special}" needs a cooldown`);
  }
  const allowed = new Set([c.rules.combat.unarmed.type, ...c.jobs.flatMap((j) => j.weapons)]);
  for (const id of ids.weapons)
    if (!allowed.has(id)) err(`weapons.${id}: no job lets anybody fight with it (jobs.json)`);
  if (!ids.weapons.has(c.rules.combat.unarmed.type))
    err(`rules.combat.unarmed: unknown type of weapon "${c.rules.combat.unarmed.type}"`);
  checkChained(ctx);
  if (!ids.stats.has(c.rules.combat.unarmed.stat))
    err(`rules.combat.unarmed: unknown stat "${c.rules.combat.unarmed.stat}"`);
  for (const f of c.families) if (f.manner.rises?.blow) used.add(f.manner.rises.blow.move);
  for (const m of c.monsters) attack(`monsters.${m.id}.attack`, m.attack.move);
  for (const id of attacks) if (!used.has(id)) err(`combat.moves.${id}: nobody uses it`);

  const wanted = new Set(
    c.skills.flatMap((s) => [
      ...(s.move?.payoff?.statuses ?? []),
      ...(s.use?.when === "answer" ? s.use.statuses : []),
    ]),
  );
  for (const s of c.statuses) checkCallouts(ctx, s, wanted.has(s.id));
};

/** Each blow of a monster can be dodged, those that follow one another by themselves too. */
function checkChained({ c, err }: CheckContext): void {
  const { attackers, dashSpeed, moves, player } = c.combat;
  const dodge = player.dodge.seconds + player.dodge.cooldown;
  if (attackers.chained < dodge)
    err(`combat.attackers: chained is shorter than the ${dodge} s a dodge takes to be ready again`);
  for (const { id, pressure } of c.difficulties)
    if (attackers.party.apart * pressure.apart < dodge)
      err(
        `difficulties.${id}: blows fall closer together than the ${dodge} s a dodge takes to be ready again`,
      );
  const theirs = new Set([
    ...c.monsters.flatMap((m) => [m.attack.move, ...skillsOf(m)]),
    ...c.elites.flatMap((e) => e.extraSkills),
    ...c.encounters.flatMap((e) =>
      [e, ...(e.waves ?? [])].flatMap((w) => w.monsters.flatMap((m) => m.elite?.extraSkills ?? [])),
    ),
  ]);
  const all: Array<{ id: string; move: MoveData | undefined }> = [
    ...moves.map((m) => ({ id: m.id, move: m })),
    ...c.skills.map((s) => ({ id: s.id, move: s.move })),
  ];
  for (const { id, move } of all) {
    if (!theirs.has(id)) continue;
    let before = move;
    for (const next of move?.then ?? []) {
      const after = moves.find((m) => m.id === next);
      if (!before || !after) break;
      const rush = before.shape.type === "dash" ? before.shape.length / dashSpeed : 0;
      const gap = rush + before.recover + after.windup;
      if (gap < dodge - 1e-9)
        err(
          `combat.moves.${next}: falls ${gap.toFixed(2)} s after the blow before it in "${id}", but a dodge takes ${dodge} s to be ready again`,
        );
      before = after;
    }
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
