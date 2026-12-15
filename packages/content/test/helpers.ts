import { rawContent, validateContent } from "../src/index.ts";

/** Deep copy of the real data, for mutation tests. */
export const cloneRaw = () => structuredClone(rawContent) as unknown as Record<string, any>;

/**
 * Applies a breaking edit to a copy of the real data and returns the issues
 * validation reports. Use it to prove each check fires:
 *
 *   expect(issuesFor((d) => (d.jobs[1].parents = ["nobody"]))).toContainEqual(
 *     expect.stringContaining("unknown parent"),
 *   );
 */
export const issuesFor = (mutate: (data: Record<string, any>) => void): string[] => {
  const data = cloneRaw();
  mutate(data);
  return validateContent(data).issues;
};
