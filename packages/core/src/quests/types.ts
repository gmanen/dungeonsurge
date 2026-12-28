import type { QuestLog } from "@dungeonsurge/content";

/** What came of taking, giving up or handing in a quest: the log after it, or a sentence that says why not. */
export type QuestResult<T = object> =
  ({ ok: true; log: QuestLog } & T) | { ok: false; error: string };
