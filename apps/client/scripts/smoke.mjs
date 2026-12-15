/**
 * Browser smoke test of the built client (`pnpm smoke`, after `vite build`).
 *
 * It serves `dist/` the hard way the client must survive: as plain static
 * files under a strict content security policy (no eval, no inline script or
 * style, nothing from another host), then drives the system Chrome through
 * four passes and fails on any console error:
 *
 *  1. the setup screen with no query string (your character, then the
 *     companion slots), then a fight started by a deep link: the player is
 *     asked to act for their own character only, the keys work on any
 *     keyboard layout, a companion takes its turn on its own, the debug
 *     switch "Control companions" hands it to the player, and the fight runs
 *     to its end;
 *  2. the player's build changed in the editor (a level, a skill point, the
 *     order of its loadout, an item), and that fight run to its end;
 *  3. a companion made in the editor (points spent in its small tree, its
 *     rules added and put in order), taken into a fight and run to its end;
 *  4. the same page inside a sandboxed frame, where storage and the address
 *     bar are off limits: the fight starts from the setup screen.
 *
 * Nothing here names an encounter, a party, a job or a skill: ids are read
 * from the running page, so the test follows the game data.
 */
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const DIST = resolve(fileURLToPath(new URL("../dist", import.meta.url)));
const TIMEOUT = 20_000;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".map": "application/json",
};

/** What a host that embeds the game may well enforce. */
const STRICT_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "connect-src 'self'",
  "font-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/** A page that shows the game the way an embedding host would: in a frame without an origin. */
const FRAME_PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Sandboxed frame</title>
    <link rel="icon" href="/favicon.svg" />
  </head>
  <body>
    <iframe sandbox="allow-scripts" src="/index.html" width="1280" height="800" title="game"></iframe>
  </body>
