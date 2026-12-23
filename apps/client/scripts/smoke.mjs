/**
 * Browser smoke test of the built client (`pnpm smoke`, after `vite build`).
 *
 * It serves `dist/` the hard way the client must survive: as plain static
 * files under a strict content security policy (no eval, no inline script or
 * style, nothing from another host), then drives the system Chrome through
 * the passes below and fails on any console error:
 *
 *  1. the setup screen with no query string (your character, the combos of
 *     the party, then the companion slots with their rules live or idle),
 *     then a fight started by a deep link: the player is asked to act for
 *     their own character only, its action points and the price of every
 *     action are on screen, the keys work on any keyboard layout, a companion
 *     takes its turn on its own, the debug switch "Control companions" hands
 *     it to the player, and the fight runs to its end;
 *  2. several actions in one turn (D29): the player's character walks up to
 *     an enemy and attacks through the action bar; the turn stays theirs, the
 *     action points on screen follow, an action too dear is refused in a
 *     sentence, and the display follows everybody else's turn;
 *  3. the player's build changed in the editor (a level, a skill point, the
 *     order of its loadout, an item) with the combos following the loadout,
 *     and that fight run to its end;
 *  4. a companion made in the editor (points spent in its small tree; every
 *     active skill it learns is a rule, live or idle, put in order: D30),
 *     taken into a fight and run to its end;
 *  5. the same page inside a sandboxed frame, where storage and the address
 *     bar are off limits: the fight starts from the setup screen;
 *  6. action combat (the real-time A/B prototype, GDD 6.8), from a deep link
 *     with mode=action: the clock runs, the player's character walks on the
 *     keys of any layout (KeyW/A/S/D by position), a click attacks the enemy
 *     nearest the pointer, Space pauses (and orders given then wait in the
 *     queue), F dodges, the game speed control works, P and Esc
 *     pause and resume, and the setup screen remembers the mode.
 *  7. a dungeon run (M2) from the setup screen, which opens on one in real
 *     time with pause (D32): the world screen draws the dungeon, the party
 *     walks on the keys and the explored map grows, a click on a seen place
 *     walks there, fights in place run on Autoplay on the same screen, a
 *     chest or a camp next to the entrance is used if there is one, the
 *     party leaves the dungeon, the end of the run shows the run's shape,
 *     and "Keep this party" loads the builds into the setup.
 *
 *  8. the action combat test: it opens from the setup screen, the player's
 *     character walks and strikes the moment it is asked, the dodge and the
 *     pause work, and the fight runs to its end.
 *
 *  9. the data editor: a skill renamed in the tree and an item with a value
 *     that is not allowed, which is explained and undone; the game is then
 *     played with the new name, after a reload too, until it is taken back.
 *
 * The sandbox passes (1 to 5) choose a single fight, turn-based, since the
 * setup screen now defaults to a run in real time.
 *
 * `SMOKE_ONLY=action` (any part of a pass's name) runs only the passes that match.
 * `SMOKE_SHOTS=dir` saves screenshots of the action pass there.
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

/** `view` is a page or a frame showing the client. Waits for the setup screen. */
async function expectSetup(view) {
  await view.waitForSelector(".setup-screen #start", { timeout: TIMEOUT });
  check(
    (await view.evaluate(() => window.__ds?.screen)) === "setup",
    "the page did not open on the setup screen",
  );
}

/**
 * The setup screen opens on a dungeon run in real time with pause (D32): the
 * sandbox passes pick a single fight, turn-based.
 */
async function chooseSandboxTurns(view) {
  await view.click('label[for="kind-fight"]');
  await view.click('label[for="mode-turn"]');
  check(await view.isChecked("#kind-fight"), "the setup screen has no single fight to choose");
}

/** Waits for the fight screen and its arena. */
/** The scene has got ready (shaders, models): time runs from here on. */
async function uncovered(view) {
  await view.waitForSelector(".scene-cover", { state: "detached", timeout: TIMEOUT * 2 });
}

