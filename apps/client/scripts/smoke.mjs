/**
 * Browser smoke test of the built client (`pnpm smoke`, after `vite build`).
 *
 * It serves `dist/` the hard way the client must survive: as plain static
 * files under a strict content security policy (no eval, no inline script or
 * style, nothing from another host), then drives the system Chrome through
 * the passes below and fails on any console error:
 *
 *  1. setup: the workshop with no query string: your character, the
 *     combos of the party, which follow it, and the companion slots;
 *  2. fight: a single fight from a deep link, as the player plays it. The
 *     walking keys go by position (ZQSD on AZERTY), holding the button
 *     strikes, a digit key uses a skill, Space dodges, Escape and P pause,
 *     and the end screen offers another go;
 *  3. build editor: a level, a skill point, the order of the loadout and an
 *     item, with the combos following the loadout, then a fight with it;
 *  4. companion editor: points spent in a new companion's small tree, every
 *     active skill it learns used (D30) in the order given, then a fight;
 *  5. sandboxed frame: the same page where storage and the address bar are
 *     off limits: the fight starts from the workshop;
 *  6. dungeon run (M2), from the workshop, which opens on one: the party
 *     walks on the keys and the explored map grows, a click on a seen place
 *     walks there, a fight in place is played on the same screen, a chest or
 *     a camp near the entrance is used if there is one, the party leaves,
 *     the end shows the run's shape, and "Keep this party" loads the builds
 *     into the setup;
 *  7. data editor: a skill renamed in the tree and an item with a value that
 *     is not allowed, which is explained and undone; the game is then played
 *     with the new name, after a reload too, until it is taken back;
 *  8. feedback: with the storage that Claude lends the page, a note about
 *     something clicked in a run, which stands still meanwhile, and one in
 *     the data editor. Without that storage there is no trace of it.
 *  9. city, from the workshop: back out of it, in again, up to the
 *     dungeon's door on the keys, and through it into a run;
 * 10. guild: signing up at the desk, the card, out of the door into the city.
 *
 * `SMOKE_ONLY=run` (any part of a pass's name) runs only the passes that match.
 * `SMOKE_SHOTS=dir` saves screenshots of a fight and of a run there.
 *
 * Nothing here names an encounter, a party, a job or a skill: ids are read
 * from the running page, so the test follows the game data. Nothing depends
 * on what the AI chooses to do either: where a pass needs something to
 * happen, the player's own character makes it happen.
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
  ".glb": "model/gltf-binary",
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

/** `view` is a page or a frame showing the client. Waits for the start screen. */
async function expectTitle(view) {
  await view.waitForSelector(".title-screen #new-story", { timeout: TIMEOUT });
  check(
    (await view.evaluate(() => window.__ds?.screen)) === "title",
    "the page did not open on the start screen",
  );
}

/** Waits for the workshop. */
async function expectSetup(view) {
  await view.waitForSelector(".setup-screen #start-fight", { timeout: TIMEOUT });
  check((await view.evaluate(() => window.__ds?.screen)) === "setup", "the workshop is not open");
}

/** From the start screen into the workshop. */
async function openWorkshop(view) {
  await expectTitle(view);
  await view.locator("#workshop").dispatchEvent("click");
  await expectSetup(view);
}

/** The workshop opens on the dungeons: turns to the single fights. */
async function chooseFight(view) {
  await view.click('label[for="kind-fight"]');
  if (await view.isChecked("#kind-fight")) return;
  // Say whether the click came at all, where it went and whether it only came late: each is another fault.
  const look = () => {
    const box = document.querySelector('label[for="kind-fight"]')?.getBoundingClientRect();
    const painted = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null;
    const [now, wide, high] = [performance.now(), innerWidth, innerHeight];
    return { clicks: window.__clicks, label: box, scroll: scrollY, painted, now, wide, high };
  };
  const seen = { here: await view.evaluate(look) };
  // In a frame: what the page around it got.
  const around = view.parentFrame?.();
  if (around) seen.around = await around.evaluate(look);
  await view.waitForTimeout(1000);
  seen.chosenLater = await view.isChecked("#kind-fight");
  check(false, `a click on "Fights" did not turn to them: ${JSON.stringify(seen)}`);
}

/** The scene has got ready (shaders, models): time runs from here on. */
async function uncovered(view) {
  await view.waitForSelector(".scene-cover", { state: "detached", timeout: TIMEOUT * 2 });
}

/** Waits for the fight screen and its arena. */
async function expectFight(view) {
  await view.waitForFunction(() => window.__ds?.screen === "fight", null, { timeout: TIMEOUT });
  await view.waitForSelector(".fight-screen canvas", { timeout: TIMEOUT });
  await uncovered(view);
}

/** The game plays the player's character to the end of the fight; checks that the end screen says who won. */
async function playToEnd(view) {
  const result = await view.evaluate(() => {
    const { fight } = window.__ds;
    const perSecond = 1 / window.__ds.content.combat.tickSeconds;
    // Ten minutes of fighting is more than any fight takes.
    fight.steps(600 * perSecond);
    return { over: fight.over, winner: fight.state.winner, time: fight.state.time };
  });
  check(result.over, `the fight was not over after ${result.time} s`);
  await view.waitForSelector(".end-screen .end-card", { timeout: TIMEOUT });
  const title = (await view.textContent(".end-card h2"))?.trim() ?? "";
  check(title !== "", "the end screen has no title");
  return `${title} (${result.winner}) after ${result.time.toFixed(0)} s`;
}

/** Saves what is on screen, when asked to. */
async function shot(page, name) {
  if (process.env.SMOKE_SHOTS)
    await page.screenshot({ path: join(process.env.SMOKE_SHOTS, `${name}.png`) });
}

/** Waits until `predicate` (run in the page with `arg`) is true; fails with `message`. */
async function until(page, predicate, arg, message, timeout = 5000) {
  try {
    await page.waitForFunction(predicate, arg, { timeout });
  } catch {
    throw new Error(message);
  }
}

/** What the "Combos in this party" panel of the workshop says, group by group. */
function readCombos(page, scope = ".part-combos") {
  return page.evaluate((within) => {
    const panel = document.querySelector(`${within} .combo-panel`);
    if (!panel) return null;
    return {
      title: panel.querySelector(".combo-title")?.firstChild?.textContent?.trim() ?? "",
      text: panel.textContent ?? "",
      links: Number(panel.dataset.combos),
      groups: [...panel.querySelectorAll(".combo-group")].map((group) => ({
        id: group.dataset.group,
        title: group.querySelector("h4")?.textContent?.trim() ?? "",
        count: Number(group.dataset.lines),
        lines: [...group.querySelectorAll(".combo-lines li")].map(
          (line) => line.textContent?.trim() ?? "",
        ),
        note: group.querySelector(".combo-note")?.textContent?.trim() ?? "",
      })),
    };
  }, scope);
}

/** The two directions a party is built around: always on the panel, even with nothing to tell. */
const DIRECTIONS = ["companionsToLeader", "leaderToCompanions"];
const SENTENCE = /^[A-Z].+\.$/s;

