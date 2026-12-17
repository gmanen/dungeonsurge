/**
 * The build editor of a party slot: level, jobs, skill points, loadout and
 * gear, with the fight-ready result next to them. It edits the player's own
 * character or a companion (D24, D27): a companion keeps its one job, spends
 * its points in that job's small tree, and every active skill it learns is a
 * rule (D30: no limit, nothing to equip), which the editor shows in full,
 * says whether it is live or idle with the party at hand, and lets the player
 * put in order (D23). The player's own character keeps its loadout of five.
 *
 * It holds no build rule. Every change is one call to the pure build API of
 * the rules core (`character/edit.ts`): the `...Options` functions say what is
 * possible and why not, the `with...` functions make the change or refuse it
 * with a sentence, and that sentence is what the editor shows. A button whose
 * action is blocked looks disabled but still takes the click, so the reason
 * can be read where everyone looks.
 */
import {
  buildHolder,
  companionJobs,
  indexContent,
  type CharacterBuild,
  type Content,
  type Job,
} from "@dungeonsurge/content";
import {
  affixOptions,
  equipmentBySlot,
  itemOptions,
  jobOptions,
  loadoutOptions,
  pointsSummary,
  skillOptions,
  skillSummary,
  withItem,
  withJob,
  withLevel,
  withLoadoutSkill,
  withoutItem,
  withoutJob,
  withoutLoadoutSkill,
  withSkillPoint,
  type BuildEdit,
  type EquippedItem,
  type JobOption,
  type SkillOption,
  type SkillUser,
} from "@dungeonsurge/core";
import { comboParty, ruleStanding, type ComboMember } from "../comboText.ts";
import {
  attackFact,
  describeAffixEffect,
  describeAttack,
  describeOnHit,
  itemFacts,
  jobName,
  resourceInfo,
  skillName,
  slotName,
} from "../describe.ts";
import { h, replace, type Child } from "../dom.ts";
import { fallbackRule, reactionText, ruleText, skillFacts, skillTooltip } from "../skillText.ts";
import { count, formatNumber, percent, titleCase } from "../text.ts";
import { comboPanel } from "./comboPanel.ts";
import {
  blankBuild,
  blankFor,
  buildResult,
  draftFor,
  fitDraft,
  ruleOrder,
  withDraftAffix,
  withLoadoutMove,
  type BuildResult,
  type ItemDraft,
} from "./editor.ts";
import type { BuildLibrary } from "./library.ts";
import { presetsFor, type Holder } from "./model.ts";

export interface CustomiseOptions {
  content: Content;
  /** "Your character", "Companion 2": the heading. */
  slotName: string;
  /** Whose build the slot takes: the player's own character, or a companion. */
  holder: Holder;
  /** The build to edit; null starts from an empty build of the slot's kind. */
  build: CharacterBuild | null;
  /** The player's saved builds: offered as starting points. */
  library: BuildLibrary;
  /** Level an empty build starts at (the encounter's recommended level). Default 1. */
  startLevel?: number;
  /**
   * The party as it would fight with `build` in this slot, the player's
   * character first: the editor then says which rules are live or idle and
   * shows the party's combos as they change (D28, D30).
   */
  partyWith?(build: CharacterBuild): readonly CharacterBuild[];
  /** "Use this build" was pressed. */
  onApply(build: CharacterBuild): void;
  /** The build was deleted from the library. */
  onDelete(id: string): void;
  onClose(): void;
}

/** The item picker open under a slot. */
interface Picker {
  slot: string;
  /** Which copy of the slot (0 or 1 for rings). */
  copy: number;
  /** Position in `build.equipment` of the item being changed; null when the slot is empty. */
  replace: number | null;
  draft: ItemDraft;
}

interface ActionProps {
  /** Tells the buttons apart: keeps keyboard focus across redraws, and lets a script find them. */
  key: string;
  /** `data-edit` and friends. */
  data: Record<string, string | number>;
  /** Why the action is not possible, from the rules core; null or absent when it is. */
  blocker?: string | null;
  class?: string;
  title?: string;
  /** Show the blocker in a small box under the button while it is pointed at or focused. */
  pop?: boolean;
  run(): void;
}

