/**
 * The player's settings for action combat: the game speed and when the fight
 * pauses by itself. Kept in `localStorage` between visits; anything missing
 * or damaged falls back to the defaults. Pure but for the storage passed in.
 */
import type { StorageLike } from "../setup/library.ts";

export const ACTION_SETTINGS_KEY = "dungeonsurge.action.v2";

/** The game speeds offered in the top bar: real seconds count this many fight seconds. */
export const SPEEDS: readonly number[] = [0.5, 0.75, 1];

/** When the fight pauses by itself. */
export interface AutoPause {
  /** An enemy starts a skill over several hexes that can hurt the party. */
  enemyArea: boolean;
  /** A companion drops below `LOW_HEALTH` of its health, or goes down. */
  allyLow: boolean;
  /** The player's character drops below `LOW_HEALTH` of its health. */
  leaderLow: boolean;
  /** The last order of the action queue has started. */
  queueEmpty: boolean;
}

export interface ActionSettings {
  speed: number;
  autoPause: AutoPause;
  /** In a dungeon run: pause when monsters spot the party and a fight begins. */
  pauseWhenSpotted: boolean;
}

/** Below this share of their health a character counts as in danger. */
export const LOW_HEALTH = 0.3;

export const AUTO_PAUSE_LABELS: Readonly<Record<keyof AutoPause, string>> = {
  enemyArea: "an enemy starts an area skill against your side",
  allyLow: "a companion drops below 30% health or goes down",
  leaderLow: "your character drops below 30% health",
  queueEmpty: "the action queue runs out",
};

export function defaultActionSettings(): ActionSettings {
  return {
    speed: 1,
    autoPause: { enemyArea: false, allyLow: true, leaderLow: true, queueEmpty: false },
    pauseWhenSpotted: true,
  };
}

export function loadActionSettings(storage: StorageLike | null): ActionSettings {
  const settings = defaultActionSettings();
  if (!storage) return settings;
  try {
    const raw = JSON.parse(storage.getItem(ACTION_SETTINGS_KEY) ?? "{}") as Partial<{
      speed: unknown;
      autoPause: Record<string, unknown>;
      pauseWhenSpotted: unknown;
    }>;
    if (typeof raw.pauseWhenSpotted === "boolean") settings.pauseWhenSpotted = raw.pauseWhenSpotted;
    if (typeof raw.speed === "number" && SPEEDS.includes(raw.speed)) settings.speed = raw.speed;
    for (const key of Object.keys(settings.autoPause) as Array<keyof AutoPause>) {
      const value = raw.autoPause?.[key];
      if (typeof value === "boolean") settings.autoPause[key] = value;
    }
  } catch {
    // Damaged: the defaults.
  }
  return settings;
}

export function saveActionSettings(storage: StorageLike | null, settings: ActionSettings): void {
  try {
    storage?.setItem(ACTION_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage refused (a sandboxed frame, a full disk): the settings last until the page closes.
  }
}

/** "0.75x" */
export function speedText(speed: number): string {
  return `${speed}x`;
}
