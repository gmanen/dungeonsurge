/**
 * Browser smoke test of the built client (`pnpm smoke`, after `vite build`).
 *
 * It serves `dist/` the hard way the client must survive: as plain static
 * files under a strict content security policy (no eval, no inline script or
 * style, nothing from another host), then drives the system Chrome through
 * three passes and fails on any console error:
 *
 *  1. the setup screen with no query string, then a fight started by a deep
 *     link, a turn ended through the HUD, and the fight run to its end;
 *  2. a build changed in the editor (a level, a skill point, an item), used
 *     in a party slot, and that fight run to its end;
 *  3. the same page inside a sandboxed frame, where storage and the address
 *     bar are off limits.
 *
 * Nothing here names an encounter, a party or a skill: ids are read from the
 * running page, so the test follows the game data.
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

/** Pass 1: setup screen, deep link, a turn through the HUD, the end screen. */
async function deepLinkFight(page, origin) {
  await page.goto(`${origin}/`);
  await expectSetup(page);
  const ids = await page.evaluate(() => ({
    encounter: window.__ds.content.encounters[0]?.id,
    party: window.__ds.content.parties[0]?.id,
    encounters: document.querySelectorAll(".encounter-card").length,
    slots: document.querySelectorAll(".slot-card").length,
  }));
  check(ids.encounter && ids.party, "the game data has no encounter or no party");
  check(ids.encounters > 0 && ids.slots > 0, "the setup screen lists no encounter or no slot");
  step(`setup screen: ${ids.encounters} encounters, ${ids.slots} party slots`);

  await page.goto(`${origin}/?encounter=${ids.encounter}&party=${ids.party}&seed=7&speed=8`);
  await expectFight(page);
  await page.evaluate(() => window.__ds.whenIdle());
  step(`deep link: fight "${ids.encounter}" with party "${ids.party}" is on screen`);

  // The opening has played and a character of the party waits for orders:
  // read a skill's description from the bar, then end the turn with its button.
  const bar = await page.evaluate(() => ({
    buttons: document.querySelectorAll(".action-buttons .action").length,
    commands: window.__ds.commands.length,
    waiting: window.__ds.state?.winner === null,
  }));
  check(bar.waiting && bar.buttons >= 2, "the action bar is not ready for the player's turn");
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

  // Space ends the turn, also right after a click left the focus on a button.
  await page.click('[data-action="attack"]');
  await page.keyboard.press("Escape");
  await page.keyboard.press("Space");
  await page.waitForFunction((before) => window.__ds.commands.length > before, bar.commands, {
    timeout: TIMEOUT,
  });
  const afterSpace = await page.evaluate(() => window.__ds.commands.map((c) => c.type));
  check(
    afterSpace.length === bar.commands + 1 && afterSpace.at(-1) === "endTurn",
    `Space should end the turn and nothing else; commands sent: ${afterSpace.slice(bar.commands).join(", ")}`,
  );
  step("Space ended the turn");

  await page.evaluate(() => window.__ds.whenIdle());
  const next = await page.evaluate(() => ({
    commands: window.__ds.commands.length,
    over: window.__ds.state?.winner !== null,
  }));
  if (!next.over) {
    // A button reached with the keyboard keeps Space for itself: here, End turn.
    await page.focus('[data-action="end"]');
    await page.keyboard.press("Space");
    await page.waitForFunction((before) => window.__ds.commands.length > before, next.commands, {
      timeout: TIMEOUT,
    });
    const sent = await page.evaluate(() => window.__ds.commands.map((c) => c.type));
    check(
      sent.length === next.commands + 1,
      `Space on the focused End turn button should press it once; commands sent: ${sent.slice(next.commands).join(", ")}`,
    );
    step("the End turn button ended the turn");
  }

  step(`fight over: ${await runToEnd(page)}`);
}

/** Pass 2: edit a build (level, skill point, item), use it, fight with it. */
async function editedBuildFight(page, origin) {
  await page.goto(`${origin}/`);
  await expectSetup(page);
  await page.click('[data-customise="0"]');
  await page.waitForSelector(".editor", { timeout: TIMEOUT });
  const read = () =>
    page.evaluate(() => {
      const editor = document.querySelector(".editor");
      return {
        level: Number(editor.dataset.level),
        pointsLeft: Number(editor.dataset.pointsLeft),
        equipment: Number(editor.dataset.equipment),
        legal: editor.dataset.legal,
      };
    });
  const before = await read();
  check(before.legal === "yes", "the first preset is not a legal build");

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
  const afterLevel = await read();
  check(afterLevel.pointsLeft === before.pointsLeft + 1, "a level did not give a skill point");
  const open = page.locator('[data-edit="add-point"]:not([aria-disabled="true"])').first();
  check((await open.count()) > 0, "no skill can take the new point");
  const skill = await open.getAttribute("data-skill");
  await open.click();
  await page.waitForFunction(
    (left) => Number(document.querySelector(".editor")?.dataset.pointsLeft) === left - 1,
    afterLevel.pointsLeft,
    { timeout: TIMEOUT },
  );
  step(`level ${before.level} -> ${afterLevel.level}, point spent on "${skill}"`);

  // Equip something in the first empty slot, as the picker proposes it.
  const empty = page.locator('.gear-row.is-empty [data-edit="pick-item"]').first();
  check((await empty.count()) > 0, "the first preset has no empty gear slot to fill");
  const slot = await empty.getAttribute("data-slot");
  await empty.click();
  await page.waitForSelector(".picker", { timeout: TIMEOUT });
  const item = await page.$eval('.picker [data-pick="item"]', (select) => select.value);
  await page.click('.picker [data-edit="equip"]');
  await page.waitForFunction(
    (count) => Number(document.querySelector(".editor")?.dataset.equipment) === count + 1,
    afterLevel.equipment,
    { timeout: TIMEOUT },
  );
  const edited = await read();
  check(edited.legal === "yes", "the edited build is not legal");
  step(`equipped "${item}" in the "${slot}" slot`);

  await page.click('[data-edit="apply"]');
  await page.waitForSelector(".editor", { state: "detached", timeout: TIMEOUT });
  const used = await page.$eval('select[data-slot="0"]', (select) => select.value);
  check(used.startsWith("custom:"), `slot 1 does not hold the edited build (it holds "${used}")`);
  check(!(await page.isDisabled("#start")), "the edited party cannot start a fight");

  await page.click("#start");
  await expectFight(page);
  const fighter = await page.evaluate(() => {
    const unit = Object.values(window.__ds.state.units).find((u) => u.team === "players");
    return { level: unit?.level, source: unit?.sourceId };
  });
  check(fighter.level === edited.level, "the fight does not use the edited build");
  step(`fight started with the edited build "${fighter.source}" at level ${fighter.level}`);
  step(`fight over: ${await runToEnd(page)}`);
}

/** Pass 3: the page inside a sandboxed frame. */
async function sandboxedFrame(page, origin) {
  await page.goto(`${origin}/__frame`);
  const handle = await page.waitForSelector("iframe", { timeout: TIMEOUT });
  const frame = await handle.contentFrame();
  check(frame !== null, "the sandboxed frame did not load");
  await expectSetup(frame);
  step("setup screen inside a sandboxed frame");
  await frame.evaluate(() => {
    const { content } = window.__ds;
    window.__ds.start({
      encounter: content.encounters[0].id,
      party: content.parties[0].id,
      seed: 11,
      speed: 8,
    });
  });
  await expectFight(frame);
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
