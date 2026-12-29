/** Choosing a job at the guild: what each is like, and which one the guild would suggest. */
import { indexContent, type CharacterBuild, type Content, type Job } from "@dungeonsurge/content";
import { jobsFor, signerOf, suggestJob } from "@dungeonsurge/core";
import { h, replace } from "../dom.ts";
import { drawSymbol, skillSymbol } from "../fight/symbols.ts";
import { andList, possessive, withArticle } from "../text.ts";

export function jobChoice(
  content: Content,
  me: CharacterBuild,
  quest: string,
  onChoose: (job: string) => void,
  onBack: () => void,
): HTMLElement {
  const jobs = jobsFor(content, me, quest);
  const { weapons } = indexContent(content);
  const suggested = suggestJob(content, me, jobs);
  const name = (id: string | undefined) => jobs.find((job) => job.id === id)?.name ?? "";
  // The one that suits them comes first.
  const inOrder = [...jobs].sort(
    (a, b) => Number(b.id === suggested?.job) - Number(a.id === suggested?.job),
  );
  const list = h("div", { class: "job-papers" });
  /** The job that is asked about once more: there is no way back from it. */
  let sure: string | null = null;

  const button = (what: string, id: string, text: string, main: boolean, click: () => void) =>
    h(
      "button",
      {
        class: main ? "primary" : "",
        attrs: { type: "button", "data-job-choice": what, "data-id": id },
        on: { click },
      },
      text,
    );
  function ask(id: string | null, back: string): void {
    sure = id;
    draw();
    const next = list.querySelector<HTMLElement>(
      `[data-id="${back}"].primary, [data-id="${back}"]`,
    );
    next?.focus({ preventScroll: true });
    // The paper grows with the question: its buttons may have gone below the edge.
    next?.closest(".board-foot")?.scrollIntoView({ block: "nearest" });
  }

  const paper = (job: Job): HTMLElement => {
    const best = job.id === suggested?.job;
    return h(
      "article",
      {
        class: `job-paper ${best ? "is-suggested" : ""}`,
        style: { "--job": job.colors?.main ?? "", "--job-trim": job.colors?.trim ?? "" },
        attrs: { "data-job": job.id },
      },
      h("h3", null, job.name, best && h("small", null, "Suggested")),
      h("p", null, job.signature),
      job.weapons.length > 0 &&
        h(
          "p",
          { class: "job-weapons" },
          h("b", null, "New weapons: "),
          andList(job.weapons.map((id) => weapons.get(id)?.name.toLowerCase() ?? id)),
        ),
      h(
        "ul",
        { attrs: { "aria-label": `Skills of ${withArticle(job.name)}` } },
        content.skills
          .filter((skill) => skill.job === job.id)
          .map((skill) =>
            h(
              "li",
              { title: skill.description },
              h("span", { class: "pass-symbol" }, drawSymbol(skillSymbol(skill, content))),
              skill.name,
            ),
          ),
      ),
      h(
        "div",
        { class: "board-foot" },
        sure === job.id
          ? [
              h("p", null, "This is for good."),
              button("back", job.id, "Wait", false, () => ask(null, job.id)),
              button("yes", job.id, `Yes, ${withArticle(job.name)}`, true, () => onChoose(job.id)),
            ]
          : button("ask", job.id, `Become ${withArticle(job.name)}`, best, () =>
              ask(job.id, job.id),
            ),
      ),
    );
  };
  const draw = (): void => replace(list, inOrder.map(paper));
  draw();

  return h(
    "section",
    { class: "job-choice", attrs: { "aria-label": "Choose your job" } },
    h(
      "div",
      { class: "job-word" },
      suggested &&
        h(
          "p",
          null,
          `${possessive(signerOf(content, me).name)} hand, under the notice: "${suggested.because} I would make you ${withArticle(name(suggested.job))}. But it is your life."`,
        ),
      h(
        "p",
        null,
        "Everything you have learned stays yours, and new points can go into either job.",
      ),
      button("later", "", "Decide later", false, onBack),
    ),
    list,
  );
}
