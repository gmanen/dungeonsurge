/**
 * Who says what while the party explores. One conversation at a time, so that
 * the bubbles can be read: whatever else a companion would have said then goes
 * unsaid, as does what was said a moment ago. Pure; times in milliseconds.
 */
export interface Chat {
  member: number;
  say: string;
  reply?: { member: number; line: string } | undefined;
}

export interface Bubble {
  member: number;
  text: string;
}

/** How long a line stays over a companion. */
export const BUBBLE_MS = 4000;
/** The other one answers after this long. */
export const REPLY_DELAY_MS = 1400;
/** So many of the latest lines are not said again. */
const REMEMBERED = 8;

export interface Talk {
  /** Somebody wants to talk. `quiet`: not before then, as something else is being read. */
  hear(chat: Chat, now: number, quiet?: number): void;
  /** What is being said. */
  at(now: number): Bubble[];
  /** Nobody says any more. */
  hush(): void;
}

export function createTalk(): Talk {
  let said: Array<Bubble & { from: number; until: number }> = [];
  let latest: string[] = [];
  return {
    hear({ member, say, reply }, now, quiet = 0) {
      if (said.some((b) => b.until > now)) return;
      const lines = reply ? [say, reply.line] : [say];
      if (lines.some((line) => latest.includes(line))) return;
      latest = [...latest, ...lines].slice(-REMEMBERED);
      const from = Math.max(now, quiet);
      const bubble = (who: number, text: string, at: number) => ({
        member: who,
        text,
        from: at,
        until: at + BUBBLE_MS,
      });
      said = [bubble(member, say, from)];
      if (reply) said.push(bubble(reply.member, reply.line, from + REPLY_DELAY_MS));
    },
    at: (now) =>
      said
        .filter((b) => b.from <= now && now < b.until)
        .map(({ member, text }) => ({ member, text })),
    hush() {
      said = [];
    },
  };
}
