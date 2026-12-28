/**
 * The data editor: jobs and skills as trees, everything else as lists, one
 * form for all of them. Changes are drafts (`drafts.ts`): the game is played
 * with them at once, and they enter the repository with `pnpm content:apply`.
 */
import {
  applyDrafts,
  collections,
  entriesOf,
  rawContent,
  writeDraft,
  type Collection,
  type Draft,
  type RawContent,
} from "@dungeonsurge/content";
import { h, replace, type Child } from "../dom.ts";
import { blank, brief, differences, idFrom, label } from "./data.ts";
import type { DraftStore, SaveState } from "./drafts.ts";
import { buildForm, showProblems, type Choice } from "./form.ts";
import { linksOf, type Links } from "./links.ts";
import { createLookPanel } from "./look.ts";
import { findProblems, problemsOf, type Problem } from "./problems.ts";
import { layoutTree } from "./tree.ts";
import { showVoices } from "./voices.ts";
import { createNoteList, createWriter, type NoteList } from "../feedback/cards.ts";
import { about, isOpen, noteId, type Notes, type Subject } from "../feedback/notes.ts";
import "./editor.css";

type Entry = Record<string, unknown>;
type View = "tree" | "edits" | "feedback" | (string & {});

export interface EditorOptions {
  root: HTMLElement;
  store: DraftStore;
  notes: Notes;
  onBack(): void;
  /** Plays a voice recording. */
  hear(file: string): void;
}

export interface EditorScreen {
  close(): void;
}

const NODE = { width: 164, height: 50, across: 212, down: 62 };

/** What is edited most, when the data has it; the rest follows in the order of the data. */
const OFTEN = ["companions", "items", "affixes", "presets", "statuses", "quests.templates"];

const SAVED: Record<SaveState, string> = {
  browser: "Saved in this browser only",
  memory: "Not saved: this page may not store anything",
  saving: "Saving…",
  saved: "Saved",
  failed: "Could not save. It will be tried again with your next change.",
};

const nameOf = (entry: Entry, key: string | undefined, id: string): string =>
  typeof entry.name === "string" && entry.name !== "" ? entry.name : key === "id" ? id : label(id);

