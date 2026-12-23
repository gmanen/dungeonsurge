/**
 * Every line a companion can say in a fight, with the name of
 * its recording. The game looks a recording up by who speaks and what they
 * say, so replacing a voice is replacing files.
 */
import { indexContent } from "./lookup.ts";
import type { CompanionLine, Content } from "./schemas/index.ts";

export type SpokenKind = CompanionLine | "ask" | "chant" | "release" | "broken";

export interface SpokenLine {
  /** Preset id of the companion. */
  speaker: string;
  kind: SpokenKind;
  text: string;
}

/** The recording of a line, under the client's audio folder: "Hold on!" by Dorn is `voices/dorn/hold-on.mp3`. */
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

/** The lines of one companion, or of all. */
export function spokenLines(content: Content, speaker?: string): SpokenLine[] {
  const { companions } = content.combat;
  const { presets, skills } = indexContent(content);
  const out = new Map<string, SpokenLine>();
  for (const companion of companions) {
    if (speaker !== undefined && companion.preset !== speaker) continue;
    const add = (kind: SpokenKind, lines: readonly string[] = []) => {
      for (const text of lines)
        out.set(`${companion.preset} ${text}`, { speaker: companion.preset, kind, text });
    };
    for (const [kind, lines] of Object.entries(companion.lines)) add(kind as CompanionLine, lines);
    const jobs = presets.get(companion.preset)?.jobs ?? [];
    const spells = [...skills.values()].filter((s) => s.job !== undefined && jobs.includes(s.job));
    // Those without lines of their own have no voice yet.
    if (Object.keys(companion.lines).length === 0) continue;
    for (const { move } of spells) {
      const long = move?.long;
      if (!long) continue;
      for (const kind of ["ask", "chant", "release", "broken"] as const) add(kind, long[kind]);
    }
  }
  return [...out.values()];
}
