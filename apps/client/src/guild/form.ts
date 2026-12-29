/**
 * The papers one fills in at the desk: a name, a description beside a mirror,
 * a first skill. It only holds what is written on them; what comes of it is
 * worked out by the rules core (`register`).
 */
import { indexContent, type Content, type FormPart } from "@dungeonsurge/content";
import { nameProblem, withFace, withSex, type RegistrationForm } from "@dungeonsurge/core";
import { h, replace, type Child } from "../dom.ts";
import { drawSymbol, skillSymbol } from "../fight/symbols.ts";
import { choicePicture } from "../scene/models/heroes.ts";
import { guildStar } from "./card.ts";
import { wordList } from "./words.ts";

export interface FormOptions {
  content: Content;
  form: RegistrationForm;
  mirror: HTMLCanvasElement;
  /** Something else is written on it now. */
  onChange(form: RegistrationForm): void;
  onNext(): void;
  /** Back to the part before; absent on the first. */
  onBack?: (() => void) | undefined;
}

const TITLES: Record<FormPart, string> = {
  name: "Name",
  looks: "Description",
  skill: "First skill",
};
const PARTS = Object.keys(TITLES) as FormPart[];

/** One part of the form, as a sheet of paper. */
export function formSheet(part: FormPart, options: FormOptions): HTMLElement {
  const { content, onNext, onBack } = options;
  let { form } = options;
  const { registration } = content;
  const body = h("div", { class: `form-body form-${part}` });
  const trouble = h("p", { class: "form-trouble", attrs: { role: "alert" } });
  const last = part === PARTS.at(-1);
  const write = (next: RegistrationForm): void => {
    form = next;
    options.onChange(form);
  };

  function go(): void {
    const problem = part === "name" ? nameProblem(content, form.name) : null;
    trouble.textContent = problem ?? "";
    if (!problem) onNext();
  }

  /** Shows which one of a row is taken. */
  function tick(row: HTMLElement, id: string): void {
    for (const button of row.querySelectorAll("[data-choice]"))
      button.setAttribute("aria-checked", String(button.getAttribute("data-choice") === id));
  }

  /** A row of choices of which one is taken. */
  function choices<T extends { id: string; name: string }>(
    title: string,
    list: readonly T[],
    chosen: string,
    pick: (id: string) => void,
    face: (one: T) => { child: Child; color?: string },
  ): HTMLElement {
    const group = h(
      "div",
      {
        class: "choice-row",
        attrs: { role: "radiogroup", "aria-label": title || "Female or male" },
      },
      list.map((one) => {
        const { child, color } = face(one);
        return h(
          "button",
          {
            class: color ? "choice swatch" : "choice",
            title: one.name,
            style: color ? { "--swatch": color } : {},
            attrs: {
              type: "button",
              role: "radio",
              "aria-checked": String(one.id === chosen),
              "aria-label": one.name,
              "data-choice": one.id,
            },
            on: {
              click: () => {
                tick(group, one.id);
                pick(one.id);
              },
            },
          },
          child,
        );
      }),
    );
    return h(
      "div",
      { class: "choice-line", attrs: { "data-row": title.toLowerCase().replace(" ", "-") } },
      title !== "" && h("h4", null, title),
      group,
    );
  }

  const worded = (one: { name: string }) => ({ child: one.name });
  const pictured = ({ part }: { part: string }) => ({
    child: h("img", { attrs: { src: choicePicture(part), alt: "", draggable: "false" } }),
  });
  const coloured = (one: { color: string }) => ({ child: null, color: one.color });

  function drawLooks(): void {
    const sex = registration.sexes.find((s) => s.id === form.sex)!;
    const eyes = choices(
      "Eyes",
      sex.gazes,
      form.gaze,
      (gaze) => write({ ...form, gaze }),
      pictured,
    );
    // On a narrow page the first of it stays above the rest, with the mirror (`form-top`).
    const top = h(
      "div",
      { class: "form-top" },
      h("div", { class: "form-mirror" }, options.mirror),
      choices(
        "",
        registration.sexes,
        form.sex,
        (id) => {
          write(withSex(content, form, id));
          drawLooks();
        },
        worded,
      ),
      choices("Hair", sex.hair, form.hair, (hair) => write({ ...form, hair }), pictured),
    );
    replace(
      body,
      top,
      choices(
        "Hair colour",
        registration.hairColors,
        form.hairColor,
        (hairColor) => write({ ...form, hairColor }),
        coloured,
      ),
      choices(
        "Face",
        sex.faces,
        form.face,
        (face) => {
          write(withFace(content, form, face));
          // The eyes that come with it are ticked too.
          tick(eyes, form.gaze);
        },
        pictured,
      ),
      eyes,
      choices(
        "Eye colour",
        registration.eyes,
        form.eyes,
        (color) => write({ ...form, eyes: color }),
        coloured,
      ),
      choices("Skin", registration.skins, form.skin, (skin) => write({ ...form, skin }), coloured),
    );
  }

  function drawName(): void {
    const field = h("input", {
      class: "form-name-field",
      attrs: {
        type: "text",
        value: form.name,
        "aria-label": "Your name",
        autocomplete: "off",
        autocapitalize: "words",
        spellcheck: "false",
        enterkeyhint: "done",
      },
      on: {
        input: () => {
          trouble.textContent = "";
          write({ ...form, name: field.value });
        },
        keydown: (e) => {
          if (e.key !== "Enter" || e.isComposing) return;
          e.preventDefault();
          e.stopPropagation();
          go();
        },
      },
    });
    replace(
      body,
      h("label", { class: "form-signature" }, h("span", null, "I, the undersigned,"), field),
    );
  }

  function drawSkills(): void {
    const { skills } = indexContent(content);
    const group = h(
      "div",
      { class: "skill-choices", attrs: { role: "radiogroup", "aria-label": "First skill" } },
      registration.skills.map((offer) => {
        const skill = skills.get(offer.skill)!;
        const button = h(
          "button",
          {
            class: "skill-choice",
            attrs: {
              type: "button",
              role: "radio",
              "aria-checked": String(form.skill === skill.id),
              "data-choice": skill.id,
            },
            on: {
              click: () => {
                for (const other of group.children)
                  other.setAttribute("aria-checked", String(other === button));
                write({ ...form, skill: skill.id });
              },
            },
          },
          h("span", { class: "pass-symbol" }, drawSymbol(skillSymbol(skill, content))),
          h("b", null, skill.name),
          h("span", null, skill.description),
        );
        return button;
      }),
    );
    const texts = registration.skills.map(({ skill }) => skills.get(skill)!.description);
    replace(body, group, wordList(content, texts));
  }

  ({ name: drawName, looks: drawLooks, skill: drawSkills })[part]();

  return h(
    "section",
    { class: "guild-form", attrs: { "aria-label": `Registration: ${TITLES[part]}` } },
    h(
      "header",
      { class: "form-head" },
      h("span", { class: "pass-star" }, guildStar()),
      h("h2", null, TITLES[part]),
      h("span", { class: "form-page" }, `${PARTS.indexOf(part) + 1} of ${PARTS.length}`),
    ),
    body,
    trouble,
    h(
      "footer",
      { class: "form-foot" },
      onBack &&
        h(
          "button",
          { attrs: { type: "button", "data-form": "back" }, on: { click: onBack } },
          "Back",
        ),
      h(
        "button",
        { class: "primary", attrs: { type: "button", "data-form": "next" }, on: { click: go } },
        last ? "Sign" : "Next",
      ),
    ),
  );
}