async function expectFight(view) {
  await view.waitForFunction(() => window.__ds?.screen === "fight", null, { timeout: TIMEOUT });
  await view.waitForSelector(".fight-screen canvas", { timeout: TIMEOUT });
  await uncovered(view);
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
    /** The action point display: whose points, how many are left, out of how many, and its pips. */
    const readMeter = (meter) =>
      meter?.dataset.points === undefined
        ? null
        : {
            unit: meter.dataset.unit,
            points: Number(meter.dataset.points),
            scale: Number(meter.dataset.scale),
            pips: meter.querySelectorAll(".point").length,
            lit: meter.querySelectorAll(".point.is-left, .point.is-cost").length,
          };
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
      // Action points (D29): what the rules say is left, and what an attack costs.
      points: state?.turn?.actionPoints ?? null,
      attackCost: unit?.attack?.ap ?? null,
      meter: readMeter(document.querySelector(".points-meter")),
      costs: Object.fromEntries(
        [...document.querySelectorAll(".action-buttons [data-action]")].map((button) => [
          button.dataset.action,
          button.dataset.cost === undefined ? null : Number(button.dataset.cost),
        ]),
      ),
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

/**
 * The action points on screen (D29) are those of the unit the fight waits
 * for: the number the rules have, one lit pip each, and a price on every
 * action but End turn.
 */
function checkPoints(now) {
  const meter = now.meter;
  check(meter !== null, `no action points are on screen on the turn of ${now.name}`);
  check(
    meter.unit === now.unit,
    `the action points on screen are those of "${meter.unit}" on the turn of ${now.name}`,
  );
  check(
    meter.points === now.points,
    `the screen shows ${meter.points} action points; ${now.name} has ${now.points} left`,
  );
  check(
    meter.scale >= meter.points && meter.pips >= meter.scale && meter.lit === meter.points,
    `the action point pips are off: ${meter.lit} lit of ${meter.pips} for ${meter.points} of ${meter.scale}`,
  );
  for (const [action, cost] of Object.entries(now.costs)) {
    if (action === "end") check(cost === null, "End turn shows a price in action points");
    else {
      check(
        Number.isInteger(cost) && cost >= 1,
        `the action "${action}" shows no price in action points`,
      );
    }
  }
  check(
    now.costs.attack === now.attackCost,
    `the Attack button says ${now.costs.attack} action points; an attack of ${now.name} costs ${now.attackCost}`,
  );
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
  checkPoints(now);
}

/** What the "Combos in this party" panel of the setup screen says, group by group. */
function readCombos(page, scope = ".part-combos") {
  return page.evaluate((within) => {
    const panel = document.querySelector(`${within} .combo-panel`);
    if (!panel) return null;
    return {
      title: panel.querySelector(".combo-title")?.firstChild?.textContent?.trim() ?? "",
      text: panel.textContent ?? "",
      // Setups that somebody gains from; idle rules are not counted.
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
 * The setup screen tells the party's combos (D28) and whether each
 * companion's rule is live or idle (D30), and both follow the party: with
 * every companion sent home there is no combo left, and they come back with
 * the companions.
 */
async function checkCombos(page) {
  const full = await readCombos(page);
  checkComboGroups(full, "the setup screen");
  step(`combos panel: ${full.groups.map((g) => `${g.title} (${g.count})`).join(", ")}`);
  const told = full.groups.flatMap((g) => g.lines)[0];
  if (told) step(`a combo: "${told}"`);

  const rules = await page.$$eval('.slot-card[data-holder="companion"] .rule[data-rule]', (all) =>
    all.map((rule) => ({
      skill: rule.dataset.rule,
      standing: rule.dataset.standing ?? "",
      why: rule.querySelector(".rule-standing")?.textContent?.trim() ?? "",
    })),
  );
  const idle = rules.filter((rule) => rule.standing === "idle");
  check(
    rules.every((rule) => rule.standing === "live" || rule.standing === "idle"),
    "a companion's rule on the setup screen does not say whether it is live or idle",
  );
  check(
    idle.every((rule) => /^Idle: .+\.$/.test(rule.why)),
    "an idle rule on the setup screen does not say what it waits for",
  );
  step(
    `${rules.length} companion rules: ${rules.length - idle.length} live, ${idle.length} idle${idle[0] ? ` ("${idle[0].why}")` : ""}`,
  );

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
  checkComboGroups(alone, "the setup screen without companions");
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
  await checkCombos(page);

  await page.goto(
    `${origin}/?encounter=${ids.encounter}&party=${ids.party}&seed=7&speed=8&mode=turn`,
  );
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
      checkPoints(waited);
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

/** Parks the pointer where it hovers nothing: the prompt then says what is left of the turn. */
const pointerAway = (page) => page.mouse.move(2, 2);

/**
 * Walks the unit whose turn it is as close to an enemy as its movement
 * allows: every hex in range is offered to the rules, nearest to an enemy
 * first, and the first move they accept is made. False when no hex is closer.
 */
function approach(page) {
  return page.evaluate(() => {
    const ds = window.__ds;
    const state = ds.state;
    const me = state.units[state.turn.unit];
    const far = (a, b) =>
      (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;
    const foes = Object.values(state.units).filter((u) => u.team !== me.team && !u.downed);
    const nearest = (hex) => Math.min(...foes.map((foe) => far(hex, foe.position)));
    const reach = state.turn.movementLeft;
    const here = nearest(me.position);
    const hexes = [];
    for (let q = -reach; q <= reach; q++) {
      for (let r = Math.max(-reach, -q - reach); r <= Math.min(reach, -q + reach); r++) {
        const hex = { q: me.position.q + q, r: me.position.r + r };
        const gap = nearest(hex);
        if (gap >= 1 && gap < here) hexes.push({ hex, gap });
      }
    }
    hexes.sort((a, b) => a.gap - b.gap);
    return hexes.some(({ hex }) => ds.command({ type: "move", to: hex }).ok);
  });
}

/** True when the Attack button says an enemy is in reach and the attack can be paid for. */
function canAttack(page) {
  return page.evaluate(() => {
    const button = document.querySelector('.action-buttons [data-action="attack"]');
    return (
      button !== null &&
      button.getAttribute("aria-disabled") !== "true" &&
      !button.classList.contains("no-target")
    );
  });
}

/**
 * One attack the way a player makes it: the Attack button, then a click on an
 * enemy in the arena. Returns what the screen said before and after, or null
 * when no enemy in reach took the click.
 */
async function attackThroughBar(page) {
  const before = await turnNow(page);
  await page.click('.action-buttons [data-action="attack"]');
  const targets = await page.evaluate(() => {
    const ds = window.__ds;
    const state = ds.state;
    const me = state.units[state.turn.unit];
    const far = (a, b) =>
      (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;
    return Object.values(state.units)
      .filter((u) => u.team !== me.team && !u.downed)
      .map((u) => ({
        name: u.name,
        gap: far(u.position, me.position),
        at: ds.hexCenter(u.position),
      }))
      .filter((target) => target.gap <= me.attack.range && target.at !== null)
      .sort((a, b) => a.gap - b.gap);
  });
  for (const target of targets) {
    await page.mouse.click(target.at.x, target.at.y);
    const sent = await page
      .waitForFunction((n) => window.__ds.commands.length > n, before.commands, { timeout: 1500 })
      .then(
        () => true,
        () => false,
      );
    if (!sent) continue;
    await page.evaluate(() => window.__ds.whenIdle());
    await pointerAway(page);
    const made = await page.evaluate(
      ({ command, event }) => ({
        command: window.__ds.commands[command],
        first: window.__ds.events[event],
      }),
      { command: before.commands, event: before.events },
    );
    check(
      made.command.type === "attack",
      `a click on ${target.name} with Attack chosen sent "${made.command.type}"`,
    );
    // The price is paid before anything else happens: the first event of the command.
    check(
      made.first.type === "actionPointsChanged" &&
        made.first.unit === before.unit &&
        made.first.actionPoints === before.points - before.attackCost,
      `an attack of ${before.attackCost} action points did not start by paying them (${JSON.stringify(made.first)})`,
    );
    return { before, after: await turnNow(page), target: target.name };
  }
  await page.keyboard.press("Escape");
  return null;
}

/**
 * The heart of pass 2, on one fight: the player's character walks up to an
 * enemy and attacks as often as its action points allow. Returns how many
 * attacks one turn held, or 0 when the fight ended before it got to attack.
 */
async function severalActions(page) {
  for (let turn = 0; turn < 12; turn++) {
    let now = await turnNow(page);
    if (now.over) return 0;
    checkLeaderTurn(now);
    if (!(await canAttack(page))) {
      await approach(page);
      await page.evaluate(() => window.__ds.whenIdle());
      now = await turnNow(page);
      if (now.over) return 0;
      // A walk can be cut short or end the turn (a trap, a reaction): see who waits now.
      if (now.part !== "leader") return 0;
    }
    if (!(await canAttack(page))) {
      // Nobody in reach yet: next turn.
      await pointerAway(page);
      await page.keyboard.press("Space");
      await page.waitForFunction((before) => window.__ds.commands.length > before, now.commands, {
        timeout: TIMEOUT,
      });
      await page.evaluate(() => window.__ds.whenIdle());
      continue;
    }

    // In reach, with the points of a whole turn: attack while they last.
    const started = now.points;
    let attacks = 0;
    let last = null;
    while (attacks < 6 && (await canAttack(page))) {
      const attack = await attackThroughBar(page);
      if (attack === null) break;
      attacks++;
      last = attack;
      const { before, after } = attack;
      if (attacks === 1)
        step(`${before.name} attacks ${attack.target} for ${before.attackCost} action points`);
      if (after.over) break;
      // D29: an action does not end the turn.
      check(
        after.unit === before.unit,
        `after one attack with ${before.points - before.attackCost} action points left, the turn went to ${after.name}`,
      );
      checkLeaderTurn(after);
      check(
        after.meter.pips - after.meter.lit >= started - after.points,
        `the spent action points do not show: ${after.meter.lit} lit of ${after.meter.pips} after ${started - after.points} spent`,
      );
      check(
        after.hint.includes("Space to end the turn") &&
          (after.points === 0 || after.hint.includes(`${after.points} action point`)),
        `after an action the prompt does not say what is left of the turn: "${after.hint}"`,
      );
    }
    if (attacks === 0) {
      // Something stood in the way (no line of sight): end the turn and try again.
      await page.keyboard.press("Space");
      await page.waitForFunction((before) => window.__ds.commands.length > before, now.commands, {
        timeout: TIMEOUT,
      });
      await page.evaluate(() => window.__ds.whenIdle());
      continue;
    }
    if (last && !last.after.over) {
      step(
        `${attacks} attack(s) in one turn, ${last.after.points} of ${started} action points left: "${last.after.hint}"`,
      );
      // What cannot be paid for is greyed, priced in red, and a click says why.
      const short = await page.evaluate(() => {
        const button = document.querySelector('.action-buttons [data-action="attack"]');
        return (
          button !== null &&
          button.classList.contains("is-short") &&
          button.getAttribute("aria-disabled") === "true"
        );
      });
      check(
        short === last.after.points < last.after.attackCost,
        `with ${last.after.points} action points left, an attack of ${last.after.attackCost} is ${short ? "" : "not "}shown as too dear`,
      );
      if (short) {
        await page.click('.action-buttons [data-action="attack"]', { force: true });
        await page.waitForSelector(".hint.is-error", { timeout: TIMEOUT });
        const sentence = ((await page.textContent(".hint")) ?? "").trim();
        check(
          sentence.length > 10 && /action point/.test(sentence),
          `a refused attack showed no reason ("${sentence}")`,
        );
        check(
          (await page.evaluate(() => window.__ds.commands.length)) === last.after.commands,
          "an attack that cannot be paid for sent a command",
        );
        step(`too dear: "${sentence}"`);
        await pointerAway(page);
      }
    }
    return attacks;
  }
  return 0;
}

/** Pass 2: several actions in one turn, the points on screen, and everybody else's turn (D29). */
async function actionPointsFight(page, origin) {
  await page.goto(`${origin}/`);
  await expectSetup(page);
  const ids = await page.evaluate(() => {
    const { content } = window.__ds;
    return {
      encounter: content.encounters[0]?.id,
      party: content.parties.find((party) => party.companions.length > 0)?.id,
      perTurn: content.rules.combat.actionPoints.perTurn,
    };
  });
  // Whether the leader gets to attack does not hang on what the AI does, but a
  // fight can still go wrong for it (downed on the way): then another seed.
  let attacks = 0;
  for (const seed of [7, 19, 43]) {
    await page.goto(
      `${origin}/?encounter=${ids.encounter}&party=${ids.party}&seed=${seed}&speed=8&mode=turn`,
    );
    await expectFight(page);
    await page.evaluate(() => window.__ds.whenIdle());
    const opening = await turnNow(page);
    if (opening.over) continue;
    if (attacks === 0 && seed === 7) {
      step(
        `${opening.name} starts with ${opening.points} action points (${ids.perTurn} a turn for a character); attack ${opening.attackCost}, skills ${opening.loadout.map((id) => opening.costs[id]).join(", ")}`,
      );
    }
    attacks = await severalActions(page);
    if (attacks > 0) break;
    step(`seed ${seed}: the fight ended before the player's character could attack; another seed`);
  }
  check(attacks > 0, "in three fights the player's character never got to attack an enemy");

  // Everybody else's turn: the display follows it, unit by unit, from what
  // each turn starts with. Nothing here hangs on what they choose to do.
  const now = await turnNow(page);
  if (!now.over) {
    await page.evaluate(() => {
      const seen = [];
      window.__smokePoints = seen;
      const meter = document.querySelector(".points-meter");
      const note = () => {
        const entry = `${meter.dataset.unit}:${meter.dataset.points}`;
        if (seen[seen.length - 1] !== entry) seen.push(entry);
      };
      new MutationObserver(note).observe(meter, {
        attributes: true,
        attributeFilter: ["data-unit", "data-points"],
      });
    });
    await pointerAway(page);
    await page.keyboard.press("Space");
    await page.waitForFunction((before) => window.__ds.commands.length > before, now.commands, {
      timeout: TIMEOUT,
    });
    await page.evaluate(() => window.__ds.whenIdle());
    const played = await page.evaluate((since) => {
      const ds = window.__ds;
      const events = ds.events.slice(since);
      return {
        seen: window.__smokePoints,
        turns: events
          .filter((e) => e.type === "turnStarted")
          .map((e) => ({
            entry: `${e.unit}:${e.actionPoints}`,
            name: ds.state.units[e.unit]?.name ?? e.unit,
            points: e.actionPoints,
          })),
        actions: events.filter((e) => e.type === "actionPointsChanged").length,
        commands: ds.commands.length,
      };
    }, now.events);
    const others = played.turns.filter((turn) => !turn.entry.startsWith(`${now.unit}:`));
    for (const turn of others) {
      check(
        played.seen.includes(turn.entry),
        `the action points on screen never showed ${turn.name} starting its turn with ${turn.points}`,
      );
    }
    step(
      `${others.length} turn(s) of the others, ${played.actions} change(s) of action points: the display went ${played.seen.slice(0, 8).join(" > ")}${played.seen.length > 8 ? " ..." : ""}`,
    );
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

/** Pass 3: edit the player's build (level, skill point, loadout order, item), use it, fight with it. */
async function editedBuildFight(page, origin) {
  await page.goto(`${origin}/`);
  await expectSetup(page);
  await chooseSandboxTurns(page);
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
  const told = combos.groups.filter((g) => g.id !== "idle").flatMap((g) => g.lines);
  const pivot = hinge.find(({ name }) => told.some((line) => line.includes(`our ${name} `)));
  if (pivot) {
    const { rules } = await readEditor(page);
    await page.click(`[data-edit="loadout-remove"][data-skill="${pivot.skill}"]`);
    await expectRules(
      page,
      rules.filter((id) => id !== pivot.skill),
    );
    const without = await readCombos(page, ".editor");
    check(
      without.links < combos.links,
      `the combos in the editor still count ${without.links} with "${pivot.name}" out of the loadout (${combos.links} before)`,
    );
    await page.click(`[data-edit="loadout-add"][data-skill="${pivot.skill}"]`);
    await expectRules(page, [...rules.filter((id) => id !== pivot.skill), pivot.skill]);
    const again = await readCombos(page, ".editor");
    check(
      again.links === combos.links,
      `the combos in the editor count ${again.links} with "${pivot.name}" back in the loadout (${combos.links} before)`,
    );
    step(
      `combos follow the loadout: ${combos.links} with "${pivot.name}", ${without.links} without it`,
    );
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

/** Pass 4: make a companion (points in its tree, every active skill a rule, in order), take it along, fight. */
async function editedCompanionFight(page, origin) {
  await page.goto(`${origin}/`);
  await expectSetup(page);
  await chooseSandboxTurns(page);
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

  // Each rule is written out in full (D23): when it applies, then what the
  // companion does, and whether it is live or idle with this party (D30).
  const written = await page.$$eval(".loadout-row.is-equipped", (rows) =>
    rows.map((row) => ({
      skill: row.dataset.skill,
      position: row.dataset.position,
      when: row.querySelector(".rule-when")?.textContent?.trim() ?? "",
      then: row.querySelector(".rule-then")?.textContent?.trim() ?? "",
      standing: row.querySelector(".rule-standing")?.dataset.standing ?? "",
      why: row.querySelector(".rule-standing")?.textContent?.trim() ?? "",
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
    check(
      (rule.standing === "live" && /^Live: .+\.$/.test(rule.why)) ||
        (rule.standing === "idle" && /^Idle: .+\.$/.test(rule.why)),
      `rule "${rule.skill}" does not say whether it is live or idle with this party ("${rule.why}")`,
    );
  }
  const otherwise = ((await page.textContent(".loadout-otherwise")) ?? "").trim();
  check(
    /^Otherwise: /.test(otherwise),
    "the editor does not say what a companion does with no rule",
  );
  step(`rule 1 of ${written.length}: "${written[0].when}" ${written[0].why}`);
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
    !(await page.isDisabled("#start")),
    "the party with the new companion cannot start a fight",
  );
  // Back on the setup screen its card lists the rules as the editor left them.
  const carded = await page.$$eval(
    `.slot-card:has(select[data-slot="${slot}"]) .rule[data-rule]`,
    (rules) => rules.map((rule) => rule.dataset.rule),
  );
  check(
    carded.join(",") === edited.rules.join(","),
    `the companion's card lists its rules as ${carded.join(", ")}, not as the editor left them`,
  );
  checkComboGroups(await readCombos(page), "the setup screen with the new companion");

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

/** Pass 5: the page inside a sandboxed frame, from the setup screen on. */
async function sandboxedFrame(page, origin) {
  await page.goto(`${origin}/__frame`);
  const handle = await page.waitForSelector("iframe", { timeout: TIMEOUT });
  const frame = await handle.contentFrame();
  check(frame !== null, "the sandboxed frame did not load");
  await expectSetup(frame);
  await chooseSandboxTurns(frame);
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

/** Waits until `predicate` (run in the page with `arg`) is true; fails with `message`. */
async function until(page, predicate, arg, message) {
  try {
    await page.waitForFunction(predicate, arg, { timeout: 5000 });
  } catch {
    throw new Error(message);
  }
}

/** The action settings a pass starts with: no auto-pause, so the clock checks are not cut short. */
const QUIET_ACTION = {
  speed: 1,
  autoPause: { enemyArea: false, allyLow: false, leaderLow: false, queueEmpty: false },
};

/** Pass 6: action combat in real time with pause. */
async function actionFight(page, origin) {
  await page.addInitScript((quiet) => {
    if (!localStorage.getItem("dungeonsurge.action.v2")) {
      localStorage.setItem("dungeonsurge.action.v2", JSON.stringify(quiet));
    }
  }, QUIET_ACTION);
  await page.goto(`${origin}/`);
  await expectSetup(page);
  const ids = await page.evaluate(() => {
    const { content } = window.__ds;
    return {
      encounter: content.encounters[0]?.id,
      party: content.parties.find((party) => party.companions.length > 0)?.id,
      modes: [...document.querySelectorAll('input[name="combat-mode"]')].map((input) => ({
        value: input.value,
        checked: input.checked,
      })),
    };
  });
  check(
    ids.modes.map((m) => m.value).join(",") === "action,turn",
    "the setup screen does not offer real time with pause first, then turn-based",
  );
  check(ids.modes[0].checked, "the setup screen does not start on real time with pause (D32)");
  step("setup screen: Combat: Real time with pause | Turn-based");

  await page.goto(`${origin}/?encounter=${ids.encounter}&party=${ids.party}&seed=7&mode=action`);
  await page.waitForFunction(() => window.__ds?.screen === "action", null, { timeout: TIMEOUT });
  await page.waitForSelector(".action-screen canvas", { timeout: TIMEOUT });
  await uncovered(page);
  check(
    new URL(page.url()).searchParams.get("mode") === "action",
    "the address bar of an action fight does not say mode=action",
  );
  const start = await page.evaluate(() => {
    const action = window.__ds.action;
    const leader = action.state.combat.units[action.leader];
    return {
      time: action.time,
      leader: action.leader,
      name: leader?.name,
      loadout: leader?.loadout ?? [],
      slots: document.querySelectorAll(".skill-slot").length,
      segments: document.querySelectorAll(".ap-seg").length,
    };
  });
  check(start.leader !== null, "the action fight has no player's character");
  check(
    start.slots === Math.min(5, start.loadout.length) + 1,
    `the skill bar shows ${start.slots} slots for an attack and ${start.loadout.length} skills`,
  );
  check(start.segments > 0, "the action point bar has no segment");
  await page.waitForTimeout(600);
  const later = await page.evaluate(() => window.__ds.action.time);
  check(later > start.time + 0.2, `the clock does not run: ${start.time} s, then ${later} s`);
  step(`action fight on screen: ${start.name}, clock at ${later.toFixed(2)} s`);

  // The pointer rests on the arena, away from everybody: it aims, nothing else.
  const box = await page.locator(".action-screen .arena-host").boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);

  // Walking by physical key: KeyD is D on QWERTY and on AZERTY alike.
  const pos = () =>
    page.evaluate(() => {
      const action = window.__ds.action;
      return { ...action.state.bodies[action.leader].pos };
    });
  const walked = [];
  for (const [code, axis, sign] of [
    ["KeyD", "x", 1],
    ["KeyA", "x", -1],
    ["KeyW", "y", -1],
    ["KeyS", "y", 1],
  ]) {
    const before = await pos();
    await page.keyboard.down(code);
    await page.waitForTimeout(350);
    await page.keyboard.up(code);
    const after = await pos();
    if ((after[axis] - before[axis]) * sign > 0.05) walked.push(code);
  }
  check(
    walked.length >= 2,
    `the player's character did not walk on the keys (moved on: ${walked.join(", ") || "none"})`,
  );
  step(`walks on ${walked.join(", ")}`);

  // A click attacks the enemy nearest the pointer. Paused first: on a slow
  // machine the rat would move between reading where it is and the click,
  // and an attack on an enemy out of reach waits in the queue while Brakk walks.
  const enemy = await page.evaluate(() => {
    const action = window.__ds.action;
    action.setPaused(true);
    const team = action.state.combat.units[action.leader].team;
    const unit = Object.values(action.state.combat.units).find((u) => !u.downed && u.team !== team);
    if (!unit) return null;
    return { id: unit.id, at: action.pagePoint(action.state.bodies[unit.id].pos) };
  });
  check(enemy !== null, "the action fight has no enemy");
  await page.mouse.move(enemy.at.x, enemy.at.y);
  await page.mouse.down();
  await page.mouse.up();
  await until(
    page,
    (id) =>
      window.__ds.action.acts.some((act) => act.type === "attack" && act.target === id) ||
      window.__ds.action.queue.some((name) => /attack/i.test(name)),
    enemy.id,
    "a click on an enemy sent no attack on it",
  );
  await page.keyboard.press("Backspace");
  await page.evaluate(() => window.__ds.action.setPaused(false));
  step(`a click attacks the enemy under the pointer (${enemy.id})`);

  // Real time with pause: Space pauses, and the clock stands still.
  await page.keyboard.press("Space");
  await page.waitForSelector(".pause-banner:not([hidden])", { timeout: TIMEOUT });
  const frozen = await page.evaluate(() => window.__ds.action.time);
  await page.waitForTimeout(400);
  const still = await page.evaluate(() => ({
    time: window.__ds.action.time,
    paused: window.__ds.action.paused,
    controls: document.querySelector(".controls-list")?.textContent ?? "",
    acts: window.__ds.action.acts.length,
  }));
  check(still.paused && still.time === frozen, "the clock runs on while the fight is paused");
  check(
    /ZQSD|WASD|[A-Z]{4}/.test(still.controls),
    "the controls list does not name the walking keys",
  );
  step(`Space pauses at ${frozen.toFixed(2)} s`);

  // Paused, orders wait in the queue: a skill key, then Shift + F for a dodge after it.
  let queued = [];
  if (start.loadout.length > 0) {
    await page.keyboard.press("Digit1");
    await page.keyboard.down("Shift");
    await page.keyboard.press("KeyF");
    await page.keyboard.up("Shift");
    queued = await page.evaluate(() => [...window.__ds.action.queue]);
    // The queue chips are drawn on the next frame: give the page a moment.
    await page
      .waitForFunction(
        (n) => document.querySelectorAll(".action-queue .queue-chip").length === n,
        queued.length,
        { timeout: 2000 },
      )
      .catch(() => {});
    const paused = await page.evaluate(() => ({
      acts: window.__ds.action.acts.length,
      chips: document.querySelectorAll(".action-queue .queue-chip").length,
      notice: window.__ds.action.notice,
    }));
    check(
      queued.length === 2 || paused.notice !== "",
      `paused, key 1 and Shift + F did not queue two orders (${queued.join(", ")}) nor say why`,
    );
    check(paused.acts === still.acts, "paused, an order went to the engine at once");
    check(
      paused.chips === queued.length,
      `the queue on screen shows ${paused.chips} orders, not ${queued.length}`,
    );
    step(`paused, key 1 and Shift + F queue: ${queued.join(" then ")}`);
    if (process.env.SMOKE_SHOTS && start.loadout.length >= 2) {
      // Holding a skill key while paused shows its area; the order would go on release.
      await page.keyboard.down("Digit2");
      await page.waitForTimeout(150);
      await page.screenshot({ path: join(process.env.SMOKE_SHOTS, "action-queue.png") });
      await page.keyboard.press("Backspace");
      await page.keyboard.up("Digit2");
      check(
        (await page.evaluate(() => window.__ds.action.queue.length)) === 1,
        "a skill key let go while paused did not add its order after Backspace cleared the queue",
      );
      await page.keyboard.press("Backspace");
      await page.keyboard.press("Digit1");
      await page.keyboard.down("Shift");
      await page.keyboard.press("KeyF");
      await page.keyboard.up("Shift");
    }
  }

  // Resume: the queue runs, the skill first.
  const before = await page.evaluate(() => window.__ds.action.events.length);
  await page.keyboard.press("Space");
  await page.waitForSelector(".pause-banner[hidden]", { state: "attached", timeout: TIMEOUT });
  if (queued.length > 0) {
    // The skill may wait for action points or walk into reach first: give it a while.
    await page
      .waitForFunction(
        (from) => {
          const action = window.__ds.action;
          const mine = action.events
            .slice(from)
            .some(
              (e) =>
                (e.type === "castStarted" && e.unit === action.leader && e.cast.kind === "skill") ||
                (e.type === "dodged" && e.unit === action.leader),
            );
          return mine || (action.queue.length === 0 && action.notice !== "");
        },
        before,
        { timeout: 15000 },
      )
      .catch(() => {
        throw new Error("after the resume, the queued orders neither started nor said why not");
      });
    const ran = await page.evaluate(
      (from) =>
        window.__ds.action.events
          .slice(from)
          .filter((e) => e.unit === window.__ds.action.leader)
          .filter((e) => e.type === "castStarted" || e.type === "dodged" || e.type === "refused")
          .map((e) => (e.type === "castStarted" ? `${e.cast.skill ?? "attack"}` : e.type)),
      before,
    );
    step(`Space resumes; the queue runs: ${ran.join(", ") || "nothing (it said why)"}`);
  }
  const resumedAt = await page.evaluate(() => window.__ds.action.time);
  await page.waitForTimeout(300);
  check(
    (await page.evaluate(() => window.__ds.action.time)) > resumedAt,
    "the clock did not run again after Space",
  );

  // F dodges (Space pauses now).
  const dodges = await page.evaluate(
    () => window.__ds.action.acts.filter((act) => act.type === "dodge").length,
  );
  await page.keyboard.press("KeyF");
  await until(
    page,
    (n) => window.__ds.action.acts.filter((act) => act.type === "dodge").length > n,
    dodges,
    "F sent no dodge",
  );
  step("F dodges");

  // Game speed: at 0.5x a real second is half a second of fight.
  await page.click('[data-speed="0.5"]');
  const slow0 = await page.evaluate(() => window.__ds.action.time);
  await page.waitForTimeout(1000);
  const slow1 = await page.evaluate(() => ({
    time: window.__ds.action.time,
    speed: window.__ds.action.speed,
    kept: localStorage.getItem("dungeonsurge.action.v2") ?? "",
  }));
  const ran = slow1.time - slow0;
  check(slow1.speed === 0.5, `the speed control did not set 0.5x (${slow1.speed})`);
  check(ran > 0.25 && ran < 0.75, `at 0.5x, a real second ran ${ran.toFixed(2)} s of fight`);
  check(/"speed":0.5/.test(slow1.kept), "the game speed is not kept for the next visit");
  await page.click('[data-speed="1"]');
  step(`speed 0.5x: one real second ran ${ran.toFixed(2)} s of fight`);

  // H shows the controls, without hiding the arena.
  await page.keyboard.press("KeyH");
  check(
    await page.isVisible(".action-help .controls-list"),
    "H does not show the list of controls",
  );
  await page.keyboard.press("KeyH");

  if (process.env.SMOKE_SHOTS) {
    await page.keyboard.down("Digit1");
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(process.env.SMOKE_SHOTS, "action-fight.png") });
    await page.keyboard.up("Digit1");
  }

  // Pause and resume: P, then Esc.
  await page.keyboard.press("KeyP");
  await page.waitForSelector(".pause-banner:not([hidden])", { timeout: TIMEOUT });
  const frozenP = await page.evaluate(() => window.__ds.action.time);
  await page.waitForTimeout(300);
  check(
    (await page.evaluate(() => window.__ds.action.time)) === frozenP,
    "the clock runs on after P",
  );
  if (process.env.SMOKE_SHOTS) {
    await page.keyboard.press("KeyH");
    await page.screenshot({ path: join(process.env.SMOKE_SHOTS, "action-paused.png") });
    await page.keyboard.press("KeyH");
  }
  await page.keyboard.press("Escape");
  await page.waitForSelector(".pause-banner[hidden]", { state: "attached", timeout: TIMEOUT });
  await page.waitForTimeout(300);
  const resumed = await page.evaluate(() => window.__ds.action.time);
  check(resumed > frozenP, "the clock did not run again after Esc");
  step(`P pauses at ${frozenP.toFixed(2)} s, Esc resumes`);

  // Headless steps for scripts: 60 steps are 3 seconds of fight.
  const stepped = await page.evaluate(() => {
    const action = window.__ds.action;
    action.setPaused(true);
    const before = action.time;
    const after = action.steps(60).time;
    action.setPaused(false);
    // Paused, a step changes nothing: the hook steps only a running fight.
    return { before, after: action.steps(60).time, paused: after };
  });
  check(stepped.after > stepped.before, "headless steps do not advance the fight");
  step(`headless steps: ${stepped.before.toFixed(2)} s to ${stepped.after.toFixed(2)} s`);

  // Callouts: on Autoplay, a party built around setups (D28) says what it does.
  const said = await page.evaluate(() => {
    const action = window.__ds.action;
    action.setAuto(true);
    for (let i = 0; i < 40 && action.callouts.length === 0 && !action.state.combat.winner; i++) {
      action.steps(20);
    }
    action.setAuto(false);
    return {
      callouts: [...action.callouts],
      lines: action.log.filter((line) => /: “.+”$/.test(line)),
    };
  });
  if (said.callouts.length > 0) {
    check(said.lines.length > 0, "a callout was said but the log does not quote it");
    step(`callouts in the log: ${said.lines.slice(0, 2).join(" | ")}`);
  } else {
    step("no callout in this fight (optional)");
  }
  if (process.env.SMOKE_SHOTS) {
    await page.screenshot({ path: join(process.env.SMOKE_SHOTS, "action-callouts.png") });
  }

  await actionTelegraph(page, origin);

  // Back to setup: the mode is remembered; turn-based still opens the turn screen.
  await page.click(".action-screen .back");
  await expectSetup(page);
  check(await page.isChecked("#mode-action"), "the setup screen forgot the action mode");
  await page.click('label[for="mode-turn"]');
  await page.click("#start");
  await expectFight(page);
  check(
    (await page.evaluate(() => window.__ds.mode)) === "turn",
    "turn-based was chosen but the mode did not change",
  );
  step("back on the setup screen: the mode is remembered, and turn-based opens the turn screen");
}

/**
 * An enemy's area skill, painted with its countdown: in a fight where a
 * monster has one, on Autoplay, with the auto-pause on area skills. Skipped
 * when no monster of the data has an area skill.
 */
async function actionTelegraph(page, origin) {
  const found = await page.evaluate(() => {
    const { content } = window.__ds;
    const skills = new Map(content.skills.map((s) => [s.id, s]));
    // A harmful area skill: covers several hexes and deals damage.
    const area = (id) => {
      const skill = skills.get(id);
      const shape = skill?.targeting?.area.shape;
      const hurts = (skill?.effects ?? []).some((e) => e.type === "damage" || e.type === "strike");
      return shape !== undefined && shape !== "single" && hurts;
    };
    const monsters = new Set(
      content.monsters.filter((m) => (m.skills ?? []).some((s) => area(s))).map((m) => m.id),
    );
    const encounter = content.encounters.find((e) =>
      e.monsters.some((m) => monsters.has(m.monster)),
    );
    return encounter ? { encounter: encounter.id, party: content.parties[0]?.id } : null;
  });
  if (!found) {
    step("no monster has an area skill: no telegraph to show");
    return;
  }
  await page.evaluate(() => {
    localStorage.setItem(
      "dungeonsurge.action.v2",
      JSON.stringify({
        speed: 1,
        autoPause: { enemyArea: true, allyLow: false, leaderLow: false, queueEmpty: false },
      }),
    );
  });
  await page.goto(
    `${origin}/?encounter=${found.encounter}&party=${found.party}&seed=3&mode=action&auto=1`,
  );
  await page.waitForFunction(() => window.__ds?.screen === "action", null, { timeout: TIMEOUT });
  await page.waitForSelector(".action-screen canvas", { timeout: TIMEOUT });
  await uncovered(page);
  // Headless steps until a monster starts an area skill (and the fight pauses by itself, if it can hurt).
  const cast = await page.evaluate(() => {
    const action = window.__ds.action;
    action.setPaused(true);
    action.setPaused(false);
    const skills = new Map(window.__ds.content.skills.map((s) => [s.id, s]));
    const team = action.state.combat.units[action.leader].team;
    const seen = () =>
      action.events.find(
        (e) =>
          e.type === "castStarted" &&
          e.cast.kind === "skill" &&
          e.cast.area.length > 1 &&
          action.state.combat.units[e.unit]?.team !== team &&
          (skills.get(e.cast.skill)?.effects ?? []).some((x) => x.type === "damage"),
      );
    for (let i = 0; i < 1200 && !seen() && !action.state.combat.winner; i++) {
      if (action.paused) break;
      action.steps(1);
    }
    const event = seen();
    if (!event) return null;
    // Stand still where the windup is: paused (by itself or by us).
    action.setPaused(true);
    return {
      skill: event.cast.skill,
      unit: event.unit,
      reason: action.pauseReason,
      winding: action.state.bodies[event.unit]?.cast !== null,
    };
  });
  if (!cast) {
    step("no monster cast an area skill in this fight");
    return;
  }
  await page.waitForTimeout(250);
  const shown = await page.evaluate(() => ({
    banner: !document.querySelector(".pause-banner")?.hidden,
    reason: document.querySelector(".pause-reason")?.textContent ?? "",
    ticker: document.querySelector(".action-ticker")?.textContent ?? "",
  }));
  check(shown.banner, "the fight paused but the Paused banner is not on screen");
  check(
    shown.ticker.includes("winds up"),
    `the ticker does not say who winds up what: "${shown.ticker}"`,
  );
  step(
    `${cast.unit} winds up ${cast.skill}${cast.reason ? `: "${cast.reason}"` : " (it only helps its side: no auto-pause)"}`,
  );
  if (process.env.SMOKE_SHOTS) {
    await page.screenshot({ path: join(process.env.SMOKE_SHOTS, "action-telegraph.png") });
  }
}

/** In a run: plays any fight in place to its end on Autoplay, headless. */
async function finishRunFights(page) {
  return page.evaluate(() => {
    const ds = window.__ds;
    let fights = 0;
    for (let i = 0; i < 400 && ds.run.fighting && ds.run.state.outcome === null; i++) {
      if (i === 0) fights++;
      ds.run.step(25, {}, { autoLeader: true });
    }
    return { fights, fighting: ds.run.fighting, outcome: ds.run.state.outcome };
  });
}

/** Pass 7: a dungeon run (M2, one continuous dungeon), from the setup screen to its end. */
async function dungeonRun(page, origin) {
  await page.addInitScript((quiet) => {
    localStorage.setItem("dungeonsurge.action.v2", JSON.stringify(quiet));
  }, QUIET_ACTION);
  await page.goto(`${origin}/`);
  await expectSetup(page);
  check(await page.isChecked("#kind-run"), "the setup screen does not open on a dungeon run");
  check(await page.isChecked("#mode-action"), "a run does not default to real time with pause");
  const territory = await page.evaluate(() => window.__ds.content.territories[0]?.id ?? null);
  check(territory !== null, "the game data has no territory");
  check(
    await page.isChecked(`input[name="territory"][value="${territory}"]`),
    "the setup screen does not pick the first territory",
  );
  const label = (await page.textContent("#start"))?.trim();
  check(label === "Start the run", `the start button says "${label}" for a run`);
  await page.click("#start");
  await page.waitForFunction(() => window.__ds?.screen === "run", null, { timeout: TIMEOUT });
  await page.waitForSelector(".world-screen canvas", { timeout: TIMEOUT });
  await uncovered(page);
  const start = await page.evaluate(() => {
    const { state } = window.__ds.run;
    return {
      explored: state.explored.length,
      visible: window.__ds.run.visible().length,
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
  if (process.env.SMOKE_SHOTS) {
    await page.screenshot({ path: join(process.env.SMOKE_SHOTS, "run-start.png") });
  }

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
      await page.waitForFunction(
        (b) => {
          const run = window.__ds.run;
          const p = run.state.party[0].pos;
          return run.fighting || run.state.goal !== null || Math.hypot(p.x - b.x, p.y - b.y) > 0.5;
        },
        before,
        { timeout: TIMEOUT },
      );
      await page.waitForTimeout(1500);
      const notice = await page.evaluate(() => window.__ds.run.notice);
      check(notice === "", `the click on a seen hex was refused: "${notice}"`);
      step(`clicked a hex ${Math.round(target.d)} away: the party walks there`);
    }
  }
  const fought = await finishRunFights(page);
  if (fought.fights > 0) step(`a fight in place, on Autoplay: ${fought.outcome ?? "over"}`);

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
        await page.evaluate((h) => window.__ds.run.step(1, { goTo: h }), floor);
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
              window.__ds.run.events.some((e) => e.type === "propUsed" && e.prop === id) ||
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
      if (!run.fighting && run.state.outcome === null) run.step(400, {});
    });
    await finishRunFights(page);
  }
  if ((await page.evaluate(() => window.__ds.screen)) === "run") {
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
  check(kept >= 1, "Keep this party did not load the party's builds into the setup slots");
  step(`kept the party: ${kept} build(s) of your own in the setup slots`);
}

/** The action combat test, from the setup screen: input answers at once, and the fight ends. */
async function actionTest(page, origin) {
  await page.goto(origin);
  await expectSetup(page);
  await page.click("#brawl");
  await page.click("#brawl-start");
  await page.waitForFunction(() => window.__ds.brawl?.run?.state.time > 0.1);
  const leader = () =>
    page.evaluate(() => {
      const { state, events } = window.__ds.brawl.run;
      const unit = Object.values(state.combat.units).find((u) => u.role === "leader");
      return {
        ...state.bodies[unit.id].pos,
        did: events.filter((e) => e.unit === unit.id).map((e) => e.type),
      };
    });
  const before = await leader();
  await page.keyboard.down("KeyD");
  await page.waitForTimeout(500);
  await page.keyboard.up("KeyD");
  const after = await leader();
  check(Math.hypot(after.x - before.x, after.y - before.y) > 0.3, "KeyD did not walk");
  await page.mouse.move(640, 300);
  await page.mouse.down();
  await page.waitForTimeout(400);
  await page.mouse.up();
  await page.keyboard.press("Space");
  await page.waitForTimeout(400);
  const { did } = await leader();
  check(did.includes("moveStarted"), "holding the button did not strike");
  check(did.includes("dodged"), "Space did not dodge");
  await page.keyboard.press("Escape");
  const paused = await page.evaluate(() => window.__ds.brawl.run.paused);
  check(paused, "Escape did not pause");
  await page.keyboard.press("Escape");
  const over = await page.evaluate(() => {
    const { run } = window.__ds.brawl;
    run.steps(12000);
    return { over: run.over, winner: run.state.combat.winner, time: run.state.time };
  });
  check(over.over, `the fight was not over after ${over.time} s`);
  await page.waitForSelector(".brawl-screen .end-screen:not([hidden])");
  step(`fight over after ${over.time.toFixed(0)} s: ${over.winner}`);
}

/** The data editor: a change is saved, checked, played with, and taken back. */
async function dataEditor(page, origin) {
  await page.goto(`${origin}/`);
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

  await page.click("#ed-back");
  check((await nameNow()) === "Smoke test", "the game does not use the edit");
  await page.reload();
  check((await nameNow()) === "Smoke test", "the edit did not survive a reload");
  await page.click("#editor");
  await page.click("#ed-nav-edits");
  check((await page.locator("[data-draft]").count()) === 1, "the list of edits is not right");
  await page.click("[data-draft] >> text=Take back");
  await page.click("#ed-back");
  check((await nameNow()) === name, "taking the edit back did not bring the game's name back");
  step("played with, kept over a reload, and taken back");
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
      ["action points", actionPointsFight],
      ["build editor", editedBuildFight],
      ["companion editor", editedCompanionFight],
      ["sandboxed frame", sandboxedFrame],
      ["action combat", actionFight],
      ["dungeon run", dungeonRun],
      ["brawl", actionTest],
      ["data editor", dataEditor],
    ].filter(([name]) => !process.env.SMOKE_ONLY || name.includes(process.env.SMOKE_ONLY));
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
