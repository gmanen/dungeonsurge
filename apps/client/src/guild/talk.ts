/** What is said at the desk, and in which order. Pure. */
import {
  indexContent,
  type Content,
  type Receptionist,
  type TalkLine,
} from "@dungeonsurge/content";
import type { RegistrationForm } from "@dungeonsurge/core";

/** What is said at the desk, as this one says it: their own words where they have some. */
export const talkOf = ({ registration }: Content, { lines }: Receptionist): TalkLine[] =>
  registration.talk.map((line) => {
    const own = lines?.[line.id];
    if (!own) return line;
    // Their mood goes with their words: without one, their everyday look.
    const { mood: _, ...rest } = line;
    return { ...rest, ...own };
  });

/** A line with its blanks filled in from the form. */
export function said(
  content: Content,
  receptionist: Receptionist,
  text: string,
  form: RegistrationForm,
): string {
  const { registration } = content;
  const words: Record<string, string> = {
    name: form.name.trim() || "stranger",
    skill: indexContent(content).skills.get(form.skill)?.name ?? form.skill,
    remark:
      receptionist.remarks?.[form.skill] ??
      registration.skills.find((s) => s.skill === form.skill)?.remark ??
      "",
    rank: registration.rank,
    clerk: receptionist.name,
  };
  return text.replace(/\{(.*?)\}/g, (all, blank: string) => words[blank] ?? all);
}

/** As much of a line, at the desk or in the dungeon, as says what follows it. */
export interface Spoken {
  id: string;
  to?: string | undefined;
  replies?: ReadonlyArray<{ to?: string | undefined }> | undefined;
}

/** Where the talk goes on from a line, with the answer given (its place in the list); null: it is over. */
export function nextLine(talk: readonly Spoken[], at: number, reply?: number): number | null {
  const to = reply === undefined ? talk[at]?.to : talk[at]?.replies?.[reply]?.to;
  const next = to === undefined ? at + 1 : talk.findIndex((line) => line.id === to);
  return next >= 0 && next < talk.length ? next : null;
}

/** Where to go for whoever knows it all: the papers, and once they are filled in, the end. */
export function skipFrom(talk: readonly TalkLine[], at: number): number | null {
  const papers = talk.findIndex((line) => line.asks);
  return at < papers ? papers : null;
}

/** The part of the form before this one, to correct it; null on the first. */
export function partBefore(talk: readonly TalkLine[], at: number): number | null {
  for (let i = at - 1; i >= 0; i--) if (talk[i]?.asks) return i;
  return null;
}