/** Both directions of a combos panel are there and say something: sentences, or why there is none. */
function checkComboGroups(combos, where) {
  check(combos !== null, `${where} has no combos panel`);
  check(
    combos.title === "Combos in this party",
    `the combos panel of ${where} is titled "${combos.title}"`,
  );
  for (const id of DIRECTIONS) {
    const group = combos.groups.find((g) => g.id === id);
    check(group !== undefined, `the combos panel of ${where} has no group "${id}"`);
    check(group.title.length > 0, `the group "${id}" of the combos panel has no title`);
    check(
      group.lines.length === group.count,
      `the group "${group.title}" lists ${group.lines.length} lines and counts ${group.count}`,
    );
    check(
      group.count > 0
        ? group.lines.every((line) => SENTENCE.test(line))
        : SENTENCE.test(group.note),
      `the group "${group.title}" of the combos panel says nothing readable`,
    );
  }
}

/**
 * The workshop tells the party's combos (D28), and they follow the
 * party: with every companion sent home there is none left, and they come
 * back with the companions.
 */
async function checkCombos(page) {
  const full = await readCombos(page);
  checkComboGroups(full, "the workshop");
  step(`combos panel: ${full.groups.map((g) => `${g.title} (${g.count})`).join(", ")}`);
  const told = full.groups.flatMap((g) => g.lines)[0];
  if (told) step(`a combo: "${told}"`);

  const slots = await page.$$eval(
    '.slot-card[data-holder="companion"] select[data-slot]',
    (selects) => selects.map((select) => ({ slot: select.dataset.slot, value: select.value })),
  );
  const taken = slots.filter((slot) => slot.value !== "");
  if (taken.length === 0) {
    step("the proposed party has no companion: nothing to send home");
    return;
  }
  for (const { slot } of taken) await page.selectOption(`select[data-slot="${slot}"]`, "");
  const alone = await readCombos(page);
  checkComboGroups(alone, "the workshop without companions");
  for (const id of DIRECTIONS) {
    const group = alone.groups.find((g) => g.id === id);
    check(group.count === 0, `"${group.title}" still lists a combo with every companion sent home`);
  }
  check(alone.text !== full.text, "the combos panel did not change when the companions left");
  for (const { slot, value } of taken)
    await page.selectOption(`select[data-slot="${slot}"]`, value);
  const back = await readCombos(page);
  check(back.text === full.text, "the combos panel did not come back with the companions");
  step(`combos follow the party; alone: "${alone.groups[0].note}"`);
}

/** Pass 1: the start screen and the workshop. */
async function setupScreen(page, origin) {
  await page.goto(`${origin}/`);
  await openWorkshop(page);
  await chooseFight(page);
  const found = await page.evaluate(() => ({
    room: window.__ds.content.rules.party.size - 1,
    encounters: document.querySelectorAll(".encounter-card").length,
    own: document.querySelectorAll('.slot-card[data-holder="player"]').length,
    companions: document.querySelectorAll('.slot-card[data-holder="companion"]').length,
  }));
  check(found.encounters > 0, "the workshop lists no encounter");
  check(found.own === 1, `the workshop has ${found.own} slots for your character, not 1`);
  check(
    found.companions === found.room,
    `the workshop has ${found.companions} companion slots; the rules allow ${found.room}`,
  );
  step(`${found.encounters} encounters, your character and ${found.companions} companion slots`);
  await checkCombos(page);
}

/** Where the player's character is and what it has done. */
function leaderNow(page) {
  return page.evaluate(() => {
    const { state, events, paused } = window.__ds.fight;
    const unit = Object.values(state.units).find((u) => u.role === "leader");
    return {
      ...state.bodies[unit.id].pos,
      time: state.time,
      paused,
      did: events.filter((e) => e.unit === unit.id).map((e) => e.type),
      moves: events.flatMap((e) =>
        e.type === "moveStarted" && e.unit === unit.id ? [e.move] : [],
      ),
      loadout: unit.loadout,
    };
  });
}

/** Pass 2: one fight, played by hand, then to its end. */
async function singleFight(page, origin) {
  await page.goto(`${origin}/`);
  await openWorkshop(page);
  const ids = await page.evaluate(() => {
    const { content } = window.__ds;
    return {
      encounter: content.encounters[0]?.id,
      party: content.parties.find((party) => party.companions.length > 0)?.id,
    };
  });
  check(ids.encounter && ids.party, "the game data has no encounter, or no party with a companion");
  await page.goto(`${origin}/?encounter=${ids.encounter}&party=${ids.party}&seed=7`);
  await expectFight(page);
  await until(page, () => window.__ds.fight.state.time > 0.1, null, "the clock does not run");
  step(`deep link: "${ids.encounter}" with the party "${ids.party}"`);

  const before = await leaderNow(page);
  await page.keyboard.down("KeyD");
  await page.waitForTimeout(500);
  await page.keyboard.up("KeyD");
  const after = await leaderNow(page);
  const walked = Math.hypot(after.x - before.x, after.y - before.y);
  check(walked > 0.3, "KeyD did not walk");
  step(`KeyD walked ${walked.toFixed(1)} steps`);

  await page.mouse.move(640, 300);
  await page.mouse.down();
  await until(
    page,
    () => window.__ds.fight.events.some((e) => e.type === "moveStarted" && e.unit === "p1"),
    null,
    "holding the button did not strike",
  );
  await page.mouse.up();
  await shot(page, "fight");
  // On an AZERTY keyboard the top-row key 1 types "&": keys go by position.
  await page.waitForTimeout(600);
  await page.evaluate(() =>
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "&", code: "Digit1", bubbles: true, cancelable: true }),
    ),
  );
  await until(
    page,
    () => {
      const { events, state } = window.__ds.fight;
      const first = state.units.p1.loadout[0];
      return events.some(
        (e) =>
          (e.type === "moveStarted" && e.move === first) ||
          (e.type === "refused" && e.skill === first),
      );
    },
    null,
    "the key 1 did not ask for the first skill",
  );
  await page.waitForTimeout(600);
  await page.keyboard.press("Space");
  await until(
    page,
    () => window.__ds.fight.events.some((e) => e.type === "dodged" && e.unit === "p1"),
    null,
    "Space did not dodge",
  );
  step("the button strikes, 1 uses the first skill, Space dodges");

  for (const key of ["Escape", "KeyP"]) {
    await page.keyboard.press(key);
    const paused = await leaderNow(page);
    check(paused.paused, `${key} did not pause`);
    check(await page.isVisible("[data-paused]"), "a paused fight does not show the controls");
    await page.waitForTimeout(200);
    check((await leaderNow(page)).time === paused.time, "time runs in a paused fight");
    if (key === "Escape") await shot(page, "pause");
    await page.keyboard.press(key);
    check(!(await leaderNow(page)).paused, `${key} did not resume`);
  }
  step("Escape and P pause and resume");

  step(`fight over: ${await playToEnd(page)}`);
  await shot(page, "fight-end");
  await page.click('[data-end="retry"]');
  await until(
    page,
    () => window.__ds.fight && !window.__ds.fight.over,
    null,
    "Retry did not start the fight again",
  );
  await page.click('[data-fight="leave"]');
  await expectSetup(page);
  step("fought again, and left");
}

