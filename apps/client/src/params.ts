/** Deep links: the URL parameters that jump straight into a fight. Pure. */
import { clampSpeed } from "./timing.ts";

export interface LinkParams {
  /** Encounter id. When present and valid, the page opens on the fight. */
  encounter?: string;
  /** Party id from parties.json. */
  party?: string;
  /** Preset build ids, one per party slot; "-" or an empty entry leaves the slot empty. Wins over `party`. */
  builds?: string[];
  seed?: number;
  /** The AI also plays the party. */
  auto?: boolean;
  /** Playback speed multiplier. */
  speed?: number;
}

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

  const speedText = query.get("speed")?.trim();
  if (speedText) {
    const speed = Number(speedText);
    if (Number.isFinite(speed) && speed > 0) out.speed = clampSpeed(speed);
  }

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
  if (params.speed !== undefined && params.speed !== 1) add("speed", String(params.speed));
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}
