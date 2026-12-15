/**
 * The customise panel of a party slot.
 *
 * PLACEHOLDER: the build editor (jobs, skill points, loadout, gear) will be
 * built here on top of the build API in core. Until then the panel lets a
 * build be edited as JSON, checked by the same schema and `validateBuild` as
 * everything else. Replace `customisePanel` and keep its signature: it gets a
 * build and reports a new one through `onApply`.
 */
import { CharacterBuildSchema, type CharacterBuild, type Content } from "@dungeonsurge/content";
import { validateBuild } from "@dungeonsurge/core";
import { h, replace } from "../dom.ts";

export interface CustomiseOptions {
  content: Content;
  /** "Slot 2", for the heading. */
  slotName: string;
  build: CharacterBuild;
  onApply(build: CharacterBuild): void;
  onClose(): void;
}

export function customisePanel(options: CustomiseOptions): HTMLElement {
  const { content, build } = options;
  const area = h("textarea", {
    class: "build-json",
    attrs: { spellcheck: false, rows: 22, "aria-label": "Build as JSON" },
  });
  area.value = JSON.stringify(build, null, 2);
  const messages = h("ul", { class: "problems" });

  /** The build in the text area, or the reasons it is not one. */
  function read(): { build: CharacterBuild } | { problems: string[] } {
    let raw: unknown;
    try {
      raw = JSON.parse(area.value);
    } catch (error) {
      return { problems: [`Not valid JSON: ${error instanceof Error ? error.message : error}`] };
    }
    const parsed = CharacterBuildSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        problems: parsed.error.issues.map(
          (issue) => `${issue.path.join(".") || "build"}: ${issue.message}`,
        ),
      };
    }
    try {
      const problems = validateBuild(content, parsed.data);
      return problems.length > 0 ? { problems } : { build: parsed.data };
    } catch (error) {
      return {
        problems: [`Could not check the build: ${error instanceof Error ? error.message : error}`],
      };
    }
  }

  function check(): CharacterBuild | null {
    const result = read();
    if ("build" in result) {
      replace(messages, h("li", { class: "ok" }, "This build is legal."));
      return result.build;
    }
    replace(
      messages,
      result.problems.map((problem) => h("li", null, problem)),
    );
    return null;
  }
  area.addEventListener("input", check);
  check();

  return h(
    "aside",
    { class: "customise", attrs: { "aria-label": `Customise ${options.slotName}` } },
    h(
      "div",
      { class: "customise-head" },
      h("h2", null, `Customise ${options.slotName}: ${build.name}`),
      h("button", { attrs: { type: "button" }, on: { click: options.onClose } }, "Close"),
    ),
    h(
      "p",
      { class: "muted" },
      "The build editor (jobs, skill points, loadout, gear) will live here. Until it does, the build can be edited as JSON; it is checked by the same rules as the presets.",
    ),
    area,
    messages,
    h(
      "div",
      { class: "customise-buttons" },
      h(
        "button",
        {
          class: "primary",
          attrs: { type: "button" },
          on: {
            click: () => {
              const next = check();
              if (next) options.onApply(next);
            },
          },
        },
        "Use this build",
      ),
      h("button", { attrs: { type: "button" }, on: { click: options.onClose } }, "Cancel"),
    ),
  );
}
