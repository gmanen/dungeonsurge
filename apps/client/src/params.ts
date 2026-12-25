/**
 * Deep links: the URL parameters that jump straight into a fight. Pure.
 *
 *   ?encounter=<id>           the fight; with it the page opens on the fight screen
 *   &party=<id>               a party from parties.json: its leader and its companions
 *   &builds=<a>,<b>,<c>,<d>   preset ids instead: the first is your character (the
 *                             leader), the others its companions; "-" leaves a place empty
 *   &seed=<n>                 the dice
 *   &auto=1                   the AI plays your character too
 *   ?town                     the town instead; ?town=evening: in that light
 *   ?city                     the city of guilds, still being built; its light as for the town
 */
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
  /** The town, in this light ("": the one it is usually seen in). */
  town?: string;
  /** The city of guilds, likewise. */
  city?: string;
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

  const town = query.get("town")?.trim();
  if (town !== undefined) out.town = town;
  const city = query.get("city")?.trim();
  if (city !== undefined) out.city = city;

  return out;
}

/** The query string for a link, "?encounter=..." or "" when there is nothing to say. */
export function formatParams(params: LinkParams): string {
  const parts: string[] = [];
  const add = (key: string, value: string) => parts.push(`${key}=${encodeURIComponent(value)}`);
  for (const place of ["town", "city"] as const) {
    const light = params[place];
    if (light !== undefined) parts.push(light ? `${place}=${encodeURIComponent(light)}` : place);
  }
  if (params.encounter) add("encounter", params.encounter);
  if (params.builds) parts.push(`builds=${params.builds.map(encodeURIComponent).join(",")}`);
  else if (params.party) add("party", params.party);
  if (params.seed !== undefined) add("seed", String(params.seed));
  if (params.auto) add("auto", "1");
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}
