/** How loud the player wants voices and effects, kept between visits. Pure but for the storage passed in. */
import type { StorageLike } from "../setup/library.ts";

export const SOUND_SETTINGS_KEY = "dungeonsurge.sound.v1";

/** Shares of full volume, 0 to 1. */
export interface SoundSettings {
  voices: number;
  effects: number;
}

export const DEFAULT_SOUND: Readonly<SoundSettings> = { voices: 0.9, effects: 0.6 };

export function loadSoundSettings(storage: StorageLike | null): SoundSettings {
  const settings = { ...DEFAULT_SOUND };
  try {
    const raw = JSON.parse(storage?.getItem(SOUND_SETTINGS_KEY) ?? "{}") as Record<string, unknown>;
    for (const key of ["voices", "effects"] as const) {
      const value = raw[key];
      if (typeof value === "number" && value >= 0 && value <= 1) settings[key] = value;
    }
  } catch {
    // Damaged: the defaults.
  }
  return settings;
}

export function saveSoundSettings(storage: StorageLike | null, settings: SoundSettings): void {
  try {
    storage?.setItem(SOUND_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage refused: the settings last until the page closes.
  }
}