</html>`;

function serve() {
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
    if (path === "/__frame") {
      response.writeHead(200, {
        "Content-Type": TYPES[".html"],
        "Content-Security-Policy": "default-src 'none'; frame-src 'self'; img-src 'self'",
      });
      response.end(FRAME_PAGE);
      return;
    }
    const file = normalize(join(DIST, path === "/" ? "index.html" : path));
    if (!file.startsWith(DIST + sep) || !existsSync(file) || !statSync(file).isFile()) {
      response.writeHead(404, { "Content-Type": "text/plain" });
      response.end("not found");
      return;
    }
    response.writeHead(200, {
      "Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
      "Content-Security-Policy": STRICT_CSP,
      // A frame without an origin fetches its own scripts as a stranger would.
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store",
    });
    createReadStream(file).pipe(response);
  });
  return new Promise((done, fail) => {
    server.once("error", fail);
    // Port 0: whatever is free, unless SMOKE_PORT picks one.
    server.listen(Number(process.env.SMOKE_PORT ?? 0), "127.0.0.1", () => done(server));
  });
}

/** Stops the run with a readable reason. */
function check(condition, message) {
  if (!condition) throw new Error(message);
}

const step = (text) => console.log(`  - ${text}`);

/** Starts collecting what must never happen on a page: errors, and requests to another host. */
function watch(page, origin, problems) {
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`console error: ${message.text()}`);
  });
  page.on("pageerror", (error) => problems.push(`uncaught error: ${error.message}`));
  page.on("requestfailed", (request) => {
    const reason = request.failure()?.errorText ?? "?";
    // Leaving a page cancels what it was still loading: not a failure of the client.
    if (!reason.includes("ERR_ABORTED"))
      problems.push(`request failed: ${request.url()} (${reason})`);
  });
  page.on("request", (request) => {
    const url = request.url();
    if (!url.startsWith(origin) && !url.startsWith("data:") && !url.startsWith("blob:")) {
      problems.push(`loaded from another host: ${url}`);
    }
  });
  page.on("dialog", (dialog) => {
    problems.push(`opened a ${dialog.type()} dialog: ${dialog.message()}`);
    void dialog.dismiss();
  });
}

/** `view` is a page or a frame showing the client. Waits for the setup screen. */
async function expectSetup(view) {
  await view.waitForSelector(".setup-screen #start", { timeout: TIMEOUT });
  check(
    (await view.evaluate(() => window.__ds?.screen)) === "setup",
    "the page did not open on the setup screen",
  );
}

/** Waits for the fight screen and its arena. */
async function expectFight(view) {
  await view.waitForFunction(() => window.__ds?.screen === "fight", null, { timeout: TIMEOUT });
  await view.waitForSelector(".fight-screen canvas", { timeout: TIMEOUT });
}

/** Lets the AI finish the fight and checks that the end screen says who won. */
async function runToEnd(view) {
  const result = await view.evaluate(() => {
    const state = window.__ds.runToEnd();
    return { winner: state?.winner ?? null, round: state?.round ?? 0 };
  });
  check(result.winner !== null, `the fight had no winner after ${result.round} rounds`);
  await view.waitForSelector(".end-screen:not([hidden]) .end-card", { timeout: TIMEOUT });
  const title = (await view.textContent(".end-card h2"))?.trim() ?? "";
  check(title !== "", "the end screen has no title");
  return `${title} (${result.winner}) in round ${result.round}`;
}

/**
 * Whose turn it is, from the fight itself: the player's own character
 * ("leader"), a companion the AI plays, or an enemy. Also what the screen says.
 */
function turnNow(view) {
  return view.evaluate(() => {
    const ds = window.__ds;
    const state = ds.state;
    const unit = state?.turn ? state.units[state.turn.unit] : null;
    const part = !unit
      ? null
      : unit.team !== "players"
        ? "enemy"
        : unit.role === "companion"
          ? "companion"
          : "leader";
    return {
      over: !state || state.winner !== null,
      unit: unit?.id ?? null,
      name: unit?.name ?? null,
      part,
      loadout: unit?.loadout ?? [],
      heading: document.querySelector("[data-turn]")?.getAttribute("data-turn") ?? "",
      headingText: document.querySelector("[data-turn]")?.textContent?.trim() ?? "",
      hint: document.querySelector(".hint")?.textContent?.trim() ?? "",
      buttons: [...document.querySelectorAll(".action-buttons [data-action]")].map(
        (button) => button.dataset.action,
      ),
      commands: ds.commands.length,
      events: ds.events.length,
      companionsUp: Object.values(state?.units ?? {}).filter(
        (u) => u.team === "players" && u.role === "companion" && !u.downed,
      ).length,
    };
  });
}

/** The turns companions have started since event number `from`. */
function companionTurns(view, from = 0) {
  return view.evaluate((since) => {
    const ds = window.__ds;
    const units = ds.state?.units ?? {};
    return ds.events
      .slice(since)
      .filter((e) => e.type === "turnStarted" && units[e.unit]?.role === "companion").length;
  }, from);
}

/** The fight waits for the player: it must be for their own character, with its actions on the bar. */
function checkLeaderTurn(now) {
  check(
    now.part === "leader",
    `the fight waits for the player on the turn of ${now.name}, who is ${now.part === "companion" ? "a companion" : "an enemy"}`,
  );
  check(
    now.heading === "leader",
    `the turn heading says "${now.headingText}" on the player's turn`,
  );
  check(
    now.buttons.join(",") === ["attack", ...now.loadout, "end"].join(","),
    `the action bar does not show the player's own actions (it shows ${now.buttons.join(", ")})`,
  );
}

