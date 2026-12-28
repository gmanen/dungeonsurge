/**
 * Colours of tokens, bars and words over the scene. Colours that mean something in the game
 * (statuses, terrain, rarities) come from the data, not from here.
 */
export const THEME = {
  /** Token fill and edge per team; `other` covers a team this client does not know. */
  teams: {
    players: { fill: 0x2f7fd0, edge: 0x9fd0ff },
    monsters: { fill: 0xc04a3c, edge: 0xffb3a6 },
    other: { fill: 0x70757f, edge: 0xd0d4dc },
  } as Record<string, { fill: number; edge: number }>,
  /** A companion: on the player's side, played by the AI. */
  companion: { fill: 0x24938a, edge: 0x9af0e2 },
  /** The inner ring that marks the player's own character. */
  leaderRing: 0xffffff,
  elite: 0xffc93c,
  move: 0x58a6ff,
  /** Around a trap somebody has noticed. Red is only for what is about to hurt. */
  trap: 0xe8c987,
  hpHigh: 0x57c26a,
  hpMid: 0xe0a030,
  hpLow: 0xd9463e,
  /** Floating number colour by damage kind; `other` is the fallback. */
  damage: { physical: 0xffffff, magic: 0xc9a2ff, pure: 0xffe08a, other: 0xffffff } as Record<
    string,
    number
  >,
  /** A payoff (D28), and what is open to one. */
  payoff: 0xe879f9,
  heal: 0x6ee08a,
  miss: 0xb8c0cc,
  reaction: 0x8fe3ff,
  down: 0xff7a6e,
  text: 0xffffff,
};

const teamColors = (team: string): { fill: number; edge: number } =>
  THEME.teams[team] ?? (THEME.teams.other as { fill: number; edge: number });

/** Token colours: a companion has its own, everyone else their team's. */
export const tokenColors = (
  team: string,
  part: "leader" | "companion" | "enemy",
): { fill: number; edge: number } => (part === "companion" ? THEME.companion : teamColors(team));

export const damageColor = (kind: string): number =>
  THEME.damage[kind] ?? (THEME.damage.other as number);

/** Monsters' bars are the red of their rings, whatever is left; the party's say how it fares. */
export function hpColor(ratio: number, team: string): number {
  if (team === "monsters") return teamColors(team).fill;
  return ratio > 0.5 ? THEME.hpHigh : ratio > 0.25 ? THEME.hpMid : THEME.hpLow;
}
