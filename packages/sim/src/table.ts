/** Plain-text tables for the terminal, and the small formats their cells use. No I/O. */

export interface Column {
  title: string;
  /** Numbers read better aligned right. */
  right?: boolean;
  /** Widest value the column will ever hold, when rows are printed as they come. */
  width?: number;
  /** What the column says, for the legend. Left out when the title says it all. */
  help?: string;
}

const pad = (text: string, width: number, right: boolean | undefined) =>
  right ? text.padStart(width) : text.padEnd(width);

/** Width of each column: its title, its declared width or its widest cell. */
export function columnWidths(
  columns: readonly Column[],
  rows: readonly (readonly string[])[],
): number[] {
  return columns.map((column, i) =>
    Math.max(column.title.length, column.width ?? 0, ...rows.map((row) => (row[i] ?? "").length)),
  );
}

export const tableHeader = (columns: readonly Column[], widths: readonly number[]): string[] => [
  columns
    .map((c, i) => pad(c.title, widths[i] ?? 0, c.right))
    .join("  ")
    .trimEnd(),
  widths.map((w) => "-".repeat(w)).join("  "),
];

export const tableRow = (
  columns: readonly Column[],
  widths: readonly number[],
  row: readonly string[],
): string =>
  columns
    .map((c, i) => pad(row[i] ?? "", widths[i] ?? 0, c.right))
    .join("  ")
    .trimEnd();

/** One line per column that has something to explain: its title, then what it says. */
export function legend(columns: readonly Column[]): string[] {
  const explained = columns.filter((c) => c.help !== undefined);
  const width = Math.max(0, ...explained.map((c) => c.title.length));
  return explained.map((c) => `${c.title.padEnd(width)}  ${c.help}`);
}

/** A share from 0 to 1 as a whole percentage. */
export const percent = (share: number): string => `${Math.round(share * 100)}%`;

/** The same, with a dash for a share that does not exist (no leader, no damage, no fight won). */
export const percentOrDash = (share: number | null | undefined): string =>
  share === null || share === undefined ? "-" : percent(share);

/**
 * Several shares in one cell, as bare whole percentages: "32/38/25". A dash
 * for one that does not exist.
 */
export const percents = (shares: readonly (number | null | undefined)[]): string =>
  shares
    .map((share) => (share === null || share === undefined ? "-" : String(Math.round(share * 100))))
    .join("/");

export const oneDecimal = (n: number): string => n.toFixed(1);
