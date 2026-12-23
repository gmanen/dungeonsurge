/**
 * `pnpm content:apply <file> [--force]`: writes drafts from the data editor
 * into `data/`. The file is what the editor's "Copy" button gives, or the
 * documents of the page's `drafts` collection, as a JSON list or one per line.
 *
 * Nothing is written when the result would not be valid game data. A draft of
 * an entry that changed since is left out and named, unless `--force`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";
import {
  applyDrafts,
  collections,
  draftState,
  parseDrafts,
  rawContent,
  validateContent,
} from "./index.ts";

const args = process.argv.slice(2);
const force = args.includes("--force");
const source = args.find((a) => !a.startsWith("--"));
if (source === undefined) {
  console.error("Usage: pnpm content:apply <drafts.json> [--force]");
  process.exit(1);
}

const drafts = parseDrafts(readFileSync(source, "utf8"));
const chosen = drafts.filter((draft) => {
  const state = draftState(rawContent, draft);
  const name = `${draft.collection} ${draft.entry}`.trim();
  const taken = state === "ready" || (state === "outdated" && force);
  const what = draft.value === null ? "remove" : draft.base === null ? "add" : "change";
  const reason = {
    done: "already in the game",
    lost: "left out: this kind of data no longer exists",
    outdated: "left out: the game's data changed since (--force applies it anyway)",
    ready: "",
  }[state];
  console.log(taken ? `- ${what} ${name}` : `- ${name}: ${reason}`);
  return taken;
});

const next = applyDrafts(rawContent, chosen);
const result = validateContent(next);
if (!result.ok) {
  console.error(`Nothing written, the data would have ${result.issues.length} issue(s):`);
  for (const issue of result.issues) console.error(`- ${issue}`);
  process.exit(1);
}
const files = new Set(
  collections()
    .filter((c) => chosen.some((d) => d.collection === c.id))
    .map((c) => c.file),
);
for (const file of files) {
  const path = fileURLToPath(new URL(`../data/${file}.json`, import.meta.url));
  const options = (await resolveConfig(path)) ?? {};
  writeFileSync(
    path,
    await format(JSON.stringify(next[file], null, 2), { ...options, filepath: path }),
  );
  console.log(`Wrote data/${file}.json`);
}
