import type { Checker } from "./context.ts";

/** Every sound named exists, every move named exists, and every sound is used. */
export const checkSounds: Checker = ({ c, err }) => {
  const known = new Set(c.sounds.sounds.map((s) => s.id));
  if (known.size < c.sounds.sounds.length) err("sounds.sounds: two sounds have the same id");
  const used = new Set<string>();
  const sound = (where: string, id: string | undefined) => {
    if (id === undefined) return;
    used.add(id);
    if (!known.has(id)) err(`${where}: unknown sound "${id}"`);
  };
  const moves = new Set([
    ...c.combat.moves.map((m) => m.id),
    ...c.skills.flatMap((s) => (s.move ? [s.id] : [])),
  ]);
  const seen = new Set<string>();
  for (const { move, ...moments } of c.sounds.moves) {
    const where = `sounds.moves.${move}`;
    if (!moves.has(move)) err(`${where}: unknown move`);
    if (seen.has(move)) err(`${where}: listed twice`);
    seen.add(move);
    for (const id of Object.values(moments)) sound(where, id);
  }
  for (const [moment, id] of Object.entries(c.sounds.moments))
    sound(`sounds.moments.${moment}`, id);
  for (const id of known) if (!used.has(id)) err(`sounds.sounds.${id}: nothing plays it`);
};