/** What the open build editor says about the build in it. */
function readEditor(page) {
  return page.evaluate(() => {
    const editor = document.querySelector(".editor");
    return {
      build: editor.dataset.build,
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

/** Pass 3: edits the player's build (level, skill point, loadout order, item), use it, fight with it. */
async function editedBuildFight(page, origin) {
  await page.goto(`${origin}/`);
  await openWorkshop(page);
  await chooseFight(page);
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

  // The combos of the party follow the loadout while it is edited (D28): take
  // out a skill that one of them hangs on, see it go, and put the skill back.
  const combos = await readCombos(page, ".editor");
  checkComboGroups(combos, "the build editor");
  const hinge = await page.$$eval(".editor .loadout-row.is-equipped", (rows) =>
    rows.map((row) => ({
      skill: row.dataset.skill,
      name: row.querySelector(".loadout-name")?.firstChild?.textContent?.trim() ?? "",
    })),
  );
  const told = combos.groups.flatMap((g) => g.lines);
  const pivot = hinge.find(({ name }) => told.some((line) => line.includes(`our ${name} `)));
  if (pivot) {
    const { rules } = await readEditor(page);
    await page.click(`[data-edit="loadout-remove"][data-skill="${pivot.skill}"]`);
    await expectRules(
      page,
      rules.filter((id) => id !== pivot.skill),
    );
    const without = await readCombos(page, ".editor");
    const lines = (panel) => panel.groups.flatMap((g) => g.lines);
    check(
      !lines(without).some((line) => line.includes(`our ${pivot.name} `)),
      `the combos in the editor still tell of "${pivot.name}" once it is out of the loadout`,
    );
    await page.click(`[data-edit="loadout-add"][data-skill="${pivot.skill}"]`);
    await expectRules(page, [...rules.filter((id) => id !== pivot.skill), pivot.skill]);
    const again = await readCombos(page, ".editor");
    check(
      lines(again).some((line) => line.includes(`our ${pivot.name} `)),
      `the combos in the editor do not tell of "${pivot.name}" once it is back in the loadout`,
    );
    step(`combos follow the loadout: "${pivot.name}" taken out and put back`);
  } else {
    step(`combos in the editor: ${combos.links}, none of them hangs on a skill of the loadout`);
  }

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
    !(await page.isDisabled("#start-fight")),
    "your character cannot start a fight without companions",
  );

  await page.click("#start-fight");
  await expectFight(page);
  const fighter = await page.evaluate(() => {
    const units = Object.values(window.__ds.fight.state.units);
    const unit = units.find((u) => u.role === "leader");
    return {
      level: unit?.level,
      source: unit?.sourceId,
      loadout: unit?.loadout ?? [],
      party: units.filter((u) => u.team === "players").length,
    };
  });
  check(fighter.level === edited.level, "the fight does not use the edited build");
  check(
    fighter.loadout.join(",") === edited.rules.join(","),
    "the fight does not use the loadout in the order the editor left it",
  );
  check(fighter.party === 1, "a companion is in the fight after its slot was emptied");
  step(
    `fight started with the edited build "${fighter.source}" at level ${fighter.level}, without companions`,
  );
  step(`fight over: ${await playToEnd(page)}`);
}

/** Pass 4: make a companion (points in its tree, every active skill a rule, in order), take it along, fight. */
async function editedCompanionFight(page, origin) {
  await page.goto(`${origin}/`);
  await openWorkshop(page);
  await chooseFight(page);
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
  const opened = (await readEditor(page)).build;
  await page.selectOption('[data-edit="start-from"]', fresh);
  await page.waitForFunction(
    (before) => document.querySelector(".editor")?.dataset.build !== before,
    opened,
    { timeout: TIMEOUT },
  );
  let build = await readEditor(page);
  const innate = build.rules;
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

  // Its small tree: a point in every skill that takes one, round after round,
  // so that what needs a second level of something opens too.
  const learned = [];
  for (let round = 0; round < 4; round++) {
    const open = await page.$$eval(
      '[data-edit="add-point"]:not([aria-disabled="true"])',
      (buttons) => buttons.map((button) => button.dataset.skill),
    );
    if (open.length === 0) break;
    for (const id of open) {
      const button = page.locator(
        `[data-edit="add-point"][data-skill="${id}"]:not([aria-disabled="true"])`,
      );
      if ((await button.count()) === 0) continue;
      await spendPoint(page, button);
      if (!learned.includes(id)) learned.push(id);
    }
  }
  check(learned.length > 0, "no skill of the companion's tree took a point");
  step(`points spent on ${learned.map((id) => `"${id}"`).join(", ")}`);

  // D30: every active skill it learned is a rule at once. Nothing to equip, and no limit.
  const known = await page.evaluate((ids) => {
    const { content } = window.__ds;
    return {
      active: ids.filter((id) => content.skills.find((s) => s.id === id)?.kind === "active"),
      limit: content.rules.loadoutLimit,
    };
  }, learned);
  const added = (await readEditor(page)).rules;
  check(added.length > 0, "the new companion has no rule to take into a fight");
  check(
    [...innate, ...known.active].every((id) => added.includes(id)) &&
      added.length === new Set([...innate, ...known.active]).size,
    `the companion learned the active skills ${known.active.join(", ")} and its rules are ${added.join(", ")}`,
  );
  check(
    (await page
      .locator('.editor [data-edit="loadout-add"], .editor [data-edit="loadout-remove"]')
      .count()) === 0,
    "the editor of a companion still has rules to add or remove: every skill it learns is one",
  );
  step(
    `${added.length} rules without equipping anything (the player's own loadout holds ${known.limit})`,
  );

  // Each says when the companion uses it.
  const written = await page.$$eval(".loadout-row.is-equipped", (rows) =>
    rows.map((row) => ({
      skill: row.dataset.skill,
      when: row.querySelector(".rule-when")?.textContent?.trim() ?? "",
    })),
  );
  check(
    written.map((rule) => rule.skill).join(",") === added.join(","),
    "the editor does not list the skills in the order of the loadout",
  );
  for (const rule of written)
    check(SENTENCE.test(rule.when), `"${rule.skill}" does not say when it is used`);
  step(`skill 1 of ${written.length}: "${written[0].when}"`);
  checkComboGroups(await readCombos(page, ".editor"), "the companion editor");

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
    !(await page.isDisabled("#start-fight")),
    "the party with the new companion cannot start a fight",
  );
  // Back in the workshop its card lists the rules as the editor left them.
  const carded = await page.$$eval(
    `.slot-card:has(select[data-slot="${slot}"]) .rule[data-rule]`,
    (rules) => rules.map((rule) => rule.dataset.rule),
  );
  check(
    carded.join(",") === edited.rules.join(","),
    `the companion's card lists its rules as ${carded.join(", ")}, not as the editor left them`,
  );
  checkComboGroups(await readCombos(page), "the workshop with the new companion");

  await page.click("#start-fight");
  await expectFight(page);
  const fighter = await page.evaluate((source) => {
    const unit = Object.values(window.__ds.fight.state.units).find((u) => u.sourceId === source);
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

  step(`fight over: ${await playToEnd(page)}`);
}

/**
 * Moves the mouse over a frame until the page in it notices. Now and then the browser keeps the mouse
 * from a frame that has just appeared: a click then never arrives, whatever the game does.
 */
async function mouseReaches(page, frame) {
  const box = await (await frame.frameElement()).boundingBox();
  const end = Date.now() + TIMEOUT;
  for (let i = 0; !(await frame.evaluate(() => window.__moved)); i++) {
    check(Date.now() < end, "the browser never passed the mouse on to the frame");
    await page.mouse.move(box.x + 20 + (i % 2) * 10, box.y + 20);
    await page.waitForTimeout(20);
  }
}

/** Pass 5: the page inside a sandboxed frame, from the start screen on. */
async function sandboxedFrame(page, origin) {
  await page.goto(`${origin}/__frame`);
  const handle = await page.waitForSelector("iframe", { timeout: TIMEOUT });
  const frame = await handle.contentFrame();
  check(frame !== null, "the sandboxed frame did not load");
  await openWorkshop(frame);
  await mouseReaches(page, frame);
  await chooseFight(frame);
  step("workshop inside a sandboxed frame");
  // No address bar in there: the fight is started with what the workshop proposes.
  check(
    !(await frame.isDisabled("#start-fight")),
    "the workshop proposes a party that cannot fight",
  );
  await frame.click("#start-fight");
  await expectFight(frame);
  await until(frame, () => window.__ds.fight.state.time > 0.1, null, "the clock does not run");
  step("fight started from the workshop");
  step(`fight over: ${await playToEnd(frame)}`);
}

/** In a run: the game plays any fight going on to its end. */
async function finishRunFights(page) {
  return page.evaluate(() => {
    const { run } = window.__ds;
    if (!run?.state.fight || run.state.outcome !== null) return { fights: 0 };
    for (let i = 0; i < 400 && run.state.fight && run.state.outcome === null; i++)
      run.session.step({}, { ticks: 50, autoLeader: true });
    return { fights: 1, fighting: run.state.fight !== null, outcome: run.state.outcome };
  });
}

/** Walks the party towards monsters until they see it: true once a fight has begun. */
async function findFight(page) {
  return page.evaluate(() => {
    const { run } = window.__ds;
    const { state } = run;
    const [near] = state.groups
      .filter((g) => g.state === "asleep")
      .map((g) => ({
        at: g.monsters[0].home,
        far: Math.hypot(g.monsters[0].home.q, g.monsters[0].home.r),
      }))
      .sort((a, b) => a.far - b.far);
    if (!near) return false;
    run.session.step({ goTo: near.at });
    for (let i = 0; i < 400 && !run.state.fight && run.state.outcome === null; i++) {
      // The way is told again as more of it is seen.
      run.session.step({ goTo: near.at }, { ticks: 10 });
    }
    return run.state.fight !== null;
  });
}

/** Pass 6: a dungeon run (M2, one continuous dungeon), from the workshop to its end. */
async function dungeonRun(page, origin) {
  await page.goto(`${origin}/`);
  await openWorkshop(page);
  check(await page.isChecked("#kind-run"), "the workshop does not open on a dungeon run");
  const territory = await page.evaluate(() => window.__ds.content.territories[0]?.id ?? null);
  check(territory !== null, "the game data has no territory");
  check(
    await page.isChecked(`input[name="territory"][value="${territory}"]`),
    "the workshop does not pick the first territory",
  );
  await page.click("#start-run");
  await page.waitForFunction(() => window.__ds?.screen === "run", null, { timeout: TIMEOUT });
  await page.waitForSelector(".world-screen canvas", { timeout: TIMEOUT });
  await uncovered(page);
  const start = await page.evaluate(() => {
    const { state } = window.__ds.run;
    return {
      explored: state.explored.length,
      visible: window.__ds.run.session.visible().size,
      time: state.time,
      clock: document.querySelector("[data-run-clock]")?.textContent ?? "",
      where: document.querySelector("[data-run-where]")?.textContent ?? "",
      members: document.querySelectorAll(".run-member").length,
      party: state.party.length,
      minimap: document.querySelector("[data-run-minimap] canvas") !== null,
    };
  });
  check(start.explored > 0, "the party has explored nothing at the entrance");
  check(start.visible > 0, "the party sees nothing at the entrance");
  check(/\d+:\d\d/.test(start.clock), `the dungeon clock reads "${start.clock}"`);
  check(start.where !== "", "the screen does not say where the leader stands");
  check(start.members === start.party, "the party panel does not list every member");
  check(start.minimap, "the world screen has no auto-map");
  step(
    `run started: ${start.visible} hexes in sight, ${start.explored} explored, in "${start.where}"`,
  );
  await shot(page, "run-start");

  // The clock runs: time passes while exploring.
  await page.waitForFunction((t) => window.__ds.run.state.time > t + 0.2, start.time, {
    timeout: TIMEOUT,
  });

  // Walking keys by position (KeyW/A/S/D are ZQSD on AZERTY): explored grows, or the leader moves.
  let walked = null;
  for (const code of ["KeyD", "KeyW", "KeyA", "KeyS"]) {
    const before = await page.evaluate(() => ({
      explored: window.__ds.run.state.explored.length,
      pos: window.__ds.run.state.party[0].pos,
    }));
    await page.keyboard.down(code);
    await page.waitForTimeout(1200);
    await page.keyboard.up(code);
    await finishRunFights(page);
    const after = await page.evaluate(() => ({
      explored: window.__ds.run.state.explored.length,
      pos: window.__ds.run.state.party[0].pos,
      over: window.__ds.run.state.outcome,
    }));
    const moved = Math.hypot(after.pos.x - before.pos.x, after.pos.y - before.pos.y);
    if (after.explored > before.explored || moved > 0.5) {
      walked = { code, grown: after.explored - before.explored, moved };
      break;
    }
    if (after.over) break;
  }
  check(walked !== null, "the walking keys do not move the party");
  step(`walked with ${walked.code}: ${walked.moved.toFixed(1)} hexes, explored +${walked.grown}`);
  // Gear can be looked at in the dungeon, but only the city is the place to change it.
  await page.click(".things-button");
  await page.click(".run-member .thing-tile");
  check(
    await page.isVisible(".thing-popover .thing-about"),
    "a thing worn tells nothing about itself",
  );
  await page.click('[data-run="card"]');
  await page.click('[data-card="gear"]');
  await page.waitForSelector(".gear-page .gear-place", { timeout: TIMEOUT });
  check((await page.locator("[data-gear]").count()) === 0, "gear can be changed in the dungeon");
  await page.click('[data-card="close"]');
  await page.click('[data-run="close-things"]');
  step("gear is looked at, and stays as it is");
  // Each portrait is taken once, on an early frame, and kept: a dark one would stay dark.
  // It takes some twenty frames, which is many seconds without a graphics card.
  await page
    .waitForFunction(() => document.querySelectorAll(".party-cards canvas").length > 0, null, {
      timeout: TIMEOUT,
    })
    .catch(() => check(false, "the party's cards show no portrait"));
  const faces = await page.evaluate(() =>
    [...document.querySelectorAll(".party-cards canvas")].map((canvas) => {
      const { width, height } = canvas;
      const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
      let bright = 0;
      for (let i = 0; i < data.length; i += 4)
        if (Math.max(data[i], data[i + 1], data[i + 2]) > 100) bright++;
      return bright / (width * height);
    }),
  );
  // Only the ground behind them is this empty of light.
  check(Math.min(...faces) > 0.1, `a portrait is dark: ${faces.map((f) => f.toFixed(2))}`);

  const grown = await page.evaluate(() => window.__ds.run.state.explored.length);
  check(grown >= start.explored, "the explored map shrank");

  // A click on a seen floor hex a few steps away walks there.
  if ((await page.evaluate(() => window.__ds.run.state.outcome)) === null) {
    const target = await page.evaluate(() => {
      const { state } = window.__ds.run;
      const explored = new Set(state.explored);
      const lead = state.party[0].pos;
      const r = lead.y / (Math.sqrt(3) / 2);
      const q = lead.x - r / 2;
      const blocked = new Set(
        state.map.props
          .filter((p) => window.__ds.content.props.find((d) => d.id === p.prop)?.blocksMove)
          .map((p) => `${p.hex.q},${p.hex.r}`),
      );
      let best = null;
      for (const key of state.map.floor) {
        if (!explored.has(key) || blocked.has(key)) continue;
        const [hq, hr] = key.split(",").map(Number);
        const d = (Math.abs(hq - q) + Math.abs(hr - r) + Math.abs(hq + hr - q - r)) / 2;
        if (d < 2 || d > 5 || (best && d <= best.d)) continue;
        // One the player can click: not under a panel, nor off the screen.
        const at = window.__ds.run.hexPage({ q: hq, r: hr });
        const over = at && document.elementFromPoint(at.x, at.y);
        if (over?.closest(".world-host")) best = { hex: { q: hq, r: hr }, d };
      }
      return best;
    });
    if (target) {
      const at = await page.evaluate((h) => window.__ds.run.hexPage(h), target.hex);
      check(at !== null, "the world screen gives no page point for a hex");
      const before = await page.evaluate(() => window.__ds.run.state.party[0].pos);
      await page.mouse.click(at.x, at.y);
      const went = await page
        .waitForFunction(
          (b) => {
            const run = window.__ds.run;
            const p = run.state.party[0].pos;
            return (
              run.state.fight || run.state.goal !== null || Math.hypot(p.x - b.x, p.y - b.y) > 0.5
            );
          },
          before,
          { timeout: TIMEOUT },
        )
        .catch(() => null);
      if (!went) {
        const why = await page.evaluate((h) => {
          const { run } = window.__ds;
          return JSON.stringify({
            notice: run.notice,
            leader: run.state.party[0].pos,
            hexNow: run.hexPage(h),
            clicks: window.__clicks,
          });
        }, target.hex);
        check(
          false,
          `the party did not walk to ${JSON.stringify(target.hex)}, clicked at ${JSON.stringify(at)}: ${why}`,
        );
      }
      await page.waitForTimeout(1500);
      const notice = await page.evaluate(() => window.__ds.run.notice);
      check(notice === "", `the click on a seen hex was refused: "${notice}"`);
      step(`clicked a hex ${Math.round(target.d)} away: the party walks there`);
    }
  }
  await finishRunFights(page);

  // A chest or a camp near the entrance, if the dungeon has one in sight.
  if ((await page.evaluate(() => window.__ds.run.state.outcome)) === null) {
    const prop = await page.evaluate(() => {
      const { state } = window.__ds.run;
      const explored = new Set(state.explored);
      const usable = state.map.props.find((p) => {
        const data = window.__ds.content.props.find((d) => d.id === p.prop);
        return !p.used && (data?.chest || data?.camp) && explored.has(`${p.hex.q},${p.hex.r}`);
      });
      return usable ?? null;
    });
    if (prop) {
      const floor = await page.evaluate((p) => {
        const set = new Set(window.__ds.run.state.map.floor);
        const around = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, -1],
          [-1, 1],
        ].map(([dq, dr]) => ({ q: p.hex.q + dq, r: p.hex.r + dr }));
        return around.find((h) => set.has(`${h.q},${h.r}`)) ?? null;
      }, prop);
      if (floor) {
        await page.evaluate((h) => window.__ds.run.session.step({ goTo: h }), floor);
        await page
          .waitForSelector(`[data-use-prop="${prop.id}"]`, { timeout: 8000 })
          .catch(() => undefined);
        await finishRunFights(page);
        const button = await page.$(`[data-use-prop="${prop.id}"]`);
        if (button) {
          const label = (await button.textContent())?.trim();
          await button.click();
          // A camp at full health is refused in a sentence: either answer will do.
          await page.waitForFunction(
            (id) =>
              window.__ds.run.session.events.some((e) => e.type === "propUsed" && e.prop === id) ||
              (window.__ds.run.notice ?? "") !== "",
            prop.id,
            { timeout: TIMEOUT },
          );
          const notice = await page.evaluate(() => window.__ds.run.notice ?? "");
          step(notice ? `"${label}": refused, "${notice}"` : `"${label}": done`);
        } else {
          step(`could not reach the ${prop.prop} near the entrance`);
        }
      }
    } else {
      step("no chest or camp in sight at the entrance");
    }
  }
  await finishRunFights(page);

  if ((await page.evaluate(() => window.__ds.screen)) === "run") {
    // Companions take their time to wander over to a prop they like: let 20 s pass.
    await page.evaluate(() => {
      const run = window.__ds.run;
      const { tickSeconds } = window.__ds.content.combat;
      run.session.step({}, { ticks: Math.round(20 / tickSeconds) });
    });
    await finishRunFights(page);
  }

  // Monsters see the party: the fight is played on the same screen.
  if ((await page.evaluate(() => window.__ds.screen)) === "run") {
    check(await findFight(page), "no monster ever saw the party");
    await page.waitForSelector(".world-screen.is-fighting .fight-bar", { timeout: TIMEOUT });
    await page.mouse.move(700, 300);
    await page.mouse.down();
    await page.waitForTimeout(1500);
    await page.mouse.up();
    await shot(page, "run-fight");
    const { hits, time } = await page.evaluate(() => {
      const { fight } = window.__ds;
      return {
        hits: fight?.events.filter((e) => e.type === "moveStarted" && e.unit === "p1").length ?? 0,
        time: fight?.state.time ?? 0,
      };
    });
    check(hits > 0, "holding the button did not strike in a run's fight");
    const fought = await finishRunFights(page);
    check(!fought.fighting || fought.outcome !== null, "a run's fight did not end by itself");
    step(`a fight in place, ${time.toFixed(1)} s by hand, then ${fought.outcome ?? "over"}`);
  }
  await page.waitForTimeout(300);
  if ((await page.evaluate(() => window.__ds.screen)) === "run") {
    const closed = await page
      .waitForSelector(".world-screen:not(.is-fighting)", { timeout: TIMEOUT })
      .catch(() => null);
    if (!closed) {
      // Another fight, or a screen that no longer draws? They look the same from outside.
      const why = await page.evaluate(async () => {
        const { state } = window.__ds.run;
        const began = performance.now();
        await new Promise((drawn) => {
          requestAnimationFrame(drawn);
          setTimeout(drawn, 5000);
        });
        return JSON.stringify({
          fighting: state.fight !== null,
          groups: state.groups.filter((g) => g.state !== "asleep").map((g) => [g.id, g.state]),
          time: state.time,
          frameMs: Math.round(performance.now() - began),
          screen: document.querySelector(".world-screen")?.className,
        });
      });
      check(false, `the screen still shows a fight after it ended: ${why}`);
    }
    const log = await page.evaluate(() => window.__ds.run.log);
    check(log.length > 0, "the run log is empty after exploring");
    await page.click('[data-run="extract"]');
    await page.waitForFunction(() => window.__ds.screen === "runEnd", null, { timeout: TIMEOUT });
  }
  const end = await page.evaluate(() => ({
    title: document.querySelector(".run-end h2")?.textContent ?? "",
    buttons: [...document.querySelectorAll("[data-run-end]")].map((b) => b.dataset.runEnd),
    outcome: window.__ds.run?.state.outcome ?? null,
    legs: document.querySelector("[data-run-legs] p")?.textContent ?? "",
    line: document.querySelector("[data-run-legs] polyline") !== null,
  }));
  check(end.title !== "", "the end of the run has no title");
  check(end.outcome !== null, "the run screen ended but the run has no outcome");
  check(end.line && end.legs !== "", "the end of the run does not draw the run's shape");
  check(
    end.buttons.join(",") === "new,keep,back",
    `the end of the run offers ${end.buttons.join(", ")}`,
  );
  step(`end of the run: "${end.title}" (${end.outcome}), shape "${end.legs}"`);

  await page.click('[data-run-end="keep"]');
  await expectSetup(page);
  const kept = await page.$$eval(".slot-card .custom-mark", (marks) => marks.length);
  check(kept >= 1, "Keep this party did not load the party's builds into the workshop's slots");
  step(`kept the party: ${kept} build(s) of your own in the workshop's slots`);
}

/** Pass 7: the data editor: a change is saved, checked, played with, and taken back. */
async function dataEditor(page, origin) {
  await page.goto(`${origin}/`);
  await openWorkshop(page);
  await page.click("#editor");
  const skill = await page.getAttribute(".ed-skills [data-entry]", "data-entry");
  await page.click(`.ed-skills [data-entry="${skill}"]`);
  const nameNow = () =>
    page.evaluate((id) => window.__ds.content.skills.find((s) => s.id === id).name, skill);
  const name = await nameNow();
  await page.fill("#field-name", "Smoke test");
  await until(
    page,
    (id) =>
      document.querySelector(`.ed-skills [data-entry="${id}"] strong`)?.textContent ===
      "Smoke test",
    skill,
    "the tree did not follow the new name",
  );
  step(`${skill} renamed in its tree`);

  await page.click("#ed-nav-items");
  await page.click("[data-entry]");
  await page.fill("#field-name", "");
  await page.waitForSelector('[data-field="name"] > .ed-problem:not([hidden])');
  await page.click("#ed-undo");
  await page.waitForSelector('[data-field="name"] > .ed-problem', { state: "hidden" });
  step("an empty name is refused in words, and undone");

  await page.click("#ed-nav-companions");
  await page.click("[data-entry]");
  const line = page.locator('[data-field^="lines."]:has(> .ed-voice)').first();
  check((await line.locator("button.ed-voice").count()) === 1, "a recorded line cannot be heard");
  await line.locator("input, textarea").first().fill("Nobody has said this yet.");
  await line.locator("span.ed-voice").waitFor();
  await page.click("#ed-undo");
  await line.locator("button.ed-voice").waitFor();
  step("a companion's line can be heard, and loses its voice when its words change");

  await page.click("#ed-back");
  check((await nameNow()) === "Smoke test", "the game does not use the edit");
  await page.reload();
  await openWorkshop(page);
  check((await nameNow()) === "Smoke test", "the edit did not survive a reload");
  await page.click("#editor");
  await page.click("#ed-nav-edits");
  check((await page.locator("[data-draft]").count()) === 1, "the list of edits is not right");
  await page.click("[data-draft] >> text=Take back");
  await page.click("#ed-back");
  check((await nameNow()) === name, "taking the edit back did not bring the game's name back");
  step("played with, kept over a reload, and taken back");
}

/** Stands in for the storage a page has when Claude shows it. Its documents are in `window.__docs`. */
function lendStorage() {
  const docs = (window.__docs = new Map());
  const listeners = [];
  const tell = () => {
    const all = [...docs].map(([id, data]) => ({ id, data: () => data }));
    for (const next of listeners) next({ docs: all, metadata: { fromCache: false } });
  };
  const doc = (id) => ({
    set: async (data) => (docs.set(id, structuredClone(data)), tell()),
    update: async (data) => (docs.set(id, { ...docs.get(id), ...data }), tell()),
    delete: async () => (docs.delete(id), tell()),
  });
  const feedback = { doc, onSnapshot: (next) => (listeners.push(next), tell()) };
  const nothing = {
    doc,
    onSnapshot: (next) => next({ docs: [], metadata: { fromCache: false } }),
  };
  const lent = {
    db: { collection: (name) => (name === "feedback" ? feedback : nothing) },
    assets: {
      upload: async (blob) => {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        window.__picture = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
        return { id: "smoke" };
      },
      delete: async () => ({ deleted: true }),
    },
  };
  window.claude = { use: async (name) => lent[name] ?? null };
}

/** Pass 8: feedback on something in a run and on an entry of the data. */
async function feedback(page, origin) {
  await page.goto(`${origin}/`);
  await openWorkshop(page);
  await page.click("#editor");
  check(
    (await page.locator("#ed-nav-feedback").count()) === 0,
    "feedback is offered outside Claude",
  );

  await page.addInitScript(lendStorage);
  await page.route("**/_blob/smoke", async (route) =>
    route.fulfill({
      contentType: "image/jpeg",
      body: Buffer.from(await page.evaluate(() => window.__picture), "base64"),
    }),
  );
  await page.goto(`${origin}/`);
  await openWorkshop(page);
  await page.click("#start-run");
  await page.waitForFunction(() => window.__ds?.screen === "run", null, { timeout: TIMEOUT });
  await uncovered(page);
  await page.click("[data-feedback-open]");
  const time = await page.evaluate(() => window.__ds.run.state.time);
  // The player's character: there is always one.
  const at = await page.evaluate(() => {
    const { run } = window.__ds;
    return window.__ds.pagePoint(run.state.party[0].pos);
  });
  await page.mouse.click(at.x, at.y);
  await page.waitForSelector("#fb-text", { timeout: TIMEOUT });
  // Letters that walk, pause or open something in the game.
  await page.fill("#fb-text", "");
  await page.locator("#fb-text").pressSequentially("a zpqsd p");
  await shot(page, "feedback-run");
  const after = await page.evaluate(() => window.__ds.run.state.time);
  check(after === time, "the dungeon does not stand still while feedback is written");
  await page.click("#fb-text-save");
  await until(page, () => window.__docs.size === 1, null, "the note was not saved");
  const [id, note] = await page.evaluate(() => [...window.__docs][0]);
  const leader = await page.evaluate(() => window.__ds.run.state.party[0].build.id);
  check(note.text === "a zpqsd p", `the note says "${note.text}"`);
  check(note.about.id === leader, `the note is about ${JSON.stringify(note.about)}, not ${leader}`);
  check(note.picture === "smoke" && note.where.seed !== undefined, "the note lacks its context");
  await page.keyboard.press("Escape");
  await page.waitForFunction((t) => window.__ds.run.state.time > t, time, { timeout: TIMEOUT });
  step(`a note about ${note.about.name}, and the dungeon goes on after it`);

  await page.evaluate(() => window.__ds.setup());
  await page.click("#editor");
  await page.click("#ed-nav-items");
  const item = await page.getAttribute(".ed-entry", "data-entry");
  await page.click(".ed-entry");
  await page.click("#ed-feedback");
  await page.fill("#ed-feedback-text", "Heavier.");
  await page.click("#ed-feedback-text-save");
  await until(page, () => window.__docs.size === 2, null, "the item's note was not saved");
  const second = await page.evaluate(() => [...window.__docs][1][1]);
  check(second.about.kind === "items" && second.about.id === item, "the note is not on the item");
  await page.click("#ed-nav-feedback");
  check((await page.locator("[data-note]").count()) === 2, "the list of notes is not right");
  await until(
    page,
    () => document.querySelector(".fb-picture")?.naturalWidth > 0,
    null,
    "the note's picture does not show",
  );
  await shot(page, "feedback-list");
  // Claude answers.
  await page.evaluate(
    (key) =>
      window.claude
        .use("db")
        .then((db) =>
          db
            .collection("feedback")
            .doc(key)
            .update({ status: "done", answer: "Done in the next build." }),
        ),
    id,
  );
  await page.waitForSelector(`[data-note="${id}"].is-done .fb-answer`, { timeout: TIMEOUT });
  step("a note about an item, the list of both, and an answer to the first");
}

/** Pass 9: the city, from the workshop to the dungeon's door. */
async function city(page, origin) {
  // Without a graphics card a frame of a whole city takes a second, and the page has no time left to answer. A smaller
  // window has fewer points to draw.
  await page.setViewportSize({ width: 640, height: 400 });
  await page.goto(`${origin}/`);
  await openWorkshop(page);
  const enter = async () => {
    await page.click("#city");
    await until(page, () => window.__ds.town !== null, null, "the city did not open", 2 * TIMEOUT);
    await uncovered(page);
  };
  await enter();
  await page.click('[data-town="back"]');
  await expectSetup(page);
  step("the city opened from the workshop, and left again");
  await enter();
  check(
    !(await page.isVisible('[data-town="dungeon"]')),
    "the way in is offered where the party arrives",
  );
  await shot(page, "city");
  const marks = () => page.locator(".town-map .map-mark").count();
  await page.keyboard.press("Tab");
  check((await marks()) > 10, "Tab does not open the map of the city");
  await page.keyboard.press("Tab");
  check((await marks()) === 0, "Tab does not close the map of the city");
  step("the map of the city opens and closes with Tab");

  // The last steps are enough. Both waits begin before the walk: a page that draws all the time leaves a question
  // unanswered for half a minute, but tells at once what it was asked to watch for.
  const from = -7;
  await page.evaluate((v) => window.__ds.town.stand([0, v]), from);
  const out = until(
    page,
    (v) => window.__ds.town.at[1] > v,
    from,
    "nobody set out in the city: it is still loading",
    3 * TIMEOUT,
  ).then(() => step("the city has loaded, and the party sets out"));
  const there = until(
    page,
    () => !document.querySelector('[data-town="dungeon"]').hidden,
    null,
    "the party did not get to the dungeon's door",
    4 * TIMEOUT,
  );
  await Promise.all([out, there, page.keyboard.down("ArrowUp")]);
  await page.keyboard.up("ArrowUp");
  await shot(page, "city-door");
  step("up to the dungeon's door");
  await page.click('[data-town="dungeon"]');
  await until(page, () => window.__ds.screen === "run", null, "the door did not lead to a run");
  check(
    (await page.evaluate(() => window.__ds.town)) === null,
    "the city is still open in the run",
  );
  step("a dungeon run through the door");
}

/** Pass 10: signing up at the guild, out of its door and into the city. */
async function guild(page, origin) {
  await page.goto(`${origin}/?quality=3`);
  await expectTitle(page);
  await page.click("#new-story");
  const desk = () => window.__ds.guild?.desk.ready;
  await until(page, desk, null, "the guild's desk did not open", 2 * TIMEOUT);
  await page.click('[data-guild="skip"]');
  await page.click('[data-form="next"]');
  check(await page.isVisible(".form-trouble"), "a card without a name is not refused");
  await page.fill(".form-name-field", "Tess");
  await page.click('[data-form="next"]');
  await page.click('[data-form="next"]');
  await page.click('[data-form="next"]');
  step("the papers are filled in");
  // The first tap shows all of what she says, the next goes on.
  for (let taps = 0; taps < 4 && !(await page.isVisible(".guild-card")); taps++)
    await page.click(".talk-box");
  check(await page.isVisible(".guild-card"), "the card is not handed over");
  check((await page.textContent(".pass-name")) === "Tess", "the card has another name on it");
  const signer = await page.evaluate(() => window.__ds.guild.receptionist.name);
  const signed = await page.textContent(".pass-signed");
  check(signed === signer, `${signer} was at the desk, but the card is signed by ${signed}`);
  await shot(page, "guild-card");
  await page.click('[data-guild="skip"]');
  await until(page, () => window.__ds.town !== null, null, "the city did not open", 2 * TIMEOUT);
  check(await page.evaluate(() => window.__ds.town.leaving), "nobody comes out of the guild");
  await until(
    page,
    () => !window.__ds.town.leaving,
    null,
    "the player never takes over from the walk out of the guild",
    4 * TIMEOUT,
  );
  await page.locator('[data-town="card"]').dispatchEvent("click");
  await page.waitForSelector(".card-view .guild-card", { timeout: TIMEOUT });
  check(
    (await page.textContent(".card-view .pass-signed")) === signer,
    "the card in the city is signed by somebody else than at the desk",
  );
  // The equipment page: what is taken off lies on hand, and goes on again.
  await page.click('[data-card="gear"]');
  const wearing = () =>
    page.evaluate(
      () => JSON.parse(localStorage.getItem("dungeonsurge.story.v1")).party[0].equipment.length,
    );
  const worn = await wearing();
  await page.click(".gear-place:not(.is-empty)");
  await page.click('[data-gear="take-off"]');
  check((await wearing()) === worn - 1, "what is taken off is still worn");
  await page.click(".gear-hand .thing-tile");
  await page.click('[data-gear^="put-on"]');
  check((await wearing()) === worn, "what is put on is not worn");
  // Escape closes what tells about a thing first, and the card only after that.
  await page.click(".gear-place:not(.is-empty)");
  await page.keyboard.press("Escape");
  check((await page.locator(".thing-popover").count()) === 0, "Escape leaves the sheet open");
  check((await page.locator(".card-view").count()) === 1, "Escape closes the card with the sheet");
  await shot(page, "equipment");
  await page.keyboard.press("Escape");
  check((await page.locator(".card-view").count()) === 0, "the card is not put away");
  step("out of the guild, with the card in hand");
  // The sign leads to the board with the first quest, and opens it.
  await until(
    page,
    () => !document.querySelector('[data-town="sign"]').hidden,
    null,
    "no sign leads a newcomer to the first quest",
  );
  await page.locator('[data-town="sign"]').dispatchEvent("click");
  await until(
    page,
    () => document.querySelector(".quest-board") !== null,
    null,
    "the quest board does not open",
    4 * TIMEOUT,
  );
  await shot(page, "quest-board");
  await page.click('[data-board="take"]');
  check((await page.locator(".board-notice.is-taken").count()) === 1, "the quest is not taken");
  await page.keyboard.press("Escape");
  check((await page.locator(".quest-board").count()) === 0, "the quest board is not put away");
  step("the first quest is taken from its board");
  // The story is there again on the next visit, and the door leads a newcomer in alone.
  await page.goto(`${origin}/?quality=3`);
  await expectTitle(page);
  await page.click("#new-story");
  const asked = await page.textContent(".title-question");
  check(/Tess, level 1/.test(asked), `nobody is told whose story would end: "${asked}"`);
  await page.click("#keep-story");
  await page.click("#continue-story");
  await until(page, () => window.__ds.town !== null, null, "the story does not go on", 2 * TIMEOUT);
  await page.locator('[data-town="dungeon"]').dispatchEvent("click");
  await until(page, () => window.__ds.run !== null, null, "the door did not open", 2 * TIMEOUT);
  const { alone, waiting } = await page.evaluate(() => {
    const { party, meeting } = window.__ds.run.state;
    return { alone: party.length === 1, waiting: meeting?.people.length };
  });
  check(alone && waiting === 3, "a newcomer's first run is not the one for newcomers");
  step("the first run begins, alone");
  // Opened again in the middle of it, the page goes on with the story, still alone.
  await page.reload();
  await until(page, () => window.__ds?.town, null, "the story is gone after a reload", 2 * TIMEOUT);
  check(
    (await page.locator('[data-town="card"]').count()) === 1,
    "the player's character is not in the city after a reload",
  );
  const party = await page.evaluate(
    () => JSON.parse(localStorage.getItem("dungeonsurge.story.v1")).party.length,
  );
  check(party === 1, "somebody joined the story without having been met");
  const quests = await page.evaluate(
    () => JSON.parse(localStorage.getItem("dungeonsurge.story.v1")).quests.taken.length,
  );
  check(quests === 1, "the quest is gone after a reload");
  step("a reload leads back into the story");
  // Past the first run the door asks who comes along. The keys that were its own are the dungeon's afterwards.
  await page.evaluate(() => {
    const at = "dungeonsurge.story.v1";
    const story = JSON.parse(localStorage.getItem(at));
    const { next } = window.__ds.content.territories.find((t) => t.id === story.territory);
    localStorage.setItem(at, JSON.stringify({ ...story, territory: next }));
  });
  await page.reload();
  await until(page, () => window.__ds?.town, null, "the story does not go on", 2 * TIMEOUT);
  await page.locator('[data-town="dungeon"]').dispatchEvent("click");
  await page.locator('[data-depart="go"]').dispatchEvent("click");
  await until(page, () => window.__ds.run !== null, null, "nobody set out", 2 * TIMEOUT);
  await uncovered(page);
  const start = await page.evaluate(() => ({ ...window.__ds.run.state.party[0].pos }));
  const walks = until(
    page,
    ({ x, y }) => {
      const { pos } = window.__ds.run.state.party[0];
      return Math.hypot(pos.x - x, pos.y - y) > 0.2;
    },
    start,
    "the keys do not walk in a run that began at the door",
    2 * TIMEOUT,
  );
  // One way or the other is free.
  const keys = async () => {
    for (const code of ["KeyD", "KeyA", "KeyW", "KeyS"]) {
      await page.keyboard.down(code);
      await page.waitForTimeout(1500);
      await page.keyboard.up(code);
    }
  };
  await Promise.all([walks, keys()]);
  step("the door asks who comes along, and the keys walk in the dungeon behind it");
}

/** Pass 11: with fingers, on a small screen: the folded party, and the stick in the city. */
async function phone(page, origin) {
  await page.goto(`${origin}/?encounter=goblin-warband&party=starter&seed=7&quality=3`);
  await page.waitForSelector(".party-cards", { timeout: TIMEOUT });
  const folded = () =>
    page.evaluate(() => document.querySelector(".party-cards").classList.contains("is-folded"));
  check(await folded(), "the party is not folded away on a phone");
  check(await page.isVisible(".is-leader .card-hp"), "the player's own health is folded away too");
  await page.locator(".party-cards").dispatchEvent("click");
  check(!(await folded()), "a tap does not open the party");
  await page.reload();
  await page.waitForSelector(".party-cards", { timeout: TIMEOUT });
  check(!(await folded()), "the open party is forgotten");
  step("the party opens with a tap, and stays open the next time");

  await page.goto(`${origin}/?quality=3`);
  await openWorkshop(page);
  await page.locator("#city").dispatchEvent("click");
  await until(page, () => window.__ds.town !== null, null, "the city did not open", 2 * TIMEOUT);
  await uncovered(page);
  const from = await page.evaluate(() => [...window.__ds.town.at]);
  const pad = await page.locator(".stick").boundingBox();
  check(pad !== null, "there is no stick in the city");
  // As in the city's own pass, the wait begins before the push.
  const walked = until(
    page,
    ([x, y]) => Math.hypot(window.__ds.town.at[0] - x, window.__ds.town.at[1] - y) > 1,
    from,
    "the stick does not move the party in the city",
    3 * TIMEOUT,
  );
  const [x, y] = [pad.x + pad.width / 2, pad.y + pad.height / 2];
  const push = async () => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + pad.height / 2);
  };
  await Promise.all([walked, push()]);
  await page.mouse.up();
  await shot(page, "phone-city");
  step("walked through the city with the stick");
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
      ["setup", setupScreen],
      ["fight", singleFight],
      ["build editor", editedBuildFight],
      ["companion editor", editedCompanionFight],
      ["sandboxed frame", sandboxedFrame],
      ["dungeon run", dungeonRun],
      ["data editor", dataEditor],
      ["feedback", feedback],
      ["city", city],
      ["guild", guild, { viewport: { width: 640, height: 400 } }],
      ["phone", phone, { viewport: { width: 390, height: 600 }, hasTouch: true, isMobile: true }],
    ].filter(([name]) => !process.env.SMOKE_ONLY || name.includes(process.env.SMOKE_ONLY));
    for (const [name, pass, screen] of passes) {
      console.log(`smoke: ${name}`);
      // A fresh profile each time: nothing saved by one pass reaches the next.
      const context = await browser.newContext(
        screen ?? { viewport: { width: 1280, height: 800 } },
      );
      // What the mouse did last, for a failure to tell.
      await context.addInitScript(() => {
        window.__clicks = [];
        const note = (e) => {
          const { type, target, clientX: x, clientY: y } = e;
          window.__clicks.push({ type, on: target.id || target.className || target.tagName, x, y });
          window.__clicks.splice(0, window.__clicks.length - 6);
        };
        for (const type of ["pointerdown", "click"]) window.addEventListener(type, note, true);
        window.__moved = false;
        window.addEventListener("pointermove", () => (window.__moved = true), true);
      });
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