export function customisePanel(options: CustomiseOptions): HTMLElement {
  const { content, library } = options;
  const index = indexContent(content);

  const companionSlot = options.holder === "companion";
  /** A new build of the slot's kind: the player's character, or a companion of a job (the first one in the data unless given). */
  const fresh = (job?: string): CharacterBuild =>
    job !== undefined
      ? blankBuild(content, options.startLevel, job)
      : (blankFor(content, options.holder, options.startLevel) ??
        blankBuild(content, options.startLevel));

  /** What Reset goes back to: the build the editor was opened on, or the last starting point picked. */
  let origin: CharacterBuild = options.build ?? fresh();
  let build: CharacterBuild = origin;
  /** The last refusal, in the words of the rules core. */
  let refusal: string | null = null;
  let picker: Picker | null = null;
  let deleteArmed = false;

  // --- elements that live as long as the editor --------------------------------

  const nameInput = h("input", {
    class: "editor-name",
    attrs: {
      type: "text",
      maxlength: 40,
      "aria-label": "Character name",
      "data-edit": "name",
      "data-key": "name",
    },
    on: {
      input: () => {
        const name = nameInput.value.trim();
        if (name === "" || name === build.name) return;
        build = { ...build, name };
        refusal = null;
        render();
      },
      blur: () => {
        if (nameInput.value.trim() === "") nameInput.value = build.name;
      },
    },
  });
  nameInput.value = build.name;

  const tools = h("div", { class: "editor-tools" });
  const banner = h("div", { class: "editor-banner", attrs: { role: "status" } });
  const character = h("section", { class: "editor-col editor-character" });
  const skills = h("section", { class: "editor-col editor-skills" });
  const outcome = h("section", { class: "editor-col editor-outcome" });

  const root = h(
    "aside",
    {
      class: "editor",
      attrs: {
        role: "dialog",
        "aria-label": `Build editor: ${options.slotName}`,
        tabindex: -1,
      },
      on: {
        keydown: (event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          if (picker) {
            picker = null;
            render();
          } else {
            options.onClose();
          }
        },
      },
    },
    h("header", { class: "editor-head" }, h("h2", null, options.slotName), nameInput, tools),
    banner,
    h("div", { class: "editor-columns" }, character, skills, outcome),
  );

  // --- changing the build -------------------------------------------------------

  /** Takes the answer of the build API: the new build, or its sentence for the banner. */
  function attempt(edit: BuildEdit): void {
    if (edit.ok) {
      build = edit.build;
      refusal = null;
    } else {
      refusal = edit.error;
    }
    deleteArmed = false;
    render();
  }

  function startFrom(next: CharacterBuild): void {
    origin = next;
    build = next;
    refusal = null;
    picker = null;
    deleteArmed = false;
    nameInput.value = build.name;
    render();
  }

  /** A button of the editor. With a `blocker` it looks disabled, and a click shows the reason. */
  function action(label: Child, props: ActionProps): HTMLElement {
    const blocker = props.blocker ?? null;
    const button = h(
      "button",
      {
        class: [props.class, blocker !== null && "is-disabled"].filter(Boolean).join(" "),
        title: blocker === null ? props.title : props.pop ? undefined : blocker,
        attrs: {
          type: "button",
          "data-key": props.key,
          "aria-disabled": blocker !== null ? "true" : undefined,
          // "−" and "+" alone say nothing to a screen reader.
          "aria-label": props.pop ? props.title : undefined,
          ...Object.fromEntries(Object.entries(props.data).map(([k, v]) => [`data-${k}`, v])),
        },
        on: { click: props.run },
      },
      label,
    );
    if (!props.pop) return button;
    return h(
      "span",
      { class: "step-wrap" },
      button,
      blocker !== null && h("span", { class: "why-pop" }, blocker),
    );
  }

  // --- header and banner ----------------------------------------------------------

  function renderTools(): void {
    const saved = library.get(build.id) !== undefined;
    // Only builds of the slot's kind are starting points: a companion is not a character.
    const presets = presetsFor(content, options.holder);
    const own = library.list().filter((b) => buildHolder(content, b) === options.holder);
    const select = h(
      "select",
      {
        attrs: { "aria-label": "Start from", "data-edit": "start-from", "data-key": "start-from" },
        on: {
          change: () => {
            const [kind, id] = select.value.split(":");
            const next =
              kind === "empty"
                ? fresh()
                : kind === "job"
                  ? fresh(id)
                  : kind === "preset"
                    ? index.presets.get(id ?? "")
                    : library.get(id ?? "");
            if (next) startFrom(next);
          },
        },
      },
      h("option", { attrs: { value: "", selected: true, disabled: true } }, "Start from..."),
      // A companion starts from its job: one empty build per companion job in the data.
      companionSlot
        ? companionJobs(content).map((job) =>
            h(
              "option",
              { attrs: { value: `job:${job.id}` } },
              `A new ${job.name}${job.role ? ` · ${job.role}` : ""}`,
            ),
          )
        : h("option", { attrs: { value: "empty" } }, "An empty build"),
      presets.length > 0 &&
        h(
          "optgroup",
          { attrs: { label: companionSlot ? "Companion presets" : "Presets" } },
          presets.map((preset) =>
            h(
              "option",
              { attrs: { value: `preset:${preset.id}` } },
              companionSlot
                ? `${preset.name} · ${jobName(content, preset.jobs[0] ?? "")} · level ${preset.level}`
                : `${preset.name} · ${titleCase(preset.id)} · level ${preset.level}`,
            ),
          ),
        ),
      own.length > 0 &&
        h(
          "optgroup",
          { attrs: { label: companionSlot ? "Your companions" : "Your builds" } },
          own.map((saved) =>
            h(
              "option",
              { attrs: { value: `saved:${saved.id}` } },
              `${saved.name} · level ${saved.level}`,
            ),
          ),
        ),
    );

    replace(
      tools,
      select,
      action("Reset", {
        key: "reset",
        data: { edit: "reset" },
        title: "Undo every change made since the editor opened or a starting point was picked",
        run: () => startFrom(origin),
      }),
      saved &&
        action(deleteArmed ? "Click again to delete" : "Delete saved build", {
          key: "delete",
          data: { edit: "delete" },
          class: deleteArmed ? "danger" : "",
          title: "Remove this build from your saved builds",
          run: () => {
            if (!deleteArmed) {
              deleteArmed = true;
              render();
              return;
            }
            library.remove(build.id);
            options.onDelete(build.id);
          },
        }),
      h("span", { class: "editor-spacer" }),
      action("Cancel", { key: "cancel", data: { edit: "cancel" }, run: options.onClose }),
      action("Use this build", {
        key: "apply",
        data: { edit: "apply" },
        class: "primary",
        run: () => options.onApply(build),
      }),
    );
  }

  function renderBanner(): void {
    banner.className = `editor-banner${refusal ? " is-refusal" : ""}`;
    banner.textContent =
      refusal ??
      (library.persistent
        ? "Every change is checked by the game rules. A greyed button still answers a click with its reason."
        : "Every change is checked by the game rules. This browser does not let the page save builds: they last until it is closed.");
  }

  // --- level, points and jobs -------------------------------------------------------

  function renderCharacter(): void {
    const points = pointsSummary(content, build);
    const down = withLevel(content, build, build.level - 1);
    const levelInput = h("input", {
      class: "level-input",
      attrs: {
        type: "number",
        min: 1,
        step: 1,
        value: build.level,
        "aria-label": "Level",
        "data-edit": "level",
        "data-key": "level",
      },
      on: {
        change: () => {
          const level = Number(levelInput.value);
          if (level !== build.level) attempt(withLevel(content, build, level));
        },
      },
    });

    const companion = buildHolder(content, build) === "companion";
    const choices = jobOptions(content, build);
    const held = build.jobs.flatMap((id) => choices.find((o) => o.job.id === id) ?? []);
    const others = choices.filter((o) => !o.held);
    const spentIn = new Map(points.perJob.map((p) => [p.job.id, p]));

    const jobRow = (o: JobOption): HTMLElement => {
      const blocker = o.held ? o.dropBlocker : o.takeBlocker;
      const inJob = spentIn.get(o.job.id);
      return h(
        "div",
        {
          class: `job-row${o.held ? " is-held" : ""}${blocker ? " is-blocked" : ""}`,
          attrs: { "data-job": o.job.id },
        },
        h(
          "div",
          { class: "job-main" },
          h("b", null, o.job.name),
          h(
            "span",
            { class: "muted small" },
            o.held && inJob
              ? inJob.max === null
                ? ` ${count(inJob.spent, "point")}`
                : ` ${inJob.spent} of ${inJob.max} points`
              : ` from level ${o.job.requirements.level}`,
          ),
          h("div", { class: "muted small" }, o.job.signature),
          // Why it cannot be taken, always in view: the list is where jobs are chosen.
          !o.held && o.takeBlocker && h("div", { class: "why" }, o.takeBlocker),
          o.held && o.dropBlocker && h("div", { class: "why soft" }, o.dropBlocker),
        ),
        o.held
          ? action("Drop", {
              key: `drop-job:${o.job.id}`,
              data: { edit: "drop-job", job: o.job.id },
              blocker: o.dropBlocker,
              title: "Drop the job and get back the points spent on its skills",
              run: () => attempt(withoutJob(content, build, o.job.id)),
            })
          : action("Take", {
              key: `take-job:${o.job.id}`,
              data: { edit: "take-job", job: o.job.id },
              blocker: o.takeBlocker,
              run: () => attempt(withJob(content, build, o.job.id)),
            }),
      );
    };

    replace(
      character,
      h("h3", null, "Level"),
      h(
        "div",
        { class: "level-row" },
        action("−", {
          key: "level-down",
          data: { edit: "level-down" },
          class: "step",
          pop: true,
          blocker: down.ok ? null : down.error,
          title: "One level down",
          run: () => attempt(withLevel(content, build, build.level - 1)),
        }),
        levelInput,
        action("+", {
          key: "level-up",
          data: { edit: "level-up" },
          class: "step",
          title: "One level up: one more skill point",
          run: () => attempt(withLevel(content, build, build.level + 1)),
        }),
      ),
      h("h3", null, "Skill points"),
      h(
        "div",
        { class: "points" },
        h("span", null, h("b", null, points.total), " total"),
        h("span", null, h("b", null, points.spent), " spent"),
        h(
          "span",
          { class: points.left < 0 ? "is-over" : points.left > 0 ? "is-free" : "" },
          h("b", null, points.left),
          " left",
        ),
      ),
      h(
        "ul",
        { class: "job-points" },
        points.perJob.map((p) =>
          h(
            "li",
            null,
            h("span", null, p.job.name),
            h(
              "span",
              { class: "meter" },
              h("i", {
                style: {
                  width: `${p.max ? Math.min(100, (p.spent / p.max) * 100) : p.spent > 0 ? 100 : 0}%`,
                },
              }),
            ),
            h("span", { class: "muted" }, p.max === null ? `${p.spent}` : `${p.spent} / ${p.max}`),
          ),
        ),
      ),
      companion
        ? companionJobBox()
        : [
            h("h3", null, "Jobs held"),
            held.map(jobRow),
            h("h3", null, "Other jobs"),
            others.length > 0
              ? others.map(jobRow)
              : h("p", { class: "muted" }, "Every job is held."),
          ],
    );
  }

  /**
   * A companion's one job (D22): what it is there for, and the other
   * companion jobs, each a way to start a new companion.
   */
  function companionJobBox(): Child {
    const job = index.jobs.get(build.jobs[0] ?? "");
    const about = (j: Job): Child => [
      h("b", null, j.name),
      j.role !== undefined && h("span", { class: "tag role" }, j.role),
      h("div", { class: "muted small" }, j.signature),
      j.versionOf !== undefined &&
        h(
          "div",
          { class: "muted small" },
          `The companion version of ${jobName(content, j.versionOf)}.`,
        ),
    ];
    const others = companionJobs(content).filter((j) => j.id !== job?.id);
    return [
      h("h3", null, "Companion job"),
      job
        ? h(
            "div",
            { class: "job-row is-held", attrs: { "data-job": job.id } },
            h(
              "div",
              { class: "job-main" },
              about(job),
              h(
                "div",
                { class: "why soft" },
                `A companion keeps its job. ${build.name}'s points go in the ${job.name} tree; the AI plays it on the rules you put in order.`,
              ),
            ),
          )
        : h("p", { class: "why" }, "This companion has no job in the game data."),
      others.length > 0 && h("h3", null, "Other companion jobs"),
      others.map((other) =>
        h(
          "div",
          { class: "job-row", attrs: { "data-job": other.id } },
          h("div", { class: "job-main" }, about(other)),
          action("Start new", {
            key: `new-companion:${other.id}`,
            data: { edit: "new-companion", job: other.id },
            title: `Start again from an empty ${other.name} at level ${build.level}: points, rules and gear are reset`,
            run: () => startFrom(blankBuild(content, build.level, other.id)),
          }),
        ),
      ),
    ];
  }

  // --- skill trees --------------------------------------------------------------------

  function renderSkills(result: BuildResult): void {
    const all = skillOptions(content, build);
    const points = pointsSummary(content, build);
    const levelOf = new Map(all.map((o) => [o.skill.id, o.level]));
    /** The build with one skill at another level: what its numbers would be. */
    const at = (skillId: string, level: number): SkillUser | null =>
      result.spec ? { ...result.spec, skills: { ...result.spec.skills, [skillId]: level } } : null;
    const factsAt = (skillId: string, level: number): string[] => {
      const user = at(skillId, level);
      return user ? skillFacts(content, user, skillId) : [];
    };

    const skillRow = (o: SkillOption): HTMLElement => {
      const skill = o.skill;
      const innate = skill.innate === true;
      const shown = Math.max(1, o.level);
      const facts = factsAt(skill.id, shown);
      // A skill with a trigger is a rule (D23): when it applies gets a line of its own.
      const user = skill.trigger ? at(skill.id, shown) : null;
      const rule = user ? ruleText(content, user, skill.id) : null;
      const shownFacts = rule ? rule.then : facts;
      const next =
        !innate && o.level > 0 && o.level < o.maxLevel
          ? factsAt(skill.id, o.level + 1).filter((line) => !facts.includes(line))
          : [];
      const base = skill.evolves === undefined ? undefined : index.skills.get(skill.evolves);
      const evolution = index.evolvedBy.get(skill.id);

      return h(
        "div",
        {
          class: `skill-row kind-${skill.kind}${o.level > 0 ? " is-learned" : ""}`,
          attrs: { "data-skill": skill.id },
        },
        h(
          "div",
          { class: "skill-points" },
          innate
            ? h(
                "span",
                { class: "granted", title: o.addBlocker ?? undefined },
                "granted by the job",
              )
            : [
                action("−", {
                  key: `remove-point:${skill.id}`,
                  data: { edit: "remove-point", skill: skill.id },
                  class: "step",
                  pop: true,
                  blocker: o.removeBlocker,
                  title: `Take a point back from ${skill.name}`,
                  run: () => attempt(withSkillPoint(content, build, skill.id, -1)),
                }),
                h(
                  "span",
                  { class: "pips", title: `Level ${o.level} of ${o.maxLevel}` },
                  Array.from({ length: o.maxLevel }, (_, i) =>
                    h("i", { class: i < o.level ? "pip on" : "pip" }),
                  ),
                ),
                action("+", {
                  key: `add-point:${skill.id}`,
                  data: { edit: "add-point", skill: skill.id },
                  class: "step",
                  pop: true,
                  blocker: o.addBlocker,
                  title: `Spend a point on ${skill.name}`,
                  run: () => attempt(withSkillPoint(content, build, skill.id, 1)),
                }),
              ],
        ),
        h(
          "div",
          { class: "skill-body" },
          h(
            "div",
            { class: "skill-title" },
            h("b", null, skill.name),
            h("span", { class: "muted" }, innate ? " innate" : ` ${o.level} / ${o.maxLevel}`),
            skill.kind !== "active" && h("span", { class: "tag" }, skill.kind),
            base && h("span", { class: "tag evolves" }, `evolves ${base.name}`),
            evolution &&
              h(
                "span",
                { class: "tag evolves" },
                `evolves into ${evolution.name}${evolution.job ? ` (${jobName(content, evolution.job)})` : ""}`,
              ),
            skill.prerequisites.map((pre) =>
              h(
                "span",
                {
                  class: `tag ${(levelOf.get(pre.skill) ?? 0) >= pre.level ? "met" : "unmet"}`,
                },
                `needs ${skillName(content, pre.skill)} ${pre.level}`,
              ),
            ),
          ),
          h("p", { class: "skill-text" }, skill.description),
          rule && h("p", { class: "skill-rule" }, h("span", { class: "tag" }, "rule"), rule.when),
          shownFacts.length > 0 &&
            h(
              "p",
              { class: "skill-facts" },
              o.level === 0 && h("i", null, "At level 1: "),
              shownFacts.join(" "),
            ),
          next.length > 0 &&
            h("p", { class: "skill-facts next" }, h("i", null, "Next level: "), next.join(" ")),
          base &&
            h(
              "p",
              { class: "skill-facts" },
              `Takes ${base.name}'s place in the loadout; ${base.name}'s levels keep counting.`,
            ),
        ),
      );
    };

    replace(
      skills,
      points.perJob.map(({ job, spent, max }) => {
        const rows = all.filter((o) => o.skill.job === job.id);
        return h(
          "div",
          { class: "tree", attrs: { "data-job": job.id } },
          h(
            "div",
            { class: "tree-head" },
            h("h3", null, job.name),
            h(
              "span",
              { class: "muted small" },
              max === null ? count(spent, "point") : `${spent} of ${max} points`,
            ),
          ),
          rows.length > 0
            ? rows.map(skillRow)
            : h("p", { class: "muted small" }, "This job has no skills in the game data yet."),
        );
      }),
    );
  }

  // --- result, loadout, gear -------------------------------------------------------------

  function resultBox(result: BuildResult): Child {
    const spec = result.spec;
    if (!spec) {
      return h("p", { class: "why" }, "This build is too broken to work out a fighter from it.");
    }
    const always = Object.keys(spec.skills).filter(
      (id) => (spec.skills[id] ?? 0) > 0 && index.skills.get(id)?.kind !== "active",
    );
    const fact = (name: string, value: string | number, title?: string): HTMLElement =>
      h("span", { class: "fact", title }, h("span", { class: "muted" }, `${name} `), value);
    return [
      h(
        "div",
        { class: "stat-grid" },
        content.stats.map((stat) =>
          h(
            "span",
            { class: "stat", title: `${stat.name}: ${stat.description}` },
            h("b", null, stat.id.toUpperCase()),
            ` ${formatNumber(spec.stats[stat.id] ?? 0)}`,
          ),
        ),
      ),
      h(
        "div",
        { class: "facts" },
        fact("HP", result.hp),
        fact("Mana", result.mana),
        fact("Move", result.movement, "Hexes per turn"),
        fact(
          "Points",
          result.actionPoints,
          "Action points per turn: attacks and skills cost some, moving costs none",
        ),
        fact("Armor", formatNumber(spec.armor)),
        fact(
          "Attack",
          attackFact(content, spec.attack),
          `Basic attack, set by the weapon: ${describeAttack(content, spec.attack)}`,
        ),
      ),
      (result.resources.length > 0 || spec.onHit.length > 0 || always.length > 0) &&
        h(
          "div",
          { class: "pills" },
          result.resources.map((pool) => {
            const info = resourceInfo(content, pool.resource);
            return h(
              "span",
              {
                class: "pill resource",
                title: info.description || index.skills.get(pool.skill)?.description,
                style: info.color ? { "border-color": info.color } : {},
              },
              `${info.name} `,
              h("span", { class: "muted" }, `up to ${formatNumber(pool.max)}`),
            );
          }),
          always.map((id) =>
            h(
              "span",
              { class: "pill", title: skillTooltip(content, spec, id).join("\n") },
              skillName(content, id),
              h("span", { class: "muted" }, ` ${index.skills.get(id)?.kind ?? ""}`),
            ),
          ),
          spec.onHit.map((effect) =>
            h(
              "span",
              { class: "pill" },
              `${percent(effect.chance)} on hit: ${describeOnHit(content, effect.apply)}`,
            ),
          ),
        ),
      h(
        "ul",
        { class: "problems", attrs: { "data-legal": result.problems.length === 0 ? "yes" : "no" } },
        result.problems.length > 0
          ? result.problems.map((problem) => h("li", null, problem))
          : h("li", { class: "ok" }, "This build is legal."),
      ),
    ];
  }

  /** The party with the build being edited in its slot, as combos are read; null when unknown. */
  function partyNow(): { members: ComboMember[]; member: number } | null {
    if (!options.partyWith) return null;
    const builds = options.partyWith(build);
    return { members: comboParty(content, builds), member: builds.indexOf(build) };
  }

  function loadoutBox(result: BuildResult): Child {
    const companion = buildHolder(content, build) === "companion";
    const spec = result.spec;
    const choices = loadoutOptions(content, build);
    const byId = new Map(choices.map((o) => [o.skill.id, o]));
    const party = companion ? partyNow() : null;
    const tip = (id: string): string | undefined =>
      spec ? skillTooltip(content, spec, id).join("\n") : undefined;
    const title = (id: string): HTMLElement => {
      const cost = spec ? (skillSummary(content, spec, id)?.apCost ?? 0) : 0;
      return h(
        "span",
        { class: "loadout-name" },
        skillName(content, id),
        h(
          "span",
          { class: "muted small" },
          ` level ${spec?.skills[id] ?? 0}${cost > 0 ? ` · ${cost} AP` : ""}`,
        ),
      );
    };
    /** A companion's rule written out: when it applies, and what the companion then does (D23). */
    const written = (id: string): Child => {
      if (!companion || !spec) return null;
      const rule = ruleText(content, spec, id);
      return h(
        "div",
        { class: "loadout-rule" },
        h("div", { class: "rule-when" }, rule.when),
        rule.then.length > 0 && h("div", { class: "rule-then" }, rule.then.join(" ")),
      );
    };
    /** Live or idle with the party at hand, and why (D30). */
    const standingLine = (id: string): Child => {
      if (!party || party.member < 0) return null;
      const standing = ruleStanding(content, party.members, party.member, id);
      return h(
        "div",
        {
          class: `rule-standing is-${standing.state}`,
          attrs: { "data-standing": standing.state, "data-rule": id },
        },
        standing.text,
      );
    };
    const reactions = spec
      ? Object.keys(spec.skills).filter(
          (id) => (spec.skills[id] ?? 0) > 0 && index.skills.get(id)?.kind === "reaction",
        )
      : [];
    // The player's character: its loadout, on its keys. A companion: every
    // active skill it has learned, in the order it fights with (D30).
    const order = ruleOrder(content, build);

    return [
      companion &&
        h(
          "p",
          { class: "muted small" },
          `Every active skill ${build.name} learns is a rule: there is nothing to equip and no limit. On its turn it applies the first rule that holds, from the top, and starts again while it has action points left.`,
        ),
      // In order: for the player's character the number is the key that uses the skill;
      // for a companion it is the rule's place in the queue.
      order.map((id, i) => {
        const up = withLoadoutMove(content, build, id, -1);
        const down = withLoadoutMove(content, build, id, 1);
        const name = skillName(content, id);
        return h(
          "div",
          {
            class: "loadout-row is-equipped",
            title: tip(id),
            attrs: { "data-skill": id, "data-position": i + 1 },
          },
          h("kbd", null, i + 1),
          title(id),
          h(
            "span",
            { class: "loadout-buttons" },
            action("↑", {
              key: `loadout-up:${id}`,
              data: { edit: "loadout-up", skill: id },
              class: "step",
              pop: true,
              blocker: up.ok ? null : up.error,
              title: companion ? `Try ${name} earlier` : `Move ${name} to an earlier key`,
              run: () => attempt(withLoadoutMove(content, build, id, -1)),
            }),
            action("↓", {
              key: `loadout-down:${id}`,
              data: { edit: "loadout-down", skill: id },
              class: "step",
              pop: true,
              blocker: down.ok ? null : down.error,
              title: companion ? `Try ${name} later` : `Move ${name} to a later key`,
              run: () => attempt(withLoadoutMove(content, build, id, 1)),
            }),
            // A companion's rule leaves with its last skill point, not with a button (D30).
            !companion &&
              action("Remove", {
                key: `loadout-remove:${id}`,
                data: { edit: "loadout-remove", skill: id },
                run: () => attempt(withoutLoadoutSkill(content, build, id)),
              }),
          ),
          written(id),
          standingLine(id),
        );
      }),
      order.length === 0 &&
        h(
          "p",
          { class: "muted small" },
          companion
            ? "No rule yet: spend a point on an active skill in the tree, and it becomes one."
            : "No active skill equipped.",
        ),
      companion && h("p", { class: "loadout-otherwise" }, fallbackRule(content)),
      !companion &&
        choices
          .filter((o) => !o.equipped)
          .map((o) =>
            h(
              "div",
              {
                class: "loadout-row",
                title: tip(o.skill.id),
                attrs: { "data-skill": o.skill.id },
              },
              h("kbd", { class: "off" }, "–"),
              title(o.skill.id),
              h(
                "span",
                { class: "loadout-buttons" },
                action("Add", {
                  key: `loadout-add:${o.skill.id}`,
                  data: { edit: "loadout-add", skill: o.skill.id },
                  blocker: o.equipBlocker,
                  run: () => attempt(withLoadoutSkill(content, build, o.skill.id)),
                }),
              ),
            ),
          ),
      // An entry the rules would not offer (a damaged saved build) can still be taken out.
      !companion &&
        build.loadout.some((id) => !byId.has(id)) &&
        h("p", { class: "why soft" }, "Some equipped skills are not usable by this build."),
      // A companion's reactions are rules too: they fire on their own, so they have no place in the order.
      companion && reactions.length > 0 && h("h4", null, "Reactions, on their own"),
      companion &&
        reactions.map((id) =>
          h(
            "div",
            { class: "loadout-row is-reaction", title: tip(id), attrs: { "data-reaction": id } },
            h("kbd", { class: "off" }, "•"),
            title(id),
            h("span", { class: "loadout-buttons" }),
            h(
              "div",
              { class: "loadout-rule" },
              h(
                "div",
                { class: "rule-when" },
                (spec && reactionText(content, spec, id)) ??
                  index.skills.get(id)?.description ??
                  "",
              ),
            ),
          ),
        ),
    ];
  }

  function itemLine(held: EquippedItem): Child {
    const rarity = index.rarities.get(held.instance.rarity);
    return [
      h(
        "span",
        { class: "item-name", style: { color: rarity?.color ?? "#ffffff" } },
        held.item.name,
      ),
      h("span", { class: "muted small" }, ` ${rarity?.name ?? titleCase(held.instance.rarity)}`),
      held.instance.affixes.length > 0 &&
        h(
          "span",
          { class: "affix-name small" },
          ` · ${held.instance.affixes.map((id) => index.affixes.get(id)?.name ?? titleCase(id)).join(", ")}`,
        ),
    ];
  }

  function pickerBox(open: Picker): HTMLElement {
    const { draft } = open;
    const item = index.items.get(draft.item);
    const rarity = index.rarities.get(draft.rarity);
    const fitting = affixOptions(content, draft.item);
    const wanted = rarity?.affixCount ?? 0;
    const instance = { item: draft.item, rarity: draft.rarity, affixes: [...draft.affixes] };
    const where = open.replace !== null ? { replace: open.replace } : {};
    // Asked without applying: the same call that equips says whether it would be refused.
    const preview = withItem(content, build, instance, where);
    const displaced = preview.ok
      ? build.equipment.filter(
          (other, position) =>
            position !== open.replace && !preview.build.equipment.includes(other),
        )
      : [];
    const set = (next: ItemDraft): void => {
      picker = { ...open, draft: next };
      render();
    };

    const itemSelect = h(
      "select",
      {
        attrs: { "aria-label": "Item", "data-pick": "item", "data-key": "pick-item" },
        on: { change: () => set(fitDraft(content, { ...draft, item: itemSelect.value })) },
      },
      itemOptions(content, open.slot).map((base) =>
        h(
          "option",
          { attrs: { value: base.id, selected: base.id === draft.item } },
          [base.name, ...itemFacts(content, base)].join(" · "),
        ),
      ),
    );
    const raritySelect = h(
      "select",
      {
        attrs: { "aria-label": "Rarity", "data-pick": "rarity", "data-key": "pick-rarity" },
        on: { change: () => set(fitDraft(content, { ...draft, rarity: raritySelect.value })) },
      },
      content.rarities.map((r) =>
        h(
          "option",
          { attrs: { value: r.id, selected: r.id === draft.rarity } },
          `${r.name} · ${r.affixCount === 0 ? "no affix" : count(r.affixCount, "affix", "affixes")}`,
        ),
      ),
    );
    const affixSelects = draft.affixes.map((chosen, position) => {
      const select = h(
        "select",
        {
          attrs: {
            "aria-label": `Affix ${position + 1}`,
            "data-pick": "affix",
            "data-index": position,
            "data-key": `pick-affix:${position}`,
          },
          on: { change: () => set(withDraftAffix(draft, position, select.value)) },
        },
        fitting.map((affix) =>
          h(
            "option",
            { attrs: { value: affix.id, selected: affix.id === chosen } },
            `${affix.name}: ${affix.effects.map((e) => describeAffixEffect(content, e)).join(", ")}`,
          ),
        ),
      );
      return h("label", null, h("span", { class: "muted small" }, `Affix ${position + 1}`), select);
    });

    return h(
      "div",
      { class: "picker", attrs: { "data-picker": open.slot } },
      h("label", null, h("span", { class: "muted small" }, "Item"), itemSelect),
      h("label", null, h("span", { class: "muted small" }, "Rarity"), raritySelect),
      affixSelects,
      item &&
        item.occupies.length > 1 &&
        h(
          "p",
          { class: "muted small" },
          `${item.name} takes ${item.occupies.map((id) => slotName(content, id)).join(" + ")}.`,
        ),
      draft.affixes.length < wanted &&
        h(
          "p",
          { class: "why soft" },
          `Only ${count(fitting.length, "affix fits", "affixes fit")} ${item?.name ?? "this item"}.`,
        ),
      !preview.ok && h("p", { class: "why" }, preview.error),
      displaced.length > 0 &&
        h(
          "p",
          { class: "why soft" },
          `This unequips ${displaced.map((other) => index.items.get(other.item)?.name ?? other.item).join(" and ")}.`,
        ),
      h(
        "div",
        { class: "picker-buttons" },
        action(open.replace !== null ? "Change" : "Equip", {
          key: "equip",
          data: { edit: "equip" },
          class: "primary",
          blocker: preview.ok ? null : preview.error,
          run: () => {
            const edit = withItem(content, build, instance, where);
            if (edit.ok) picker = null;
            attempt(edit);
          },
        }),
        action("Cancel", {
          key: "cancel-pick",
          data: { edit: "cancel-pick" },
          run: () => {
            picker = null;
            render();
          },
        }),
      ),
    );
  }

  function gearBox(): Child {
    return equipmentBySlot(content, build).map(({ slot, items }) =>
      items.map((held, copy) => {
        const label = slot.count > 1 ? `${slot.name} ${copy + 1}` : slot.name;
        const open = picker && picker.slot === slot.id && picker.copy === copy ? picker : null;
        // A two-handed weapon is listed in each slot it takes; the first one is its own.
        const shared = held !== null && held.item.occupies.length > 1;
        const others = shared
          ? held.item.occupies.filter((id) => id !== slot.id).map((id) => slotName(content, id))
          : [];
        const toggle = (): void => {
          if (open) {
            picker = null;
          } else {
            const draft = draftFor(content, slot.id, held?.instance);
            picker = draft ? { slot: slot.id, copy, replace: held?.index ?? null, draft } : null;
            if (!draft) refusal = `No item in the game data goes in the ${slot.name} slot.`;
          }
          render();
        };
        return h(
          "div",
          {
            class: `gear-row${held ? "" : " is-empty"}${open ? " is-open" : ""}`,
            attrs: { "data-slot": slot.id, "data-copy": copy },
          },
          h(
            "div",
            { class: "gear-line" },
            h("span", { class: "gear-slot" }, label),
            h(
              "span",
              { class: "gear-item" },
              held ? itemLine(held) : h("span", { class: "muted" }, "empty"),
              shared && h("span", { class: "muted small" }, ` · also takes ${others.join(", ")}`),
            ),
            action(held ? "Change" : "Equip", {
              key: `pick-item:${slot.id}:${copy}`,
              data: { edit: "pick-item", slot: slot.id, copy },
              run: toggle,
            }),
            held &&
              action("Remove", {
                key: `remove-item:${slot.id}:${copy}`,
                data: { edit: "remove-item", slot: slot.id, copy },
                run: () => {
                  picker = null;
                  attempt(withoutItem(content, build, held.index));
                },
              }),
          ),
          open && pickerBox(open),
        );
      }),
    );
  }

  function renderOutcome(result: BuildResult): void {
    const companion = buildHolder(content, build) === "companion";
    const party = partyNow();
    replace(
      outcome,
      h("h3", null, "In a fight"),
      resultBox(result),
      h(
        "h3",
        null,
        companion
          ? `Rules, in order (${ruleOrder(content, build).length})`
          : `Loadout (${build.loadout.length} of ${content.rules.loadoutLimit})`,
      ),
      loadoutBox(result),
      // What this build does to the rest of the party, as it is edited (D28).
      party &&
        comboPanel(content, party.members, {
          compact: true,
          about: "With this build as it is now, before you use it.",
        }),
      h("h3", null, "Equipment"),
      gearBox(),
    );
  }

  // --- drawing ----------------------------------------------------------------------------

  function render(): void {
    const active = document.activeElement;
    const focused =
      active instanceof HTMLElement && root.contains(active) ? active.dataset.key : undefined;

    const result = buildResult(content, build);
    const points = pointsSummary(content, build);
    // For scripts and tests: the state of the build at a glance.
    root.dataset.build = build.id;
    root.dataset.level = String(build.level);
    root.dataset.pointsLeft = String(points.left);
    root.dataset.equipment = String(build.equipment.length);
    // The loadout in order: for a companion, its rules from the first tried to the last (D30).
    const order = ruleOrder(content, build);
    root.dataset.loadout = String(order.length);
    root.dataset.rules = order.join(",");
    root.dataset.holder = buildHolder(content, build);
    root.dataset.legal = result.problems.length === 0 ? "yes" : "no";

    renderTools();
    renderBanner();
    renderCharacter();
    renderSkills(result);
    renderOutcome(result);

    // The buttons were rebuilt: give the keyboard back the one it was on.
    if (focused !== undefined && focused !== "name") {
      for (const candidate of root.querySelectorAll<HTMLElement>("[data-key]")) {
        if (candidate.dataset.key === focused) {
          candidate.focus();
          break;
        }
      }
    }
  }

  render();
  return root;
}
