/**
 * Every line a companion can say in the fully action fight, with the name of
 * its recording. The game looks a recording up by who speaks and what they
 * say, so replacing a voice is replacing files.
 */
import { indexContent } from "./lookup.ts";
import type { BrawlLine, Content } from "./schemas/index.ts";

export type SpokenKind = BrawlLine | "ask" | "chant" | "release" | "broken";

export interface SpokenLine {
  /** Preset id of the companion. */
  speaker: string;
  kind: SpokenKind;
  text: string;
}

/** The recording of a line, under the client's audio folder: "Hold on, Finch!" by Dorn is `voices/dorn/hold-on-finch.mp3`. */
export function voiceFile(content: Content, speaker: string, text: string): string {
  const slug = (s: string) =>
    s
      .toLowerCase()
      .replace(/['’]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  const name = indexContent(content).presets.get(speaker)?.name ?? speaker;
  return `voices/${slug(name)}/${slug(text)}.mp3`;
}

/** The lines of one companion, or of all, with every name that can come up filled in. */
export function spokenLines(content: Content, speaker?: string): SpokenLine[] {
  const { brawl } = content;
  const { presets } = indexContent(content);
  const people = [...brawl.fights.map((f) => f.leader), ...brawl.companions.map((c) => c.preset)];
  const out = new Map<string, SpokenLine>();
  for (const companion of brawl.companions) {
    if (speaker !== undefined && companion.preset !== speaker) continue;
    const allies = people
      .filter((id) => id !== companion.preset)
      .map((id) => presets.get(id)?.name ?? id);
    const add = (kind: SpokenKind, lines: readonly string[] = []) => {
      for (const line of lines)
        for (const ally of line.includes("{ally}") ? new Set(allies) : [""]) {
          const text = line.replaceAll("{ally}", ally);
          out.set(`${companion.preset} ${text}`, { speaker: companion.preset, kind, text });
        }
    };
    for (const [kind, lines] of Object.entries(companion.lines)) add(kind as BrawlLine, lines);
    const long = brawl.moves.find((m) => m.id === companion.big)?.long;
    if (long)
      for (const kind of ["ask", "chant", "release", "broken"] as const) add(kind, long[kind]);
  }
  return [...out.values()];
}
