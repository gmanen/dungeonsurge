/** Small formatting helpers shared by the HUD, the log and the setup screen. Pure. */

/** "burning-ground" -> "Burning ground". For ids the data gives no display name for. */
export function titleCase(id: string): string {
  const words = id.replace(/[-_]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "statusApplied" -> "status applied", "damage-bonus" -> "damage bonus". */
export function humanize(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ")
    .trim()
    .toLowerCase();
}

/** Two letters to print on a token: "Sister Elin" -> "SE", "Brakk" -> "Br". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0];
  if (!first) return "?";
  if (words.length === 1) return first.charAt(0).toUpperCase() + first.charAt(1).toLowerCase();
  const last = words[words.length - 1] as string;
  return (first.charAt(0) + last.charAt(0)).toUpperCase();
}

/** "#e67e22" -> 0xe67e22 for drawing; `fallback` when the string is not a colour. */
export function colorNumber(color: string | undefined, fallback: number): number {
  const match = /^#([0-9a-f]{6})$/i.exec(color ?? "");
  return match ? Number.parseInt(match[1] as string, 16) : fallback;
}

/** At most two decimals, none when whole: 2 -> "2", 1.25 -> "1.25", 0.30000001 -> "0.3". */
export function formatNumber(n: number): string {
  return String(Math.round(n * 100) / 100);
}

export function signed(n: number): string {
  return n < 0 ? `-${formatNumber(-n)}` : `+${formatNumber(n)}`;
}

/** 0.3 -> "30%". */
export function percent(ratio: number): string {
  return `${formatNumber(ratio * 100)}%`;
}

/** count(1, "turn") -> "1 turn"; count(3, "hex", "hexes") -> "3 hexes". */
export function count(n: number, one: string, many = `${one}s`): string {
  return `${formatNumber(n)} ${n === 1 ? one : many}`;
}

/** "A", "A and B", "A, B and C". */
export function andList(names: readonly string[]): string {
  return names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** "A", "A or B", "A, B or C". */
export function orList(names: readonly string[]): string {
  return names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

/** "a Weak", "an Exposed": the indefinite article a name takes, by its first letter. */
export function withArticle(name: string): string {
  return `${/^[aeiou]/i.test(name.trim()) ? "an" : "a"} ${name}`;
}

/** "Brakk's", "Aldous'": the possessive of a name. */
export function possessive(name: string): string {
  return name.endsWith("s") ? `${name}'` : `${name}'s`;
}

/** Action points as a sentence says them: "1 action point", "3 action points". */
export const actionPoints = (n: number): string => count(n, "action point");
