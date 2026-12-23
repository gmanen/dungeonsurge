/**
 * Every line that needs a voice, as JSON: who says it, what it is for, the
 * words and the file it goes to. For voices.py, or any other voice tool.
 *
 *     npx tsx tools/audio/lines.ts > lines.json
 */
import { loadContent, spokenLines, voiceFile } from "../../packages/content/src/index.ts";

const content = loadContent();
const lines = spokenLines(content).map((line) => ({
  ...line,
  file: voiceFile(content, line.speaker, line.text),
}));
console.log(JSON.stringify(lines, null, 2));
