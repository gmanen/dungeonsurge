/** Notes as they are written and read: a box to write one, and a card for each one written. */
import { h, replace } from "../dom.ts";
import { isOpen, pictureUrl, type Note, type Notes, type Subject } from "./notes.ts";
import "./feedback.css";

export const problem = (error: unknown): string => {
  const why = error instanceof Error ? error.message : (error as { message?: string })?.message;
  return `Not saved: ${why ?? String(error)} Your text is still here, so you can try again.`;
};

export interface Writer {
  readonly element: HTMLElement;
  readonly box: HTMLTextAreaElement;
  /** Sends what is written, if anything is. */
  send(): Promise<void>;
}

/** A box and a button. `save` gives the sentence to show once it is done; the text stays if it fails. */
export function createWriter(
  id: string,
  placeholder: string,
  save: (text: string) => Promise<string>,
  text = "",
): Writer {
  const box = h("textarea", {
    attrs: { id, rows: 4, placeholder, "aria-label": "Your feedback" },
    on: { input: () => update() },
  });
  box.value = text;
  const said = h("p", { class: "fb-said", attrs: { role: "status" } });
  const button = h(
    "button",
    {
      class: "primary",
      attrs: { type: "button", id: `${id}-save` },
      on: { click: () => void send() },
    },
    "Save",
  );
  let sending = false;
  function update(): void {
    button.disabled = sending || box.value.trim() === "";
    button.textContent = sending ? "Saving…" : "Save";
  }
  async function send(): Promise<void> {
    const words = box.value.trim();
    if (sending || words === "") return;
    sending = true;
    said.textContent = "";
    said.classList.remove("is-bad");
    update();
    try {
      const done = await save(words);
      // What was typed meanwhile is another note.
      if (box.value.trim() === words) box.value = "";
      said.textContent = done;
    } catch (error) {
      console.warn(error);
      said.textContent = problem(error);
      said.classList.add("is-bad");
    } finally {
      sending = false;
      update();
    }
  }
  update();
  return {
    box,
    send,
    element: h("div", { class: "fb-writer" }, box, h("div", { class: "fb-row" }, said, button)),
  };
}

/** What opens the entry a note is about; null when there is none to open. */
export type Opener = (about: Subject) => (() => void) | null;

const when = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

function whereText({ where }: Note): string {
  const seed = where.seed === undefined ? "" : `, seed ${where.seed}`;
  if (where.screen === "run") return `in a run${seed}`;
  return where.screen === "fight" ? `in a fight${seed}` : "in the game data";
}

function createCard(notes: Notes, note: Note, open: Opener | undefined) {
  const said = h("p", { class: "fb-said is-bad", attrs: { role: "status" } });
  const act = (work: Promise<void>) =>
    void work.catch((error: unknown) => {
      said.textContent = problem(error);
    });
  const button = (text: string, click: () => void) =>
    h("button", { class: "ed-small", attrs: { type: "button" }, on: { click } }, text);
  const words = h("p", { class: "fb-text" }, note.text);
  const actions = h("div", { class: "fb-row" });
  const goes = open?.(note.about);
  const usual = () =>
    replace(
      actions,
      goes && button("Open", goes),
      isOpen(note)
        ? button("Change", () => {
            const writer = createWriter(
              `fb-change-${note.id}`,
              "",
              async (text) => {
                await notes.change(note.id, { text });
                return "Saved.";
              },
              note.text,
            );
            words.replaceWith(writer.element);
            replace(actions);
            writer.box.focus();
          })
        : button("Not solved: open it again", () => act(notes.change(note.id, { status: "open" }))),
      button("Delete", () =>
        replace(
          actions,
          button("Yes, delete it", () => act(notes.remove(note.id))),
          button("Keep it", usual),
        ),
      ),
    );
  usual();
  return h(
    "article",
    { class: `fb-card${isOpen(note) ? "" : " is-done"}`, attrs: { "data-note": note.id } },
    h(
      "p",
      { class: "fb-head" },
      h("strong", null, note.about.name),
      h("span", { class: "muted" }, ` ${when(note.written)}, ${whereText(note)}`),
    ),
    words,
    note.picture !== undefined &&
      h(
        "a",
        { attrs: { href: pictureUrl(note.picture), target: "_blank", rel: "noopener" } },
        h("img", {
          class: "fb-picture",
          attrs: { src: pictureUrl(note.picture), alt: "What was on screen", loading: "lazy" },
        }),
      ),
    note.answer !== undefined && h("p", { class: "fb-answer" }, `Claude: ${note.answer}`),
    actions,
    said,
  );
}

export interface NoteList {
  readonly element: HTMLElement;
  update(): void;
}

/** The notes that `pick` picks. A card stays the same one until its note changes, so nobody is interrupted while writing. */
export function createNoteList(
  notes: Notes,
  pick: (list: readonly Note[]) => readonly Note[],
  open?: Opener,
): NoteList {
  const element = h("div", { class: "fb-list" });
  let cards = new Map<string, { key: string; card: HTMLElement }>();
  function update(): void {
    const next = new Map(
      pick(notes.list()).map((note) => {
        const key = JSON.stringify(note);
        const before = cards.get(note.id);
        return [
          note.id,
          before?.key === key ? before : { key, card: createCard(notes, note, open) },
        ];
      }),
    );
    cards = next;
    const wanted = [...next.values()].map((c) => c.card);
    if (
      wanted.length !== element.children.length ||
      wanted.some((c, i) => c !== element.children[i])
    )
      element.replaceChildren(...wanted);
  }
  update();
  return { element, update };
}
