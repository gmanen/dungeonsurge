import type { Checker } from "./context.ts";

/** The fully action fight: every id it names exists, and everyone in a fight has a way to play. */
export const checkBrawl: Checker = ({ c, err, ids }) => {
  const b = c.brawl;
  const moves = new Map(b.moves.map((m) => [m.id, m]));
  if (moves.size < b.moves.length) err("brawl.moves: two moves have the same id");
  const move = (where: string, id: string) => {
    if (!moves.has(id)) err(`${where}: unknown move "${id}"`);
  };
  const status = (where: string, id: string) => {
    if (!ids.statuses.has(id)) err(`${where}: unknown status "${id}"`);
  };

  for (const m of b.moves) {
    if (m.applies) status(`brawl.moves.${m.id}.applies`, m.applies.status);
    for (const id of m.payoff?.statuses ?? []) status(`brawl.moves.${m.id}.payoff`, id);
  }
  for (const id of b.player.chain) move("brawl.player.chain", id);
  const names = c.presets.map((p) => p.name);
  const unnamed = (where: string, lines: readonly string[] = []) => {
    for (const line of lines) {
      const name = names.find((n) => new RegExp(`\\b${n}\\b`, "i").test(line));
      if (name) err(`${where}: "${line}" names ${name}, who may not be in the party`);
      if (/[{}]/.test(line))
        err(`${where}: "${line}" has a blank to fill in, but it is a recording`);
    }
  };
  for (const { id, long } of b.moves)
    if (long)
      for (const kind of ["ask", "chant", "release", "broken"] as const)
        unnamed(`brawl.moves.${id}.long.${kind}`, long[kind]);
  for (const p of b.companions) {
    const where = `brawl.companions.${p.preset}`;
    for (const [kind, lines] of Object.entries(p.lines)) unnamed(`${where}.lines.${kind}`, lines);
    if (!ids.presets.has(p.preset)) err(`${where}: unknown preset`);
    move(where, p.attack);
    for (const rule of [...p.answers, ...p.opens]) {
      status(where, rule.status);
      move(where, rule.move);
    }
    for (const id of [p.big, p.brace, p.heal]) if (id) move(where, id);
    if (p.big && moves.has(p.big) && !moves.get(p.big)?.long)
      err(`${where}: its long spell "${p.big}" has no \`long\` part`);
    if (p.brace && moves.has(p.brace) && !moves.get(p.brace)?.brace)
      err(`${where}: its shield "${p.brace}" has no \`brace\` part`);
    for (const rule of p.opens) {
      const lays = moves.get(rule.move)?.applies?.status;
      if (lays !== rule.status)
        err(`${where}: opens with "${rule.move}", which does not leave "${rule.status}"`);
      if (!c.statuses.find((s) => s.id === rule.status)?.callouts)
        err(`${where}: opens with "${rule.status}", which has no callouts`);
    }
  }
  for (const m of b.monsters) {
    const where = `brawl.monsters.${m.monster}`;
    if (!ids.monsters.has(m.monster)) err(`${where}: unknown monster`);
    move(where, m.attack);
    if (m.special) move(where, m.special);
  }
  const known = new Set(b.companions.map((p) => p.preset));
  const played = new Set(b.monsters.map((m) => m.monster));
  for (const f of b.fights) {
    const where = `brawl.fights.${f.id}`;
    const leader = c.presets.find((p) => p.id === f.leader);
    if (!leader) err(`${where}: unknown preset "${f.leader}"`);
    for (const id of leader?.loadout ?? [])
      if (!moves.has(id)) err(`${where}: the leader's skill "${id}" has no move`);
    for (const id of f.companions)
      if (!known.has(id)) err(`${where}: companion "${id}" is not in brawl.companions`);
    if (f.starts.length < 1 + f.companions.length) err(`${where}: fewer starts than characters`);
    const wall = new Set(f.blocked.map((h) => `${h.q},${h.r}`));
    const place = (h: { q: number; r: number }) => {
      if (Math.max(Math.abs(h.q), Math.abs(h.r), Math.abs(h.q + h.r)) > f.arenaRadius)
        err(`${where}: (${h.q}, ${h.r}) is outside the arena`);
      if (wall.has(`${h.q},${h.r}`)) err(`${where}: somebody starts in the wall (${h.q}, ${h.r})`);
    };
    f.starts.forEach(place);
    for (const w of f.waves)
      for (const m of w.monsters) {
        if (!played.has(m.monster))
          err(`${where}: monster "${m.monster}" is not in brawl.monsters`);
        place(m.position);
      }
  }
};
