/**
 * Every line that needs a voice, as JSON: who says it, what it is for, the
 * words, the file it goes to and whether that is `recorded`. For voices.py, or any other voice tool.
 *
 *     npx tsx tools/audio/lines.ts > lines.json
 */
import { listRecordings } from "../../apps/client/recordings.ts";
import { loadContent, spokenLines, voiceFile } from "../../packages/content/src/index.ts";

const content = loadContent();
const recorded = new Set(listRecordings());
const lines = spokenLines(content).map((line) => ({
  ...line,
  recorded: recorded.has(voiceFile(line.speaker, line.text)),
  file: voiceFile(line.speaker, line.text),
}));
console.log(JSON.stringify(lines, null, 2));