export function openEditor({ root, store, notes, onBack, hear }: EditorOptions): EditorScreen {
  const all = collections();
  const byId = new Map(all.map((c) => [c.id, c]));
  const jobs = byId.get("jobs")!;
  const skills = byId.get("skills")!;
  const linkCache = new Map<string, Links>();
  const linksFor = (c: Collection): Links => {
    const links = linkCache.get(c.id) ?? linksOf(rawContent, c);
    linkCache.set(c.id, links);
    return links;
  };

  let raw: RawContent = applyDrafts(rawContent, store.list());
  let problems: readonly Problem[] = findProblems(raw);
  let view: View = "tree";
  let job = [...entriesOf(raw, jobs).keys()][0] ?? "";
  let selected: { collection: Collection; entry: string } | null = null;
  let search = "";
  /** The name box of a new entry is open. */
  let adding: { collection: Collection; start: Entry; note: string } | null = null;
  let removing = false;
  let checking: ReturnType<typeof setTimeout> | undefined;

  const status = h("span", { class: "ed-status", attrs: { role: "status" } });
  const undo = h(
    "button",
    { attrs: { type: "button", id: "ed-undo" }, on: { click: () => store.undo() } },
    "Undo",
  );
  const nav = h("nav", { class: "ed-nav", attrs: { "aria-label": "Game data" } });
  const main = h("main", { class: "ed-main" });
  const side = h("aside", { class: "ed-side" });
  const page = h(
    "div",
    { class: "ed-screen" },
    h(
      "header",
      { class: "ed-head" },
      h(
        "button",
        { attrs: { type: "button", id: "ed-back" }, on: { click: onBack } },
        "Back to the game",
      ),
      h("h1", null, "Game data"),
      status,
      undo,
    ),
    h("div", { class: "ed-body" }, nav, main, side),
  );

  const draftOf = (c: Collection, entry: string) => store.get(c.id, entry);
  const choices = (id: string): readonly Choice[] => {
    const c = byId.get(id);
    if (!c) return [];
    return [...entriesOf(raw, c)].map(([key, entry]) => ({
      id: key,
      name: nameOf(entry, c.key, key),
    }));
  };
  const original = (c: Collection, entry: string): Entry | null =>
    entriesOf(rawContent, c).get(entry) ?? null;

  function go(collection: string, entry: string): void {
    const c = byId.get(collection);
    if (!c) return;
    selected = { collection: c, entry };
    adding = null;
    removing = false;
    if (c === jobs) {
      job = entry;
      view = "tree";
    } else if (c === skills) {
      const owner = entriesOf(raw, skills).get(entry)?.job;
      if (typeof owner === "string") {
        job = owner;
        view = "tree";
      } else view = c.id;
    } else view = c.id;
    draw();
    side.scrollTop = 0;
  }

  // --- feedback for Claude ------------------------------------------------------

  const writerFor = (subject: Subject, id: string, placeholder: string) =>
    createWriter(id, placeholder, async (text) => {
      await notes.add(noteId(), { text, about: subject, where: { screen: "editor" } });
      return "Saved for Claude.";
    });

  /** What is written about each entry, kept while the editor is open: a half-written note survives a look elsewhere. */
  const blocks = new Map<string, { element: HTMLElement; list: NoteList; update(): void }>();
  function feedbackOn(c: Collection, entry: string, name: string): HTMLElement {
    const key = `${c.id} ${entry}`;
    let block = blocks.get(key);
    if (!block) {
      const subject = { kind: c.id, id: entry, name };
      const list = createNoteList(notes, (all) => about(all, subject));
      const title = h("summary", { attrs: { id: "ed-feedback" } });
      const element = h(
        "details",
        { class: "fb-entry" },
        title,
        writerFor(subject, "ed-feedback-text", "What should change, or what do you like?").element,
        list.element,
      );
      const update = () => {
        element.hidden = !notes.available;
        const count = about(notes.list(), subject).filter(isOpen).length;
        title.textContent = count > 0 ? `Feedback for Claude (${count})` : "Feedback for Claude";
        list.update();
      };
      blocks.set(key, (block = { element, list, update }));
    }
    block.update();
    return block.element;
  }

  const openNotes = (kind: string, id?: string): number =>
    notes
      .list()
      .filter((n) => isOpen(n) && n.about.kind === kind && (id === undefined || n.about.id === id))
      .length;

  const canOpen = ({ kind, id }: Subject): boolean => {
    const c = byId.get(kind);
    return c !== undefined && entriesOf(raw, c).has(id);
  };
  const openSubject = (subject: Subject) =>
    canOpen(subject) ? () => go(subject.kind, subject.id) : null;
  const waiting = createNoteList(notes, (all) => all.filter(isOpen), openSubject);
  const done = createNoteList(notes, (all) => all.filter((n) => !isOpen(n)), openSubject);
  const general = writerFor(
    { kind: "other", id: "", name: "The game as a whole" },
    "ed-feedback-general",
    "Something about the game as a whole. For one thing, open it and write there, or press Feedback while playing.",
  );
  const feedbackView = (): Child =>
    h(
      "section",
      { class: "ed-edits" },
      h("h2", null, "My feedback"),
      general.element,
      h("h2", null, "Waiting for Claude"),
      waiting.element,
      !notes.list().some(isOpen) && h("p", { class: "muted" }, "Nothing is waiting."),
      notes.list().some((n) => !isOpen(n)) && [h("h2", null, "Done"), done.element],
    );

  function show(next: View): void {
    view = next;
    search = "";
    adding = null;
    removing = false;
    const c = byId.get(next);
    selected = c && c.key === undefined ? { collection: c, entry: "" } : null;
    draw();
  }

  function save(c: Collection, entry: string, value: Entry | null, step?: string): void {
    store.put(c.id, entry, value, original(c, entry), step);
  }

  // --- the parts of the page ----------------------------------------------------

  function drawHead(): void {
    status.textContent = SAVED[store.saving];
    status.classList.toggle("is-bad", store.saving === "failed" || store.saving === "memory");
    undo.disabled = !store.canUndo;
  }

  function drawNav(): void {
    const item = (id: View, text: string, count: number, bad: boolean) =>
      h(
        "button",
        {
          class: bad ? "has-problem" : undefined,
          attrs: {
            type: "button",
            id: `ed-nav-${id.replace(".", "-")}`,
            "aria-current": view === id,
          },
          on: { click: () => show(id) },
        },
        text,
        count > 0 && h("span", { class: "ed-count" }, count),
      );
    const drafts = store.list();
    const edits = (ids: readonly string[]) =>
      drafts.filter((d) => ids.includes(d.collection)).length;
    const bad = (ids: readonly string[]) => problems.some((p) => ids.includes(p.collection ?? ""));
    const tree = [jobs.id, skills.id];
    const section = (c: Collection) =>
      item(
        c.id,
        c === skills ? "All skills" : label(c.id) + (c.key === undefined ? " settings" : ""),
        c === skills ? 0 : edits([c.id]),
        bad([c.id]),
      );
    replace(
      nav,
      item("edits", "My edits", drafts.length, problems.length > 0),
      notes.available && item("feedback", "My feedback", notes.list().filter(isOpen).length, false),
      item("tree", "Jobs and skills", edits(tree), bad(tree)),
      OFTEN.flatMap((id) => byId.get(id) ?? []).map(section),
      h("h3", null, "Everything else"),
      all.filter((c) => c !== jobs && !OFTEN.includes(c.id)).map(section),
    );
  }

  const markOf = (c: Collection, entry: string): string =>
    [
      problemsOf(problems, c, entry).length > 0 && "has-problem",
      draftOf(c, entry) && "is-edited",
      selected?.collection === c && selected.entry === entry && "is-selected",
    ]
      .filter(Boolean)
      .join(" ");

  function drawTree(
    c: Collection,
    entries: [string, Entry][],
    parents: (e: Entry) => string[],
    about: (e: Entry) => string,
  ): Child {
    const layout = layoutTree(entries.map(([id, e]) => ({ id, parents: parents(e) })));
    const at = new Map(layout.nodes.map((n) => [n.id, n]));
    const x = (n: { column: number }) => n.column * NODE.across;
    const y = (n: { row: number }) => n.row * NODE.down;
    const width = Math.max(0, (layout.columns - 1) * NODE.across + NODE.width);
    const height = Math.max(0, (layout.rows - 1) * NODE.down + NODE.height);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    svg.setAttribute("aria-hidden", "true");
    for (const edge of layout.edges) {
      const from = at.get(edge.from)!;
      const to = at.get(edge.to)!;
      const [x1, y1] = [x(from) + NODE.width, y(from) + NODE.height / 2];
      const [x2, y2] = [x(to), y(to) + NODE.height / 2];
      const bend = Math.max(20, (x2 - x1) / 2);
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", `M${x1} ${y1}C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`);
      svg.append(path);
    }
    return h(
      "div",
      { class: "ed-tree-scroll" },
      h(
        "div",
        { class: "ed-tree", style: { width: `${width}px`, height: `${height}px` } },
        svg,
        entries.map(([id, e]) =>
          h(
            "button",
            {
              class: `ed-node ${markOf(c, id)}${c === jobs && id === job ? " is-open" : ""}`,
              style: { left: `${x(at.get(id)!)}px`, top: `${y(at.get(id)!)}px` },
              attrs: { type: "button", "data-entry": id },
              on: { click: () => go(c.id, id) },
            },
            h("strong", null, nameOf(e, c.key, id)),
            h("span", null, about(e)),
          ),
        ),
      ),
    );
  }

  const addButton = (c: Collection, text: string, start: Entry, id: string) =>
    h(
      "button",
      {
        attrs: { type: "button", id },
        on: {
          click: () => {
            adding = { collection: c, start, note: "" };
            draw();
            document.getElementById("ed-new-name")?.focus();
          },
        },
      },
      text,
    );

  /** Asks for the name of a new entry; its id comes from it and stays. */
  function newEntry(): Child {
    if (!adding) return null;
    const { collection: c, start, note } = adding;
    // Entries named after another one (the monster of a combat entry) are chosen, not named.
    const link = c.key === "id" ? undefined : linksFor(c).get(c.key!);
    const taken = entriesOf(raw, c);
    const free = link === undefined ? [] : choices(link).filter((x) => !taken.has(x.id));
    const box =
      link === undefined
        ? h("input", { attrs: { id: "ed-new-name", type: "text", placeholder: "Name" } })
        : h(
            "select",
            { attrs: { id: "ed-new-name" } },
            free.map((x) => h("option", { attrs: { value: x.id } }, x.name)),
          );
    const create = (event: Event) => {
      event.preventDefault();
      const id = link === undefined ? idFrom(box.value) : box.value;
      const refuse = (text: string) => {
        adding = { collection: c, start, note: text };
        const typed = box.value;
        draw();
        const again = document.getElementById("ed-new-name") as HTMLInputElement | null;
        if (again) again.value = typed;
        again?.focus();
      };
      if (id === "") return refuse("Give it a name first.");
      if (taken.has(id)) return refuse(`There is already one with the id "${id}".`);
      const value: Entry = {
        ...(blank(c.shape) as Entry),
        ...structuredClone(start),
        [c.key!]: id,
      };
      if (link === undefined && c.shape.fields.some((f) => f.name === "name"))
        value.name = box.value.trim();
      save(c, id, value);
      go(c.id, id);
    };
    return h(
      "form",
      { class: "ed-new", on: { submit: create } },
      h("label", { attrs: { for: "ed-new-name" } }, "New: "),
      box,
      h("button", { class: "primary", attrs: { type: "submit", id: "ed-new-create" } }, "Create"),
      h(
        "button",
        {
          attrs: { type: "button" },
          on: {
            click: () => {
              adding = null;
              draw();
            },
          },
        },
        "Cancel",
      ),
      note !== "" && h("p", { class: "ed-problem" }, note),
    );
  }

  const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

  function treeView(): Child {
    const jobList = [...entriesOf(raw, jobs)];
    const ofCompanions = jobList.filter(([, j]) => j.holder === "companion");
    const ofPlayer = jobList.filter(([, j]) => j.holder !== "companion");
    const mine = [...entriesOf(raw, skills)].filter(([, s]) => s.job === job);
    const current = entriesOf(raw, jobs).get(job);
    const parents = (j: Entry) => strings(j.parents);
    const count = new Map<string, number>();
    for (const s of entriesOf(raw, skills).values())
      count.set(String(s.job), (count.get(String(s.job)) ?? 0) + 1);
    const size = (j: Entry) => {
      const n = count.get(String(j.id)) ?? 0;
      return `${n} skill${n === 1 ? "" : "s"}`;
    };
    const skillLine = (s: Entry) =>
      [
        label(String(s.kind)),
        s.innate === true ? "innate" : `max ${String(s.maxLevel)}`,
        typeof s.evolves === "string" &&
          `evolves ${entriesOf(raw, skills).get(s.evolves)?.name ?? s.evolves}`,
      ]
        .filter(Boolean)
        .join(", ");
    return [
      h(
        "section",
        null,
        h("h2", null, "Jobs of the player"),
        drawTree(jobs, ofPlayer, parents, size),
        h("h2", null, "Jobs of the companions"),
        drawTree(jobs, ofCompanions, parents, size),
        h(
          "div",
          { class: "ed-actions" },
          current &&
            current.holder !== "companion" &&
            addButton(
              jobs,
              `New job after ${nameOf(current, "id", job)}`,
              {
                tier: Number(current.tier) + 1,
                parents: [job],
                requirements: structuredClone(current.requirements),
              },
              "ed-add-job",
            ),
          addButton(
            jobs,
            "New companion job",
            { holder: "companion", tier: 2, role: "" },
            "ed-add-companion-job",
          ),
        ),
        adding?.collection === jobs && newEntry(),
      ),
      current &&
        h(
          "section",
          { class: "ed-skills" },
          h("h2", null, `Skills of the ${nameOf(current, "id", job)}`),
          mine.length > 0
            ? drawTree(
                skills,
                mine,
                (s) =>
                  Array.isArray(s.prerequisites)
                    ? (s.prerequisites as Entry[]).map((p) => String(p.skill))
                    : [],
                skillLine,
              )
            : h("p", { class: "muted" }, "No skills yet."),
          h(
            "div",
            { class: "ed-actions" },
            addButton(skills, "New skill", { job }, "ed-add-skill"),
            selected?.collection === skills &&
              mine.some(([id]) => id === selected?.entry) &&
              addButton(
                skills,
                `New skill after ${choices("skills").find((x) => x.id === selected?.entry)?.name}`,
                { job, prerequisites: [{ skill: selected.entry, level: 1 }] },
                "ed-add-after",
              ),
          ),
          adding?.collection === skills && newEntry(),
        ),
    ];
  }

  function listView(c: Collection): Child {
    const words = search.trim().toLowerCase();
    const entries = [...entriesOf(raw, c)].filter(
      ([id, e]) => words === "" || `${id} ${nameOf(e, c.key, id)}`.toLowerCase().includes(words),
    );
    const box = h("input", {
      attrs: {
        id: "ed-search",
        type: "text",
        placeholder: "Search",
        value: search,
        "aria-label": "Search",
      },
      on: {
        input: () => {
          search = box.value;
          draw(false);
        },
      },
    });
    const line = (e: Entry): string => {
      const text = e.description ?? e.about ?? e.signature;
      if (typeof text === "string") return text;
      return c.shape.fields
        .filter((f) => ["number", "enum"].includes(f.shape.kind) && e[f.name] !== undefined)
        .slice(0, 4)
        .map((f) => `${label(f.name)}: ${String(e[f.name])}`)
        .join(", ");
    };
    return h(
      "section",
      null,
      h("h2", null, label(c.id)),
      h("div", { class: "ed-actions" }, box, addButton(c, "New", {}, "ed-add")),
      adding?.collection === c && newEntry(),
      h(
        "div",
        { class: "ed-entries" },
        entries.map(([id, e]) =>
          h(
            "button",
            {
              class: `ed-entry ${markOf(c, id)}`,
              attrs: { type: "button", "data-entry": id },
              on: { click: () => go(c.id, id) },
            },
            h("strong", null, nameOf(e, c.key, id)),
            h("span", null, line(e)),
            openNotes(c.id, id) > 0 &&
              h("span", { class: "ed-count" }, `Feedback: ${openNotes(c.id, id)}`),
          ),
        ),
        entries.length === 0 && h("p", { class: "muted" }, "Nothing here."),
      ),
    );
  }

  const titleOf = (d: Draft): string => {
    const c = byId.get(d.collection);
    if (d.entry === "") return `${label(d.collection)} settings`;
    const entry = (d.value ?? d.base) as Entry | null;
    return entry ? nameOf(entry, c?.key, d.entry) : d.entry;
  };

  function editsView(): Child {
    const drafts = store.list();
    const note = h("p", { class: "muted", attrs: { role: "status" } });
    const text = h("textarea", {
      attrs: {
        id: "ed-copy-text",
        rows: 6,
        readonly: true,
        hidden: true,
        "aria-label": "Your edits as text",
      },
    });
    const copy = () => {
      text.value = JSON.stringify(drafts.map(writeDraft), null, 1);
      const byHand = () => {
        text.hidden = false;
        text.select();
        note.textContent = "Copy this text and paste it to Claude.";
      };
      if (!navigator.clipboard) return byHand();
      navigator.clipboard
        .writeText(text.value)
        .then(() => (note.textContent = "Copied. Paste it to Claude."), byHand);
    };
    const online = store.saving === "saved" || store.saving === "saving";
    return h(
      "section",
      { class: "ed-edits" },
      h("h2", null, "My edits"),
      h(
        "p",
        null,
        drafts.length === 0
          ? "Nothing changed yet. Pick something on the left: what you change is saved as you go, and the game uses it as soon as you go back to it."
          : online
            ? "The game already uses these for you. To make them part of the game for good, tell Claude to bring in your edits. They leave this list once that is done."
            : "The game already uses these for you, in this browser. To make them part of the game for good, copy them and paste them to Claude.",
      ),
      problems.length > 0 &&
        h(
          "div",
          { class: "ed-warning" },
          h(
            "strong",
            null,
            problems.every((p) => p.playable)
              ? "Nobody can be picked for a fight while their build breaks the rules:"
              : "The game leaves your edits out until this is put right:",
          ),
          h(
            "ul",
            null,
            problems.map((p) =>
              h(
                "li",
                null,
                p.collection !== undefined &&
                  p.entry !== undefined && [
                    h(
                      "button",
                      {
                        class: "ed-small",
                        attrs: { type: "button" },
                        on: { click: () => go(p.collection!, p.entry!) },
                      },
                      p.entry === "" ? label(p.collection) : p.entry,
                    ),
                    " ",
                  ],
                p.field !== "" && `${label(p.field)}: `,
                p.text,
              ),
            ),
          ),
        ),
      drafts.map((d) => {
        const state = store.state(d);
        const changes = d.value === null || d.base === null ? [] : differences(d.base, d.value);
        return h(
          "article",
          { class: "ed-draft", attrs: { "data-draft": `${d.collection} ${d.entry}` } },
          h(
            "div",
            { class: "ed-label" },
            h("strong", null, titleOf(d)),
            h(
              "span",
              { class: "muted" },
              `${label(d.collection)}${d.value === null ? ", removed" : d.base === null ? ", new" : ""}`,
            ),
            d.value !== null &&
              state !== "lost" &&
              h(
                "button",
                {
                  class: "ed-small",
                  attrs: { type: "button" },
                  on: { click: () => go(d.collection, d.entry) },
                },
                "Open",
              ),
            h(
              "button",
              {
                class: "ed-small",
                attrs: { type: "button" },
                on: { click: () => store.drop(d.collection, d.entry) },
              },
              "Take back",
            ),
          ),
          state === "outdated" &&
            h(
              "p",
              { class: "ed-problem" },
              "The game's own version changed after you began. Your edit replaces it; take it back to see the new one.",
            ),
          state === "lost" &&
            h("p", { class: "ed-problem" }, "The game no longer has this kind of data."),
          changes.length > 0 &&
            h(
              "ul",
              null,
              changes.map((x) =>
                h(
                  "li",
                  null,
                  `${x.path.map((s) => (typeof s === "number" ? s + 1 : label(s))).join(", ")}: `,
                  h("del", null, brief(x.from)),
                  " → ",
                  h("ins", null, brief(x.to)),
                ),
              ),
            ),
        );
      }),
      drafts.length > 0 &&
        h(
          "div",
          { class: "ed-actions" },
          h(
            "button",
            { attrs: { type: "button", id: "ed-copy" }, on: { click: copy } },
            "Copy my edits",
          ),
        ),
      text,
      note,
    );
  }

  function drawMain(): void {
    const c = byId.get(view);
    replace(
      main,
      view === "tree"
        ? treeView()
        : view === "edits"
          ? editsView()
          : view === "feedback"
            ? feedbackView()
            : c && c.key !== undefined
              ? listView(c)
              : h(
                  "section",
                  null,
                  h("h2", null, `${label(view)} settings`),
                  h("p", { class: "muted" }, "One set of values for the whole game."),
                ),
    );
  }

  let form: HTMLElement | null = null;
  const look = createLookPanel({
    raw: () => raw,
    change: (value, redraw, step) => {
      if (!selected) return;
      formStale = redraw;
      save(selected.collection, selected.entry, value, step);
    },
    settled: () => draw(),
  });
  const leftOver = h("p", { class: "ed-problem", attrs: { id: "ed-problems" } });

  function drawSide(): void {
    form = null;
    const value = selected && entriesOf(raw, selected.collection).get(selected.entry);
    side.hidden = !value;
    page.classList.toggle("has-side", Boolean(value));
    look.show(selected?.collection.id ?? "", value || null);
    if (!selected || !value) return replace(side);
    const { collection: c, entry } = selected;
    form = buildForm({
      shape: c.shape,
      key: c.key,
      links: linksFor(c),
      choices,
      value: () => entriesOf(raw, c).get(entry),
      change: (next, redraw, step) => {
        formStale = redraw;
        save(c, entry, next as Entry, step);
      },
      open: go,
    });
    const draft = draftOf(c, entry);
    replace(
      side,
      h(
        "div",
        { class: "ed-side-head" },
        h(
          "button",
          {
            class: "ed-small",
            attrs: { type: "button", id: "ed-close" },
            on: {
              click: () => {
                selected = null;
                if (c.key === undefined) view = "edits";
                draw();
              },
            },
          },
          "Close",
        ),
        h("h2", null, entry === "" ? `${label(c.id)} settings` : nameOf(value, c.key, entry)),
        entry !== "" &&
          h("code", { title: "Its id: other data refers to it, so it does not change" }, entry),
      ),
      h(
        "div",
        { class: "ed-actions" },
        draft &&
          h(
            "button",
            {
              attrs: { type: "button", id: "ed-revert" },
              on: { click: () => store.drop(c.id, entry) },
            },
            draft.base === null ? "Take it back" : "Back to the game's version",
          ),
        c.key === "id" &&
          addButton(
            c,
            "Duplicate",
            Object.fromEntries(Object.entries(value).filter(([k]) => k !== "id" && k !== "name")),
            "ed-duplicate",
          ),
        c.key !== undefined &&
          (removing
            ? [
                h(
                  "button",
                  {
                    class: "danger",
                    attrs: { type: "button", id: "ed-remove-yes" },
                    on: {
                      click: () => {
                        selected = null;
                        removing = false;
                        save(c, entry, null);
                      },
                    },
                  },
                  "Yes, remove it",
                ),
                h(
                  "button",
                  {
                    attrs: { type: "button" },
                    on: {
                      click: () => {
                        removing = false;
                        draw();
                      },
                    },
                  },
                  "Keep it",
                ),
              ]
            : h(
                "button",
                {
                  attrs: { type: "button", id: "ed-remove" },
                  on: {
                    click: () => {
                      removing = true;
                      draw();
                    },
                  },
                },
                "Remove",
              )),
      ),
      feedbackOn(c, entry, entry === "" ? `${label(c.id)} settings` : nameOf(value, c.key, entry)),
      look.element,
      leftOver,
      form,
    );
  }

  function drawProblems(): void {
    if (!form || !selected) return;
    const mine = problemsOf(problems, selected.collection, selected.entry);
    leftOver.textContent = showProblems(form, mine).join(" ");
    leftOver.hidden = leftOver.textContent === "";
    if (selected.collection.id === "companions")
      showVoices(
        form,
        selected.entry,
        entriesOf(raw, selected.collection).get(selected.entry),
        hear,
      );
  }

  /** The form is only rebuilt when it must be: typing goes on undisturbed. */
  function draw(withForm = true): void {
    const focus = document.activeElement?.id;
    const caret =
      document.activeElement instanceof HTMLInputElement && document.activeElement.type === "text"
        ? document.activeElement.selectionStart
        : null;
    const [mainAt, sideAt] = [main.scrollTop, side.scrollTop];
    drawHead();
    drawNav();
    drawMain();
    if (withForm) drawSide();
    drawProblems();
    main.scrollTop = mainAt;
    side.scrollTop = sideAt;
    if (focus && document.activeElement?.id !== focus) {
      const again = document.getElementById(focus);
      again?.focus({ preventScroll: true });
      if (caret !== null && again instanceof HTMLInputElement)
        again.setSelectionRange(caret, caret);
    }
  }

  let formStale = true;
  const seen = () => store.list();
  let last = seen();
  const unsubscribe = store.subscribe((outside) => {
    const now = seen();
    const changed = now.length !== last.length || now.some((d, i) => d !== last[i]);
    last = now;
    if (!changed && !outside) return drawHead();
    raw = applyDrafts(rawContent, now);
    const redraw = formStale || outside;
    formStale = true;
    if (redraw) {
      problems = findProblems(raw);
      return draw();
    }
    if (selected)
      look.show(
        selected.collection.id,
        entriesOf(raw, selected.collection).get(selected.entry) ?? null,
      );
    // Typing: the checks wait for a pause.
    drawHead();
    clearTimeout(checking);
    checking = setTimeout(() => {
      problems = findProblems(raw);
      draw(false);
    }, 200);
  });

  const unsubscribeNotes = notes.subscribe(() => {
    for (const block of blocks.values()) block.update();
    waiting.update();
    done.update();
    draw(false);
  });

  const keys = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.key.toLowerCase() !== "z")
      return;
    event.preventDefault();
    store.undo();
  };
  document.addEventListener("keydown", keys);

  replace(root, page);
  draw();
  return {
    close() {
      clearTimeout(checking);
      unsubscribe();
      unsubscribeNotes();
      look.close();
      document.removeEventListener("keydown", keys);
      page.remove();
    },
  };
}
