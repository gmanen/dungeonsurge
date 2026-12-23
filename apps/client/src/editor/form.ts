/**
 * The form of one entry, built from its shape: every field the schema allows
 * can be filled in, whatever the schema becomes.
 */
import type { Shape } from "@dungeonsurge/content";
import help from "virtual:field-help";
import { h, type Child } from "../dom.ts";
import { blank, getAt, idFrom, label, optionOf, setAt, switchOption, type Path } from "./data.ts";
import { joinPath, type Links } from "./links.ts";

export interface Choice {
  id: string;
  name: string;
}

export interface FormOptions {
  shape: Extract<Shape, { kind: "object" }>;
  /** The field that names the entry: shown, not edited, since others refer to it. */
  key: string | undefined;
  links: Links;
  /** The entries of a collection, to choose from. */
  choices(collection: string): readonly Choice[];
  value(): unknown;
  /** `redraw`: fields came or went. `step`: what is being typed in, to undo it in one go. */
  change(value: unknown, redraw: boolean, step?: string): void;
  /** Goes to a linked entry. */
  open(collection: string, entry: string): void;
}

const LONG_TEXT = 48;
const idOf = (path: Path): string => `field-${path.join("-")}`;

/** Decision numbers mean nothing in a form. */
const readable = (text: string): string =>
  text
    .replace(/^(?:D\d+(?:, )?)+: /, "")
    .replace(/\s*\((?:[DQ]\d+|GDD [\d.]+)(?:, (?:[DQ]\d+|GDD [\d.]+))*\)/g, "")
    .replace(/`/g, "")
    .replace(/^[a-z]/, (letter) => letter.toUpperCase());

export function buildForm(o: FormOptions): HTMLElement {
  const set = (path: Path, next: unknown, redraw: boolean, order?: readonly string[]) =>
    o.change(setAt(o.value(), path, next, order), redraw, redraw ? undefined : idOf(path));
  const get = (path: Path) => getAt(o.value(), path);

  const button = (text: string, title: string, click: () => void, id?: string) =>
    h("button", { class: "ed-small", title, attrs: { type: "button", id }, on: { click } }, text);

  const select = (
    path: Path,
    options: readonly Choice[],
    value: string,
    choose: (value: string) => void,
    name: string,
    id = idOf(path),
  ) => {
    const known = options.some((x) => x.id === value);
    const el = h(
      "select",
      { attrs: { id, "aria-label": name }, on: { change: () => choose(el.value) } },
      !known && h("option", { attrs: { value } }, value === "" ? "Choose…" : `${value} (missing)`),
      options.map((x) => h("option", { attrs: { value: x.id } }, x.name)),
    );
    el.value = value;
    return el;
  };

  /** `schema`: the named schema around this value, whose comments explain its fields. */
  function control(shape: Shape, path: Path, place: string, name: string, schema: string): Child {
    const value = get(path);
    switch (shape.kind) {
      case "number": {
        const el = h("input", {
          attrs: {
            id: idOf(path),
            type: "number",
            step: shape.int ? 1 : "any",
            min: shape.min ?? (shape.int && shape.above !== undefined ? shape.above + 1 : null),
            max: shape.max,
            value: typeof value === "number" ? value : "",
            "aria-label": name,
          },
          on: {
            input: () => {
              // An empty box while typing is not a number yet: the last one stands.
              if (Number.isFinite(el.valueAsNumber)) set(path, el.valueAsNumber, false);
            },
            blur: () => {
              if (!Number.isFinite(el.valueAsNumber)) el.value = String(get(path));
            },
          },
        });
        return el;
      }
      case "text": {
        const target = shape.format === "id" ? o.links.get(place) : undefined;
        if (target !== undefined) {
          const id = String(value);
          const chosen = o.choices(target);
          return h(
            "span",
            { class: "ed-link" },
            select(path, chosen, id, (next) => set(path, next, true), name),
            chosen.some((x) => x.id === id) &&
              button("Open", `Go to ${id}`, () => o.open(target, id)),
          );
        }
        if (shape.format === "color") {
          const text = String(value);
          const well = h("input", {
            attrs: { id: idOf(path), type: "color", value: text, "aria-label": name },
            on: {
              input: () => {
                code.textContent = well.value;
                set(path, well.value, false);
              },
            },
          });
          const code = h("code", null, text);
          return h("span", { class: "ed-color" }, well, code);
        }
        const write = (el: HTMLInputElement | HTMLTextAreaElement) => () =>
          set(path, shape.format === "id" ? idFrom(el.value) : el.value, false);
        const text = String(value ?? "");
        if (
          shape.format !== "id" &&
          (text.length > LONG_TEXT || /description|about|signature/.test(place))
        ) {
          const el = h(
            "textarea",
            {
              attrs: {
                id: idOf(path),
                rows: Math.min(6, 2 + Math.floor(text.length / 60)),
                "aria-label": name,
              },
            },
            text,
          );
          el.addEventListener("input", write(el));
          return el;
        }
        const el = h("input", {
          attrs: { id: idOf(path), type: "text", value: text, "aria-label": name },
        });
        el.addEventListener("input", write(el));
        return el;
      }
      case "flag": {
        const el = h("input", {
          attrs: { id: idOf(path), type: "checkbox", checked: value === true, "aria-label": name },
          on: { change: () => set(path, el.checked, false) },
        });
        return el;
      }
      case "enum":
        return select(
          path,
          shape.values.map((v) => ({ id: v, name: label(v) })),
          String(value),
          (next) => set(path, next, true),
          name,
        );
      case "constant":
        return h("span", null, String(shape.value));
      case "nullable": {
        const none = value === null;
        const box = h("input", {
          attrs: { id: `${idOf(path)}-none`, type: "checkbox", checked: none },
          on: { change: () => set(path, box.checked ? null : blank(shape.shape), true) },
        });
        return h(
          "span",
          { class: "ed-link" },
          h("label", null, box, " None"),
          !none && control(shape.shape, path, place, name, schema),
        );
      }
      case "object":
        return object(shape, path, place, schema);
      case "list":
        return list(shape, path, place, name, schema);
      case "choice": {
        const at = optionOf(shape, value);
        const option = shape.options[at]!.shape;
        const names = shape.options.map((x, i) => ({
          id: String(i),
          name: x.value === undefined ? optionName(x.shape) : label(x.value),
        }));
        const tag =
          shape.tag === undefined ? undefined : `${shape.tag}=${shape.options[at]!.value}`;
        return h(
          "div",
          { class: "ed-choice" },
          select(
            path,
            names,
            String(at),
            (next) => set(path, switchOption(shape, value, Number(next)), true),
            `${name}: kind`,
            `${idOf(path)}-kind`,
          ),
          tag !== undefined && help[tag] && h("p", { class: "ed-help" }, readable(help[tag])),
          control(option, path, place, name, schema),
        );
      }
      case "record":
        return record(shape, path, place, name, schema);
    }
  }

  /** The options of a choice without names: a fixed number, or one that grows. */
  function optionName(shape: Shape): string {
    if (shape.kind === "number") return "One number";
    if (shape.kind === "object") return shape.fields.map((f) => label(f.name)).join(" and ");
    if (shape.kind === "list") return "Several";
    return "One";
  }

  function object(
    shape: Extract<Shape, { kind: "object" }>,
    path: Path,
    place: string,
    around: string,
    skip?: string,
  ): Child {
    const schema = shape.name ?? around;
    const value = (get(path) ?? {}) as Record<string, unknown>;
    const order = shape.fields.map((f) => f.name);
    const shown = shape.fields.filter(
      (f) => f.name !== skip && f.shape.kind !== "constant" && value[f.name] !== undefined,
    );
    const absent = shape.fields.filter((f) => f.name !== skip && value[f.name] === undefined);
    const plain = (s: Shape) => ["number", "enum", "flag"].includes(s.kind);
    const small = path.length > 0 && shown.length <= 4 && shown.every((f) => plain(f.shape));
    return h(
      "div",
      { class: small ? "ed-fields is-row" : "ed-fields" },
      shown.map((f) => {
        const at = [...path, f.name];
        const text = help[`${schema}.${f.name}`] ?? "";
        return field(
          label(f.name),
          readable(text),
          at,
          control(f.shape, at, joinPath(place, f.name), label(f.name), schema),
          f.optional ? () => set(at, undefined, true) : undefined,
          ["object", "list", "choice", "record"].includes(f.shape.kind),
        );
      }),
      absent.length > 0 &&
        h(
          "div",
          { class: "ed-add" },
          select(
            path,
            [
              { id: "", name: "Add a field…" },
              ...absent.map((f) => ({ id: f.name, name: label(f.name) })),
            ],
            "",
            (name) => {
              const f = absent.find((x) => x.name === name);
              if (f) set([...path, name], blank(f.shape), true, order);
            },
            "Add a field",
            `${idOf(path)}-add`,
          ),
        ),
    );
  }

  function field(
    name: string,
    text: string,
    path: Path,
    child: Child,
    remove: (() => void) | undefined,
    group: boolean,
  ): HTMLElement {
    return h(
      "div",
      { class: group ? "ed-field is-group" : "ed-field", attrs: { "data-field": path.join(".") } },
      h(
        "div",
        { class: "ed-label" },
        group ? h("strong", null, name) : h("label", { attrs: { for: idOf(path) } }, name),
        remove && button("×", `Remove ${name.toLowerCase()}`, remove),
      ),
      text !== "" && h("p", { class: "ed-help" }, text),
      child,
      h("p", { class: "ed-problem", attrs: { hidden: true } }),
    );
  }

  function list(
    shape: Extract<Shape, { kind: "list" }>,
    path: Path,
    place: string,
    name: string,
    schema: string,
  ): Child {
    const items = (get(path) ?? []) as unknown[];
    const { item } = shape;
    const link = item.kind === "text" && item.format === "id" ? o.links.get(place) : undefined;
    const move = (from: number, to: number) => {
      const next = [...items];
      next.splice(to, 0, ...next.splice(from, 1));
      set(path, next, true);
    };
    const tools = (i: number) =>
      h(
        "span",
        { class: "ed-tools" },
        i > 0 && button("↑", "Move up", () => move(i, i - 1), `${idOf([...path, i])}-up`),
        button("×", "Remove", () => set([...path, i], undefined, true)),
      );
    if (link !== undefined) {
      const all = o.choices(link);
      const left = all.filter((x) => !items.includes(x.id));
      return h(
        "div",
        { class: "ed-chips" },
        items.map((id, i) =>
          h(
            "span",
            { class: "ed-chip", attrs: { "data-field": [...path, i].join(".") } },
            h(
              "button",
              {
                class: "ed-chip-name",
                attrs: { type: "button" },
                on: { click: () => o.open(link, String(id)) },
              },
              all.find((x) => x.id === id)?.name ?? `${String(id)} (missing)`,
            ),
            tools(i),
          ),
        ),
        select(
          path,
          [{ id: "", name: "Add…" }, ...left],
          "",
          (id) => id !== "" && set(path, [...items, id], true),
          `Add to ${name.toLowerCase()}`,
          `${idOf(path)}-add`,
        ),
      );
    }
    return h(
      "div",
      { class: "ed-list" },
      items.map((_, i) =>
        h(
          "div",
          { class: "ed-item", attrs: { "data-field": [...path, i].join(".") } },
          h(
            "div",
            { class: "ed-item-body" },
            control(item, [...path, i], place, `${name} ${i + 1}`, schema),
          ),
          tools(i),
        ),
      ),
      button(
        "Add",
        `Add to ${name.toLowerCase()}`,
        () => set(path, [...items, blank(item)], true),
        `${idOf(path)}-add`,
      ),
    );
  }

  function record(
    shape: Extract<Shape, { kind: "record" }>,
    path: Path,
    place: string,
    name: string,
    schema: string,
  ): Child {
    const value = (get(path) ?? {}) as Record<string, unknown>;
    const link = o.links.get(joinPath(place, "{}"));
    const all: readonly Choice[] | undefined = shape.keys
      ? shape.keys.map((k) => ({ id: k, name: label(k) }))
      : link !== undefined
        ? o.choices(link)
        : undefined;
    const add = (key: string) => {
      if (key !== "" && !(key in value)) set([...path, key], blank(shape.value), true);
    };
    const typed = h("input", {
      attrs: {
        id: `${idOf(path)}-add`,
        type: "text",
        placeholder: "Name",
        "aria-label": `Add to ${name.toLowerCase()}`,
      },
    });
    return h(
      "div",
      { class: "ed-fields" },
      Object.keys(value).map((key) => {
        const at = [...path, key];
        return field(
          all?.find((x) => x.id === key)?.name ?? key,
          "",
          at,
          control(shape.value, at, place, key, schema),
          () => set(at, undefined, true),
          shape.value.kind !== "number",
        );
      }),
      all
        ? select(
            path,
            [{ id: "", name: "Add…" }, ...all.filter((x) => !(x.id in value))],
            "",
            add,
            `Add to ${name.toLowerCase()}`,
            `${idOf(path)}-add`,
          )
        : h(
            "span",
            { class: "ed-link" },
            typed,
            button("Add", "Add", () => add(typed.value.trim())),
          ),
    );
  }

  return h("div", { class: "ed-form" }, object(o.shape, [], "", "", o.key));
}

/** Puts each problem under its field, or under the nearest one around it. Returns those left over. */
export function showProblems(
  form: HTMLElement,
  problems: readonly { field: string; text: string }[],
): string[] {
  const rows = new Map<string, HTMLElement>();
  for (const row of form.querySelectorAll<HTMLElement>("[data-field]"))
    rows.set(row.dataset.field!, row);
  const texts = new Map<HTMLElement, string[]>();
  const left: string[] = [];
  for (const { field, text } of problems) {
    const steps = field.split(".");
    let line: HTMLElement | null = null;
    while (steps.length > 0 && !line) {
      line = rows.get(steps.join("."))?.querySelector<HTMLElement>(":scope > .ed-problem") ?? null;
      steps.pop();
    }
    if (line) texts.set(line, [...(texts.get(line) ?? []), text]);
    else left.push(field === "" ? text : `${label(field)}: ${text}`);
  }
  for (const line of form.querySelectorAll<HTMLElement>(".ed-problem")) {
    const mine = texts.get(line);
    line.hidden = !mine;
    line.textContent = mine?.join(" ") ?? "";
  }
  return left;
}
