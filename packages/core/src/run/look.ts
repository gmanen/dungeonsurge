/**
 * The player's character and the furniture (Guillaume, 26 Dec 2026): it looks at the props companions toy with, and
 * warms its hands at a fire, whenever the player asks. Flavour only: it gives nothing.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import { isOpen, walkSteps } from "../grid.ts";
import { hexDistance, hexNeighbors, type Hex } from "../hex.ts";
import { hexToWorld, worldToHex } from "../space.ts";
import { walkGrid } from "./paths.ts";
import { capitalise, propName, type Ctx } from "./shared.ts";
import type { PlacedProp, RunCommand, RunMember, RunState } from "./types.ts";

/** What there is for the player's character at a prop: a fire to warm its hands at, something to look at, or nothing. */
export function lookFor(content: Content, placed: PlacedProp): "warm" | "look" | null {
  const prop = indexContent(content).props.get(placed.prop);
  // A chest is opened.
  if (!prop || prop.chest) return null;
  if (prop.warm && content.idles.some((d) => d.warmth)) return "warm";
  return prop.interests?.length ? "look" : null;
}

/** Whether the leader stands near enough to look at it, or to warm itself: beside a fire, not in it. */
export function inReach(content: Content, state: RunState, placed: PlacedProp): boolean {
  const leader = state.party[0];
  if (!leader) return false;
  const steps = hexDistance(worldToHex(leader.pos), placed.hex);
  return steps === 1 || (steps === 0 && lookFor(content, placed) !== "warm");
}

/** Where the leader goes to stand beside a prop: the free hex next to it with the shortest way. Null when there is none. */
export function besideProp(content: Content, state: RunState, placed: PlacedProp): Hex | null {
  const leader = state.party[0];
  if (!leader) return null;
  const grid = walkGrid(content, state.map);
  const here = worldToHex(leader.pos);
  let best: { hex: Hex; steps: number } | null = null;
  for (const hex of hexNeighbors(placed.hex)) {
    if (!isOpen(grid, hex)) continue;
    const steps = walkSteps(grid, here, hex);
    if (steps >= 0 && (!best || steps < best.steps)) best = { hex, steps };
  }
  return best?.hex ?? null;
}

/** Whether the leader is still busy with what it looked at last. */
export const isLooking = (state: RunState): boolean =>
  state.fight === null && state.time < (state.roam[0]?.busyUntil ?? 0);

/**
 * `lookAt`: the leader turns to the prop. It warms its hands, or does what the prop's first interest says: something
 * of idles.json (`look`) until it walks on, else the interest's `action` once. The next line of the prop is told each
 * time. No dice are rolled, so that looking about changes nothing else in the run.
 */
export function lookAt(ctx: Ctx, command: Extract<RunCommand, { type: "lookAt" }>): string | null {
  const { s, content } = ctx;
  const placed = s.map.props.find((p) => p.id === command.prop);
  if (!placed) return "There is no such thing here.";
  if (s.fight) return "You can't look around during a fight.";
  const name = propName(content, placed);
  const what = lookFor(content, placed);
  const index = indexContent(content);
  const prop = index.props.get(placed.prop);
  if (!what || !prop) return `There is nothing to see at ${name}.`;
  const leader = s.party[0] as RunMember;
  if (!inReach(content, s, placed))
    return hexDistance(worldToHex(leader.pos), placed.hex) === 0
      ? `${capitalise(name)} is too hot to stand in. Step back first.`
      : `Walk up to ${name} first.`;

  const interest = index.interests.get(prop.interests?.[0] ?? "");
  const idle = what === "warm" ? content.idles.find((d) => d.warmth)?.id : interest?.look;
  const at = hexToWorld(placed.hex);
  const way = { x: at.x - leader.pos.x, y: at.y - leader.pos.y };
  if (Math.hypot(way.x, way.y) > 1e-6) s.party[0] = { ...leader, angle: Math.atan2(way.y, way.x) };
  const busyUntil = s.time + content.rules.run.explore.interactSeconds;
  s.goal = null;
  s.roam[0] = {
    to: null,
    prop: placed.id,
    idle: idle ?? null,
    last: null,
    restUntil: busyUntil,
    busyUntil,
  };
  const lines = prop.lines ?? [prop.description];
  const times = s.looked[placed.id] ?? 0;
  s.looked = { ...s.looked, [placed.id]: times + 1 };
  ctx.events.push({
    type: "lookedAt",
    prop: placed.id,
    action: idle ? null : (interest?.action ?? null),
    line: lines[times % lines.length] as string,
  });
  return null;
}
