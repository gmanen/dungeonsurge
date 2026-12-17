/**
 * Who is doing what, for the eye: the banners over casters, the speech
 * bubbles of callouts, and the "what's happening" ticker over the arena.
 * Kept from the events in fight seconds, so a pause holds them on screen.
 * Pure.
 */
import type { Content } from "@dungeonsurge/content";
import type { ActionEvent, Callout, UnitId } from "@dungeonsurge/core";
import { skillName } from "../describe.ts";
import type { Banner, Bubble } from "./overlay.ts";

/** A banner stays this long after its skill goes off (fight seconds). */
export const BANNER_AFTER = 1;
/** A speech bubble stays this long. */
export const BUBBLE_SECONDS = 2.5;
/** At most this many bubbles at once: the oldest gives way. */
export const BUBBLE_LIMIT = 2;
/** The ticker shows this many lines, each for this long. */
export const TICKER_LIMIT = 4;
export const TICKER_SECONDS = 8;

export interface TickerLine {
  id: number;
  text: string;
  /** Whose side it is about: the party's lines are blue, the enemies' warm. */
  side: "party" | "enemy";
  speech: boolean;
  time: number;
}

export interface Chatter {
  banners: Map<UnitId, Banner & { until: number }>;
  bubbles: Array<Bubble & { until: number }>;
  ticker: TickerLine[];
  nextId: number;
}

export function createChatter(): Chatter {
  return { banners: new Map(), bubbles: [], ticker: [], nextId: 1 };
}

export interface ChatterContext {
  content: Content;
  /** The player's team. */
  team: string | null;
  /** Each unit's team. */
  teamOf(id: UnitId): string | undefined;
  name(id: UnitId): string;
  time: number;
}

function addLine(c: Chatter, line: Omit<TickerLine, "id">): void {
  c.ticker.push({ ...line, id: c.nextId++ });
  if (c.ticker.length > TICKER_LIMIT) c.ticker.splice(0, c.ticker.length - TICKER_LIMIT);
}

/** Banners and ticker lines for a step's events. */
export function noteEvents(c: Chatter, events: readonly ActionEvent[], ctx: ChatterContext): void {
  for (const event of events) {
    const side = (id: UnitId): "party" | "enemy" =>
      ctx.team !== null && ctx.teamOf(id) !== ctx.team ? "enemy" : "party";
    if (event.type === "castStarted" && event.cast.kind === "skill" && event.cast.skill) {
      const skill = skillName(ctx.content, event.cast.skill);
      c.banners.set(event.unit, {
        unit: event.unit,
        text: skill,
        hostile: side(event.unit) === "enemy",
        until: event.cast.resolvesAt + BANNER_AFTER,
      });
      const at =
        event.cast.targetUnit !== undefined && event.cast.targetUnit !== event.unit
          ? ` at ${ctx.name(event.cast.targetUnit)}`
          : "";
      addLine(c, {
        text: `${ctx.name(event.unit)} winds up ${skill}${at}`,
        side: side(event.unit),
        speech: false,
        time: ctx.time,
      });
    } else if (event.type === "castCancelled") {
      c.banners.delete(event.unit);
    } else if (event.type === "downed") {
      addLine(c, {
        text: `${ctx.name(event.unit)} is down`,
        side: side(event.unit),
        speech: false,
        time: ctx.time,
      });
    }
  }
}

/** A callout: a bubble over the speaker (the newest replaces theirs) and a ticker line. */
export function noteCallout(c: Chatter, callout: Callout, ctx: ChatterContext): void {
  const kept = c.bubbles.filter((b) => b.unit !== callout.unit);
  kept.push({ unit: callout.unit, text: callout.text, until: ctx.time + BUBBLE_SECONDS });
  c.bubbles = kept.slice(-BUBBLE_LIMIT);
  addLine(c, {
    text: `${ctx.name(callout.unit)}: “${callout.text}”`,
    side: "party",
    speech: true,
    time: ctx.time,
  });
}

/** What shows at fight time `time`; what has run out is forgotten. */
export function shown(
  c: Chatter,
  time: number,
): { banners: Banner[]; bubbles: Bubble[]; ticker: TickerLine[] } {
  for (const [unit, banner] of c.banners) if (banner.until <= time) c.banners.delete(unit);
  c.bubbles = c.bubbles.filter((b) => b.until > time);
  c.ticker = c.ticker.filter((line) => line.time + TICKER_SECONDS > time);
  return {
    banners: [...c.banners.values()].map(({ unit, text, hostile }) => ({ unit, text, hostile })),
    bubbles: c.bubbles.map(({ unit, text }) => ({ unit, text })),
    ticker: [...c.ticker],
  };
}
