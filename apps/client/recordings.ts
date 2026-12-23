/**
 * Which voice recordings exist, so that the data editor can mark the lines
 * that have none. Build-time only: lists `public/audio/voices` and serves it
 * as `virtual:recordings`.
 */
import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const FOLDER = fileURLToPath(new URL("public/audio/voices/", import.meta.url));

/** "voices/dorn/hold-on.mp3", as `voiceFile` names them. */
export const listRecordings = (): string[] =>
  existsSync(FOLDER)
    ? readdirSync(FOLDER, { recursive: true, encoding: "utf8" })
        .filter((f) => f.endsWith(".mp3"))
        .map((f) => `voices/${f.replaceAll("\\", "/")}`)
        .sort()
    : [];

const ID = "virtual:recordings";

export const recordingsPlugin = (): Plugin => ({
  name: "recordings",
  resolveId: (id) => (id === ID ? `\0${ID}` : null),
  load: (id) => (id === `\0${ID}` ? `export default ${JSON.stringify(listRecordings())}` : null),
});
