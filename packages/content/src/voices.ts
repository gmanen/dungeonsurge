/**
 * Every line a companion can say in a fight, with the name of
 * its recording. The game looks a recording up by who speaks and what they
 * say, so replacing a voice is replacing files.
 */
import type { CompanionLine, Content } from "./schemas/index.ts";

export interface SpokenLine {
  /** Id of the companion. */
  speaker: string;
  kind: CompanionLine;
  text: string;
  /** Said about this companion only. */
  about?: string;
}

/** The recording of a line, under the client's audio folder: "Hold on!" by the companion `dorn` is `voices/dorn/hold-on.mp3`. */
export function voiceFile(speaker: string, text: string): string {
  const slug = text
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `voices/${speaker}/${slug}.mp3`;
}

/** The lines of one companion, or of all. */
export function spokenLines(content: Pick<Content, "companions">, speaker?: string): SpokenLine[] {
  const out = new Map<string, SpokenLine>();
  for (const { id, lines, bonds = [] } of content.companions) {
    if (speaker !== undefined && id !== speaker) continue;
    const add = (said: typeof lines, about?: string) => {
      for (const [kind, texts] of Object.entries(said))
        for (const text of texts ?? []) {
          const line = { speaker: id, kind: kind as CompanionLine, text };
          out.set(`${id} ${text}`, about === undefined ? line : { ...line, about });
        }
    };
    add(lines);
    for (const bond of bonds) add(bond.lines, bond.companion);
  }
  return [...out.values()];
}
