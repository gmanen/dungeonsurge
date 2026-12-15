/** `pnpm validate:content`: prints every data issue, exits 1 if any. */
import { rawContent } from "./index.ts";
import { validateContent } from "./validate/index.ts";

const result = validateContent(rawContent);
if (result.ok) {
  const c = result.content;
  console.log(
    `Game data OK: ${c.jobs.length} jobs, ${c.skills.length} skills, ${c.items.length} items, ` +
      `${c.affixes.length} affixes, ${c.monsters.length} monsters.`,
  );
} else {
  console.error(`Game data has ${result.issues.length} issue(s):`);
  for (const issue of result.issues) console.error(`- ${issue}`);
  process.exit(1);
}
