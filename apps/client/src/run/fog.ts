/**
 * Fog of war and light, as the world screen draws them (Guillaume: the
 * player sees only what the party sees, limited by sight and light). Which
 * hexes are seen and lit is the core's (`visibleHexes`, `litHexes`); here is
 * only how dark each one is drawn. Pure.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import { hexDistance, worldToHex, type Hex, type HexKey, type RunState } from "@dungeonsurge/core";

/** Never seen (black), seen before (dimmed, as remembered), or in sight now. */
export type FogState = "unseen" | "remembered" | "visible";

export function fogOf(
  key: HexKey,
  explored: ReadonlySet<HexKey>,
  visible: ReadonlySet<HexKey>,
): FogState {
  if (visible.has(key)) return "visible";
  if (explored.has(key)) return "remembered";
  return "unseen";
}

/** Something giving light: a party member's torch or a light prop. */
export interface LightSource {
  hex: Hex;
  radius: number;
}

/** The torches of the standing party members and the light props, with their radius from the data. */
export function lightSources(content: Content, state: RunState): LightSource[] {
  const props = indexContent(content).props;
  const torch = content.rules.run.explore.torchRadius;
  const out: LightSource[] = [];
  for (const member of state.party) {
    if (!member.downed) out.push({ hex: worldToHex(member.pos), radius: torch });
  }
  for (const placed of state.map.props) {
    const light = props.get(placed.prop)?.light;
    if (light) out.push({ hex: placed.hex, radius: light.radius });
  }
  return out;
}

/** How bright an unlit hex in sight is (next to someone, at the edge of a torch). */
export const UNLIT_LEVEL = 0.2;
/** The brightness at the far edge of a light's radius; full at its source. */
export const EDGE_LEVEL = 0.45;

/**
 * How bright a hex in sight is drawn, 0 to 1: lit hexes are brighter near a
 * light, falling off softly to `EDGE_LEVEL` at its radius; unlit ones are dim.
 */
export function lightLevel(at: Hex, lit: boolean, sources: readonly LightSource[]): number {
  if (!lit) return UNLIT_LEVEL;
  let best = EDGE_LEVEL;
  for (const source of sources) {
    const d = hexDistance(at, source.hex);
    if (d > source.radius) continue;
    const t = source.radius > 0 ? d / source.radius : 0;
    // Smooth: flat near the flame, softer towards the edge.
    const level = EDGE_LEVEL + (1 - EDGE_LEVEL) * (1 - t * t);
    if (level > best) best = level;
  }
  return best;
}

/** How much black is laid over a hex: all of it unseen, most of it remembered, less the brighter. */
export function darkness(fog: FogState, light: number): number {
  if (fog === "unseen") return 1;
  if (fog === "remembered") return 0.74;
  return Math.max(0, Math.min(0.8, (1 - light) * 0.8));
}

/** A short signature of the light sources: the fog is redrawn when it changes. */
export function sourcesKey(sources: readonly LightSource[]): string {
  return sources.map((s) => `${s.hex.q},${s.hex.r},${s.radius}`).join(";");
}
