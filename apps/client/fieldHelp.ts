/**
 * The data editor explains each field with the comment the schema gives it,
 * so there is one text to keep right. Build-time only: reads
 * `packages/content/src/schemas/*.ts` and serves it as `virtual:field-help`.
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

/**
 * "JobSchema.maxPoints" -> its comment. The choices of a union are
 * "type=strike", when only one comment explains that choice.
 */
export function fieldHelp(sources: readonly string[]): Record<string, string> {
  const help: Record<string, string> = {};
  const alone = new Map<string, Set<string>>();
  const add = (schema: string, field: string, text: string) => {
    help[`${schema}.${field}`] ??= text;
    alone.set(field, (alone.get(field) ?? new Set()).add(text));
  };
  for (const source of sources) {
    let schema = "";
    let comment: string[] | null = null;
    let open = false;
    for (const line of source.split("\n")) {
      const text = line.trim();
      const named = /^(?:export )?const (\w+)/.exec(line);
      if (named) schema = named[1]!;
      if (text.startsWith("/**")) {
        comment = [];
        open = true;
      }
      if (open) {
        comment!.push(
          text
            .replace(/^\/\*\*|\*\/$/g, "")
            .replace(/^\s*\*(?!\/)/, "")
            .trim(),
        );
        if (text.endsWith("*/")) open = false;
        continue;
      }
      if (comment && text !== "") {
        const words = comment.filter((l) => l !== "").join(" ");
        const field = /^(\w+):/.exec(text)?.[1];
        const option = /(\w+): z\.literal\("([^"]+)"\)/.exec(text);
        if (option && field === undefined) add(schema, `${option[1]}=${option[2]}`, words);
        else if (field !== undefined) add(schema, field, words);
        // A union's option may name its type on the next line.
        if (field !== undefined || option || !/^z\.\w+\(\{$/.test(text)) comment = null;
      }
    }
  }
  for (const [field, texts] of alone)
    if (field.includes("=") && texts.size === 1) help[field] ??= [...texts][0]!;
  return help;
}

const ID = "virtual:field-help";
const FOLDER = fileURLToPath(new URL("../../packages/content/src/schemas/", import.meta.url));

export const readFieldHelp = (): Record<string, string> =>
  fieldHelp(
    readdirSync(FOLDER)
      .filter((f) => f.endsWith(".ts"))
      .map((f) => readFileSync(FOLDER + f, "utf8")),
  );

export const fieldHelpPlugin = (): Plugin => ({
  name: "field-help",
  resolveId: (id) => (id === ID ? `\0${ID}` : null),
  load: (id) => (id === `\0${ID}` ? `export default ${JSON.stringify(readFieldHelp())}` : null),
});
