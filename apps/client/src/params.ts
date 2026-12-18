/**
 * Deep links: the URL parameters that jump straight into a fight. Pure.
 *
 *   ?encounter=<id>           the fight; with it the page opens on the fight screen
 *   &party=<id>               a party from parties.json: its leader and its companions
 *   &builds=<a>,<b>,<c>,<d>   preset ids instead: the first is your character (the
 *                             leader), the others its companions; "-" leaves a place empty
 *   &seed=<n>  &speed=<n>     the dice, and the playback speed
 *   &auto=1                   the AI plays your character too
 *   &control=all              debug: you command the companions as well
 *   &mode=turn                turn-based combat; without it, real time with pause (D32)
 */
import { clampSpeed } from "./timing.ts";

/** How the fight is played: in real time with pause (the main mode, D32), or in turns. */
export type CombatMode = "turn" | "action";

/** In the order the setup screen offers them: the main mode first (D32). */
export const COMBAT_MODES: readonly CombatMode[] = ["action", "turn"];

export interface LinkParams {
  /** Encounter id. When present and valid, the page opens on the fight. */
  encounter?: string;
  /** Party id from parties.json. */
  party?: string;
  /**
   * Preset build ids: the player's character first, then one per companion
   * slot; "-" or an empty entry leaves that place empty. Wins over `party`.
   */
  builds?: string[];
  seed?: number;
  /** The AI also plays the player's character. */
  auto?: boolean;
  /** Debug (`control=all`): the player commands the companions too. */
  controlCompanions?: boolean;
  /** Playback speed multiplier. */
  speed?: number;
  /** Real time with pause or turn-based combat. */
  mode?: CombatMode;
}

/** The value of `control` that hands the companions to the player. */
const CONTROL_ALL = "all";

export function parseParams(search: string): LinkParams {
  const query = new URLSearchParams(search);
  const out: LinkParams = {};

  const encounter = query.get("encounter")?.trim();
  if (encounter) out.encounter = encounter;

  const party = query.get("party")?.trim();
  if (party) out.party = party;

  const builds = query.get("builds");
  if (builds !== null && builds.trim() !== "") {
    out.builds = builds.split(",").map((id) => id.trim());
  }

  const seedText = query.get("seed")?.trim();
  if (seedText) {
    const seed = Math.trunc(Number(seedText));
    if (Number.isSafeInteger(seed)) out.seed = seed;
  }

  const auto = query.get("auto");
  if (auto !== null) out.auto = !["0", "false", "off", "no"].includes(auto.toLowerCase());

  // "all" is the only value that means something; any other leaves the companions to the AI.
  const control = query.get("control");
  if (control !== null) out.controlCompanions = control.trim().toLowerCase() === CONTROL_ALL;

  const speedText = query.get("speed")?.trim();
  if (speedText) {
    const speed = Number(speedText);
    if (Number.isFinite(speed) && speed > 0) out.speed = clampSpeed(speed);
  }

  const mode = query.get("mode")?.trim().toLowerCase();
  if (mode === "action" || mode === "turn") out.mode = mode;

  return out;
}

/** The query string for a link, "?encounter=..." or "" when there is nothing to say. */
export function formatParams(params: LinkParams): string {
  const parts: string[] = [];
  const add = (key: string, value: string) => parts.push(`${key}=${encodeURIComponent(value)}`);
  if (params.encounter) add("encounter", params.encounter);
  if (params.builds) parts.push(`builds=${params.builds.map(encodeURIComponent).join(",")}`);
  else if (params.party) add("party", params.party);
  if (params.seed !== undefined) add("seed", String(params.seed));
  if (params.auto) add("auto", "1");
  if (params.controlCompanions) add("control", CONTROL_ALL);
  if (params.speed !== undefined && params.speed !== 1) add("speed", String(params.speed));
  // Said either way, so a link keeps its mode whatever the default is (D32 changed it once).
  if (params.mode) add("mode", params.mode);
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}
