/**
 * Placeholder look of the arena. Colours that mean something in the game
 * (statuses, terrain, rarities) come from the data, not from here.
 */
export const THEME = {
  background: 0x14161c,
  floor: 0x262d3a,
  floorEdge: 0x465066,
  wall: 0x5b6474,
  wallTop: 0x7a8496,
  wallEdge: 0x0c0e12,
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
  /** The leader's focus: the enemy companions attack by default. */
  focus: 0xff9f43,
  elite: 0xffc93c,
  activeRing: 0xffe066,
  selectedRing: 0xffffff,
  move: 0x58a6ff,
  /** Highlight colour by who an action is aimed at; `other` is the fallback. */
  aims: {
    enemy: 0xff6b5a,
    ally: 0x5fd38d,
    self: 0x5fd38d,
    ground: 0xffc04a,
    other: 0xffc04a,
  } as Record<string, number>,
  hpHigh: 0x57c26a,
  hpMid: 0xe0a030,
  hpLow: 0xd9463e,
  /** Floating number colour by damage kind; `other` is the fallback. */
  damage: { physical: 0xffffff, magic: 0xc9a2ff, pure: 0xffe08a, other: 0xffffff } as Record<
    string,
    number
  >,
  /** A payoff (D28): the units that carry a setup while a skill is aimed, and the payoff itself. */
  payoff: 0xe879f9,
  /** Action points given back or gained (D29). */
  points: 0xffd166,
  heal: 0x6ee08a,
  miss: 0xb8c0cc,
  crit: 0xffd23c,
  skill: 0xffe9a8,
  reaction: 0x8fe3ff,
  resource: 0x9fd0ff,
  down: 0xff7a6e,
  text: 0xffffff,
};

export const teamColors = (team: string): { fill: number; edge: number } =>
  THEME.teams[team] ?? (THEME.teams.other as { fill: number; edge: number });

/** Token colours: a companion has its own, everyone else their team's. */
export const tokenColors = (
  team: string,
  part: "leader" | "companion" | "enemy",
): { fill: number; edge: number } => (part === "companion" ? THEME.companion : teamColors(team));

export const aimColor = (aim: string): number => THEME.aims[aim] ?? (THEME.aims.other as number);

export const damageColor = (kind: string): number =>
  THEME.damage[kind] ?? (THEME.damage.other as number);

export function hpColor(ratio: number): number {
  return ratio > 0.5 ? THEME.hpHigh : ratio > 0.25 ? THEME.hpMid : THEME.hpLow;
}
