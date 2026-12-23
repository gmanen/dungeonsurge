/** The lines a companion says, in its form: which have a voice, to be heard, and which only show as text. */
import { voiceFile } from "@dungeonsurge/content";
import files from "virtual:recordings";
import { h } from "../dom.ts";
import { getAt } from "./data.ts";

const recorded: ReadonlySet<string> = new Set(files);

/** Whether a field of a companion is a line it says: "lines.help.0", "bonds.1.lines.fallen.0". */
export const isLine = (field: string): boolean => /^(bonds\.\d+\.)?lines\.\w+\.\d+$/.test(field);

/** The recording of a line as it is written now, or null when there is none. */
export function recordingOf(companion: string, text: string): string | null {
  const file = voiceFile(companion, text);
  return recorded.has(file) ? file : null;
}

/** Marks every line in the form. Called again after each change, since other words are another recording. */
export function showVoices(
  form: HTMLElement,
  companion: string,
  value: unknown,
  play: (file: string) => void,
): void {
  for (const row of form.querySelectorAll<HTMLElement>("[data-field]")) {
    const field = row.dataset.field!;
    if (!isLine(field)) continue;
    row.querySelector(":scope > .ed-voice")?.remove();
    const steps = field.split(".").map((s) => (/^\d+$/.test(s) ? Number(s) : s));
    const text = getAt(value, steps);
    if (typeof text !== "string" || text === "") continue;
    const file = recordingOf(companion, text);
    row.append(
      file
        ? h(
            "button",
            {
              class: "ed-small ed-voice",
              title: "Hear it",
              attrs: { type: "button", "aria-label": `Hear "${text}"` },
              on: { click: () => play(file) },
            },
            "Hear",
          )
        : h("span", { class: "ed-voice muted" }, "No voice yet"),
    );
  }
}