/** Pass 1: setup screen, deep link, the player's turn, a companion's turn, the end screen. */
async function deepLinkFight(page, origin) {
  await page.goto(`${origin}/`);
  await expectSetup(page);
  const ids = await page.evaluate(() => {
    const { content } = window.__ds;
    return {
      encounter: content.encounters[0]?.id,
      // A party that brings somebody: the player's character and at least one companion.
      party: content.parties.find((party) => party.companions.length > 0)?.id,
      room: content.rules.party.size - 1,
      encounters: document.querySelectorAll(".encounter-card").length,
      own: document.querySelectorAll('.slot-card[data-holder="player"]').length,
      companions: document.querySelectorAll('.slot-card[data-holder="companion"]').length,
    };
  });
  check(ids.encounter && ids.party, "the game data has no encounter, or no party with a companion");
  check(ids.encounters > 0, "the setup screen lists no encounter");
  check(ids.own === 1, `the setup screen has ${ids.own} slots for the player's character, not 1`);
  check(
    ids.companions === ids.room,
    `the setup screen has ${ids.companions} companion slots; the rules allow ${ids.room}`,
  );
  step(
    `setup screen: ${ids.encounters} encounters, your character and ${ids.companions} companion slots`,
  );

  await page.goto(`${origin}/?encounter=${ids.encounter}&party=${ids.party}&seed=7&speed=8`);
  await expectFight(page);
  await page.evaluate(() => window.__ds.whenIdle());
  step(`deep link: fight "${ids.encounter}" with party "${ids.party}" is on screen`);

  // The opening has played and the player's own character waits for orders:
  // read a skill's description from the bar, then end the turn with its button.
  const bar = await turnNow(page);
  check(!bar.over && bar.buttons.length >= 2, "the action bar is not ready for the player's turn");
  checkLeaderTurn(bar);
  check(bar.companionsUp > 0, "the party of the deep link brought no companion into the fight");
  step(`"${bar.headingText}": ${bar.name}, with ${bar.companionsUp} companion(s) at its side`);
  await page.hover(".action-buttons .action-skill, .action-buttons .action-attack");
  check(
    ((await page.textContent(".action-detail")) ?? "").trim().length > 20,
    "hovering an action shows no description",
  );

  // Keys: on an AZERTY keyboard the top-row key 1 types "&"; it must still pick the first skill.
  const hintText = () => page.evaluate(() => document.querySelector(".hint")?.textContent ?? "");
  const idle = await hintText();
  await page.evaluate(() =>
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "&", code: "Digit1", bubbles: true, cancelable: true }),
    ),
  );
  await page.waitForFunction(
    (before) => document.querySelector(".hint")?.textContent !== before,
    idle,
    {
      timeout: TIMEOUT,
    },
  );
  check(
    (await page.evaluate(() => window.__ds.commands.length)) === bar.commands,
    "picking a skill with its key sent a command before any target was chosen",
  );
  step(`key 1 on an AZERTY keyboard reached the first skill: "${(await hintText()).trim()}"`);
  await page.keyboard.press("Escape");

  // From here on, note everything the screen says about whose turn it is.
  await page.evaluate(() => {
    const seen = { hints: new Set(), headings: new Set() };
    window.__smokeSeen = seen;
    const note = () => {
      seen.hints.add(document.querySelector(".hint")?.textContent?.trim() ?? "");
      seen.headings.add(document.querySelector("[data-turn]")?.getAttribute("data-turn") ?? "");
    };
    new MutationObserver(note).observe(document.querySelector(".fight-screen"), {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
  });

  // Space ends the turn, also right after a click left the focus on a button.
  await page.click('[data-action="attack"]');
  await page.keyboard.press("Escape");
  await page.keyboard.press("Space");
  await page.waitForFunction((before) => window.__ds.commands.length > before, bar.commands, {
    timeout: TIMEOUT,
  });
  const afterSpace = await page.evaluate(() => window.__ds.commands.map((c) => c.type));
  check(
    afterSpace[bar.commands] === "endTurn",
    `Space should end the turn and nothing else; the command sent was ${afterSpace[bar.commands]}`,
  );
  step("Space ended the turn");

  // Everybody else acts on their own; the fight comes back to the player for their character only.
  await page.evaluate(() => window.__ds.whenIdle());
  let next = await turnNow(page);
  if (!next.over) {
    checkLeaderTurn(next);
    // A button reached with the keyboard keeps Space for itself: here, End turn.
    await page.focus('[data-action="end"]');
    await page.keyboard.press("Space");
    await page.waitForFunction((before) => window.__ds.commands.length > before, next.commands, {
      timeout: TIMEOUT,
    });
    const sent = await page.evaluate(() => window.__ds.commands.map((c) => c.type));
    check(
      sent[next.commands] === "endTurn",
      `Space on the focused End turn button should press it once; the command sent was ${sent[next.commands]}`,
    );
    step("the End turn button ended the turn");
    await page.evaluate(() => window.__ds.whenIdle());
    next = await turnNow(page);
    if (!next.over) checkLeaderTurn(next);
  }

  // Two of the player's turns have gone by: a companion had its own in between,
  // played by the AI, and the screen said so while it lasted.
  const turns = await companionTurns(page, bar.events);
  const seen = await page.evaluate(() => ({
    hints: [...window.__smokeSeen.hints],
    headings: [...window.__smokeSeen.headings],
    log: window.__ds.log.filter((line) => line.endsWith("turn (companion).")).length,
  }));
  check(turns > 0, "no companion took a turn between two turns of the player");
  check(
    seen.headings.includes("companion"),
    "the turn heading never showed a companion's turn while one was played",
  );
  const acting = seen.hints.find((hint) => /\(companion\) is acting\.\.\.$/.test(hint));
  check(acting !== undefined, "the prompt never said that a companion was acting");
  check(seen.log > 0, "the log has no line for a companion's turn");
  step(`${turns} companion turn(s) played by the AI: "${acting}"`);

  // The debug switch: with it on, a companion's turn waits for the player like their own.
  if (!next.over && next.companionsUp > 0) {
    check(
      !(await page.isChecked("#control-toggle")),
      "Control companions is on without being asked",
    );
    await page.check("#control-toggle");
    let waited = null;
    for (let i = 0; i < 8 && waited === null; i++) {
      const now = await turnNow(page);
      if (now.over || now.companionsUp === 0) break;
      check(
        now.part !== "enemy",
        `the fight waits for the player on an enemy's turn (${now.name})`,
      );
      if (now.part === "companion") waited = now;
      else {
        await page.keyboard.press("Space");
        await page.waitForFunction((before) => window.__ds.commands.length > before, now.commands, {
          timeout: TIMEOUT,
        });
        await page.evaluate(() => window.__ds.whenIdle());
      }
    }
    if (waited !== null) {
      check(
        waited.heading === "companion" && waited.hint.includes("(companion)"),
        `on a companion's turn under the debug switch the screen says "${waited.headingText}" and "${waited.hint}"`,
      );
      check(
        waited.buttons.join(",") === ["attack", ...waited.loadout, "end"].join(","),
        "under the debug switch the action bar does not show the companion's actions",
      );
      await page.keyboard.press("Space");
      await page.waitForFunction(
        (before) => window.__ds.commands.length > before,
        waited.commands,
        {
          timeout: TIMEOUT,
        },
      );
      step(`Control companions: the fight waited for ${waited.name}, and Space ended its turn`);
    } else {
      step("Control companions: no companion was left standing to take over");
    }
    await page.uncheck("#control-toggle");
    await page.evaluate(() => window.__ds.whenIdle());
    const back = await turnNow(page);
    if (!back.over) checkLeaderTurn(back);
  }

  step(`fight over: ${await runToEnd(page)}`);
}

/** What the open build editor says about the build in it. */
function readEditor(page) {
  return page.evaluate(() => {
    const editor = document.querySelector(".editor");
    return {
      level: Number(editor.dataset.level),
      pointsLeft: Number(editor.dataset.pointsLeft),
      equipment: Number(editor.dataset.equipment),
      holder: editor.dataset.holder,
      // The loadout in order: for a companion, its rules as it tries them.
      rules: editor.dataset.rules === "" ? [] : editor.dataset.rules.split(","),
      legal: editor.dataset.legal,
    };
  });
}

/** Waits until the editor's loadout reads as `rules`, in that order. */
function expectRules(page, rules) {
  return page.waitForFunction(
    (wanted) => document.querySelector(".editor")?.dataset.rules === wanted,
    rules.join(","),
    { timeout: TIMEOUT },
  );
}

/** Spends one skill point with an open "+" button, and waits for the editor to count it. */
async function spendPoint(page, button) {
  const { pointsLeft } = await readEditor(page);
  await button.click();
  await page.waitForFunction(
    (left) => Number(document.querySelector(".editor")?.dataset.pointsLeft) === left - 1,
    pointsLeft,
    { timeout: TIMEOUT },
  );
}

/**
 * Moves the first entry of the loadout one place down and returns the new
 * order; with a single entry there is nothing to order, and the greyed button
 * has to say why. Returns null in that case.
 */
async function reorder(page) {
  const { rules } = await readEditor(page);
  const [first, second, ...rest] = rules;
  if (second === undefined) {
    if (first === undefined) return null;
    await page.click(`[data-edit="loadout-down"][data-skill="${first}"]`, { force: true });
    await page.waitForSelector(".editor-banner.is-refusal", { timeout: TIMEOUT });
    const sentence = ((await page.textContent(".editor-banner")) ?? "").trim();
    check(sentence.length > 10, "a refused move showed no reason");
    step(`one entry, nothing to order: "${sentence}"`);
    return null;
  }
  await page.click(`[data-edit="loadout-down"][data-skill="${first}"]`);
  const moved = [second, first, ...rest];
  await expectRules(page, moved);
  return moved;
}

/** Pass 2: edit the player's build (level, skill point, loadout order, item), use it, fight with it. */
async function editedBuildFight(page, origin) {
  await page.goto(`${origin}/`);
  await expectSetup(page);
  const slot = await page.getAttribute(
    '.slot-card[data-holder="player"] [data-customise]',
    "data-customise",
  );
  await page.click(`[data-customise="${slot}"]`);
  await page.waitForSelector(".editor", { timeout: TIMEOUT });
  const before = await readEditor(page);
  check(before.legal === "yes", "the first preset is not a legal build");
  check(before.holder === "player", "the editor of your character opened on a companion");

  // A refused change explains itself: with no point left (or at a skill's
  // highest level) a click on a greyed "+" puts the rule's sentence in the banner.
  const blocked = page.locator('[data-edit="add-point"][aria-disabled="true"]').first();
  if ((await blocked.count()) > 0) {
    // `force`: to the test driver an aria-disabled button is not clickable; to a person it is.
    await blocked.click({ force: true });
    await page.waitForSelector(".editor-banner.is-refusal", { timeout: TIMEOUT });
    const sentence = ((await page.textContent(".editor-banner")) ?? "").trim();
    check(sentence.length > 10, "a refused change showed no reason");
    step(`refusal: "${sentence}"`);
  }

  // One level up gives a point; spend it on the first skill that takes one.
  await page.click('[data-edit="level-up"]');
  await page.waitForFunction(
    (level) => Number(document.querySelector(".editor")?.dataset.level) === level + 1,
    before.level,
    { timeout: TIMEOUT },
  );
  const afterLevel = await readEditor(page);
  check(afterLevel.pointsLeft === before.pointsLeft + 1, "a level did not give a skill point");
  const open = page.locator('[data-edit="add-point"]:not([aria-disabled="true"])').first();
  check((await open.count()) > 0, "no skill can take the new point");
  const skill = await open.getAttribute("data-skill");
  await spendPoint(page, open);
  step(`level ${before.level} -> ${afterLevel.level}, point spent on "${skill}"`);

  // The order of the loadout is the keys the skills are on: move the first one down.
  const order = await reorder(page);
  if (order) step(`loadout put in another order: ${order.join(", ")}`);

  // Equip something in the first empty slot, as the picker proposes it.
  const empty = page.locator('.gear-row.is-empty [data-edit="pick-item"]').first();
  check((await empty.count()) > 0, "the first preset has no empty gear slot to fill");
  const gearSlot = await empty.getAttribute("data-slot");
  await empty.click();
  await page.waitForSelector(".picker", { timeout: TIMEOUT });
  const item = await page.$eval('.picker [data-pick="item"]', (select) => select.value);
  await page.click('.picker [data-edit="equip"]');
  await page.waitForFunction(
    (count) => Number(document.querySelector(".editor")?.dataset.equipment) === count + 1,
    afterLevel.equipment,
    { timeout: TIMEOUT },
  );
  const edited = await readEditor(page);
  check(edited.legal === "yes", "the edited build is not legal");
  step(`equipped "${item}" in the "${gearSlot}" slot`);

  await page.click('[data-edit="apply"]');
  await page.waitForSelector(".editor", { state: "detached", timeout: TIMEOUT });
  const used = await page.$eval(`select[data-slot="${slot}"]`, (select) => select.value);
  check(used.startsWith("custom:"), `your character is not the edited build (it is "${used}")`);

  // This one goes alone: with every companion slot emptied the party can still fight.
  const companions = await page.$$eval(
    '.slot-card[data-holder="companion"] select[data-slot]',
    (selects) => selects.map((select) => select.dataset.slot),
  );
  for (const companion of companions) {
    await page.selectOption(`select[data-slot="${companion}"]`, "");
  }
  const emptied = await page.$$eval(
    '.slot-card[data-holder="companion"].is-empty',
    (cards) => cards.length,
  );
  check(emptied === companions.length, "a companion slot set to nobody is not shown as empty");
  check(
    !(await page.isDisabled("#start")),
    "your character cannot start a fight without companions",
  );

  await page.click("#start");
  await expectFight(page);
  const fighter = await page.evaluate(() => {
    const unit = Object.values(window.__ds.state.units).find(
      (u) => u.team === "players" && u.role !== "companion",
    );
    return { level: unit?.level, source: unit?.sourceId, loadout: unit?.loadout ?? [] };
  });
  check(fighter.level === edited.level, "the fight does not use the edited build");
  check(
    fighter.loadout.join(",") === edited.rules.join(","),
    "the fight does not use the loadout in the order the editor left it",
  );
  await page.evaluate(() => window.__ds.whenIdle());
  const alone = await turnNow(page);
  check(alone.companionsUp === 0, "a companion is in the fight after its slot was emptied");
  if (!alone.over) checkLeaderTurn(alone);
  step(
    `fight started with the edited build "${fighter.source}" at level ${fighter.level}, without companions`,
  );
  step(`fight over: ${await runToEnd(page)}`);
}

/** Pass 3: make a companion (points in its tree, rules in order), take it along, fight. */
async function editedCompanionFight(page, origin) {
  await page.goto(`${origin}/`);
  await expectSetup(page);
  const slot = await page.getAttribute(
    '.slot-card[data-holder="companion"] [data-customise]',
    "data-customise",
  );
  check(slot !== null, "no companion slot can be edited");
  await page.click(`[data-customise="${slot}"]`);
  await page.waitForSelector(".editor", { timeout: TIMEOUT });

  // A new companion of the first companion job the editor offers: no point spent yet.
  const fresh = await page.$eval(
    '[data-edit="start-from"]',
    (select) =>
      [...select.options].find((option) => option.value.startsWith("job:"))?.value ?? null,
  );
  check(fresh !== null, "the editor offers no new companion to start from");
  await page.selectOption('[data-edit="start-from"]', fresh);
  await expectRules(page, []);
  let build = await readEditor(page);
  check(build.holder === "companion", "a new companion is not a companion build");
  check(build.legal === "yes", "a new companion is not a legal build");
  for (let i = 0; i < 6 && build.pointsLeft < 4; i++) {
    await page.click('[data-edit="level-up"]');
    await page.waitForFunction(
      (level) => Number(document.querySelector(".editor")?.dataset.level) === level + 1,
      build.level,
      { timeout: TIMEOUT },
    );
    build = await readEditor(page);
  }
  check(build.pointsLeft > 0, "a new companion has no skill point to spend");
  // Its one job is fixed, and the editor says what the job is there for.
  const job = await page.$eval(".job-row.is-held", (row) => ({
    name: row.querySelector("b")?.textContent?.trim() ?? "",
    role: row.querySelector(".tag.role")?.textContent?.trim() ?? "",
  }));
  check(job.name.length > 0, "the editor does not show the companion's job");
  step(`new companion at level ${build.level}: ${job.name}${job.role ? ` (${job.role})` : ""}`);

  // Its small tree: a point in every skill that takes one, and again for what that opens.
  const learned = [];
  for (let round = 0; round < 3; round++) {
    const open = await page.$$eval(
      '[data-edit="add-point"]:not([aria-disabled="true"])',
      (buttons) => buttons.map((button) => button.dataset.skill),
    );
    const todo = open.filter((id) => !learned.includes(id));
    if (todo.length === 0) break;
    for (const id of todo) {
      const button = page.locator(
        `[data-edit="add-point"][data-skill="${id}"]:not([aria-disabled="true"])`,
      );
      if ((await button.count()) === 0) continue;
      await spendPoint(page, button);
      learned.push(id);
    }
  }
  check(learned.length > 0, "no skill of the companion's tree took a point");
  step(`points spent on ${learned.map((id) => `"${id}"`).join(", ")}`);

  // Every rule it learned goes into the loadout, in the order they are offered.
  for (let i = 0; i < 12; i++) {
    const add = page.locator('[data-edit="loadout-add"]:not([aria-disabled="true"])').first();
    if ((await add.count()) === 0) break;
    const { rules } = await readEditor(page);
    const id = await add.getAttribute("data-skill");
    await add.click();
    await expectRules(page, [...rules, id]);
  }
  const added = (await readEditor(page)).rules;
  check(added.length > 0, "the new companion has no rule to take into a fight");

  // Each rule is written out in full (D23): when it applies, then what the companion does.
  const written = await page.$$eval(".loadout-row.is-equipped", (rows) =>
    rows.map((row) => ({
      skill: row.dataset.skill,
      position: row.dataset.position,
      when: row.querySelector(".rule-when")?.textContent?.trim() ?? "",
      then: row.querySelector(".rule-then")?.textContent?.trim() ?? "",
    })),
  );
  check(
    written.map((rule) => rule.skill).join(",") === added.join(","),
    "the editor does not list the rules in the order of the loadout",
  );
  for (const rule of written) {
    check(
      /^When(ever)? .+\.$/.test(rule.when),
      `rule "${rule.skill}" does not say when it applies`,
    );
    check(rule.then.length > 10, `rule "${rule.skill}" does not say what the companion does`);
  }
  const otherwise = ((await page.textContent(".loadout-otherwise")) ?? "").trim();
  check(
    /^Otherwise: /.test(otherwise),
    "the editor does not say what a companion does with no rule",
  );
  step(`rule 1 of ${written.length}: "${written[0].when}"`);

  // The order is the priority: move the first rule down.
  const moved = await reorder(page);
  if (moved) step(`rules put in another order: ${moved.join(", ")}`);

  const edited = await readEditor(page);
  check(edited.legal === "yes", "the edited companion is not legal");
  await page.click('[data-edit="apply"]');
  await page.waitForSelector(".editor", { state: "detached", timeout: TIMEOUT });
  const used = await page.$eval(`select[data-slot="${slot}"]`, (select) => select.value);
  check(
    used.startsWith("custom:"),
    `the companion slot does not hold the new companion ("${used}")`,
  );
  check(
    !(await page.isDisabled("#start")),
    "the party with the new companion cannot start a fight",
  );

  await page.click("#start");
  await expectFight(page);
  const fighter = await page.evaluate((source) => {
    const unit = Object.values(window.__ds.state.units).find((u) => u.sourceId === source);
    return unit
      ? {
          id: unit.id,
          name: unit.name,
          role: unit.role,
          loadout: unit.loadout,
          skills: unit.skills,
        }
      : null;
  }, used.slice("custom:".length));
  check(fighter !== null, "the new companion is not in the fight");
  check(fighter.role === "companion", "the new companion does not fight as a companion");
  check(
    fighter.loadout.join(",") === edited.rules.join(","),
    `the companion fights with its rules as ${fighter.loadout.join(", ")}, not as the editor left them`,
  );
  check(
    learned.every((id) => (fighter.skills[id] ?? 0) > 0),
    "the companion does not know the skills its points were spent on",
  );
  step(`fight started with ${fighter.name}, rules in order: ${fighter.loadout.join(", ")}`);

  // Its card in the fight lists the same rules in the same order, each with its trigger.
  await page.evaluate(() => window.__ds.whenIdle());
  await page.click(`.turn-order [data-unit="${fighter.id}"]`);
  await page.waitForSelector('.unit-card[data-part="companion"] .rule-list', { timeout: TIMEOUT });
  const card = await page.$$eval('.unit-card[data-part="companion"] .rule[data-rule]', (rules) =>
    rules.map((rule) => ({
      skill: rule.dataset.rule,
      when: rule.querySelector(".rule-when")?.textContent?.trim() ?? "",
    })),
  );
  const shown = card.slice(0, fighter.loadout.length);
  check(
    shown.map((rule) => rule.skill).join(",") === fighter.loadout.join(","),
    "the companion's card does not list its rules in order",
  );
  check(
    shown.every((rule) => /^When(ever)? /.test(rule.when)),
    "a rule on the companion's card does not say when it applies",
  );
  const now = await turnNow(page);
  if (!now.over) checkLeaderTurn(now);
  step(`its card in the fight: "1. ${shown[0].when}"`);
  step(`fight over: ${await runToEnd(page)}`);
}

/** Pass 4: the page inside a sandboxed frame, from the setup screen on. */
async function sandboxedFrame(page, origin) {
  await page.goto(`${origin}/__frame`);
  const handle = await page.waitForSelector("iframe", { timeout: TIMEOUT });
  const frame = await handle.contentFrame();
  check(frame !== null, "the sandboxed frame did not load");
  await expectSetup(frame);
  step("setup screen inside a sandboxed frame");
  // No address bar in there: the fight is started with what the setup screen proposes.
  check(!(await frame.isDisabled("#start")), "the setup screen proposes a party that cannot fight");
  await frame.click("#start");
  await expectFight(frame);
  await frame.evaluate(() => window.__ds.whenIdle());
  const now = await turnNow(frame);
  if (!now.over) checkLeaderTurn(now);
  step(`fight started from the setup screen: ${now.name} and ${now.companionsUp} companion(s)`);
  step(`fight over: ${await runToEnd(frame)}`);
}

async function main() {
  check(existsSync(join(DIST, "index.html")), `no build in ${DIST}: run "vite build" first`);
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({
    // The Chrome installed on the machine: no browser download.
    channel: "chrome",
    headless: true,
    args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const problems = [];
  try {
    const passes = [
      ["deep link", deepLinkFight],
      ["build editor", editedBuildFight],
      ["companion editor", editedCompanionFight],
      ["sandboxed frame", sandboxedFrame],
    ];
    for (const [name, pass] of passes) {
      console.log(`smoke: ${name}`);
      // A fresh profile each time: nothing saved by one pass reaches the next.
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      watch(page, origin, problems);
      try {
        await pass(page, origin);
      } catch (error) {
        problems.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
      }
      await context.close();
      if (problems.length > 0) break;
    }
  } finally {
    await browser.close();
    await new Promise((done) => server.close(done));
  }

  if (problems.length > 0) {
    console.error(`\nsmoke: FAILED\n${problems.map((p) => `  * ${p}`).join("\n")}`);
    process.exit(1);
  }
  console.log("smoke: ok");
}

await main();
