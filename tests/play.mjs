// Four players at each of three tables, one table per game and all at the same
// time, in a real browser. The tables are kept in that browser. Nothing here can reach the live database: local mode never loads
// it, and any request to it is refused and fails the run.
//
//   npx vite --port 5199 --host 127.0.0.1
//   node tests/play.mjs <path to a playwright package> <folder for screenshots>
import assert from "node:assert/strict";
import { globSync } from "node:fs";
import { createRequire } from "node:module";

const [, , playwright, out] = process.argv;
const { chromium } = createRequire(import.meta.url)(playwright);
// The headless shell draws every tab; full Chrome slows background tabs to a frame a second.
const cache = `${process.env.HOME}/.cache/ms-playwright`;
const executablePath =
  globSync(`${cache}/chromium_headless_shell-*/*/*headless*shell`).pop() ??
  globSync(`${cache}/chromium-*/chrome-linux64/chrome`).pop();

const errors = [];
const outside = [];
const shot = (p, name) => p.screenshot({ path: `${out}/${name}.png` });
const button = (p, name) => p.getByRole("button", { name });
const sit = async (p, name) => {
  await p.getByLabel("Your name").fill(name);
  await button(p, "Sit down").click();
};

/** A fresh browser with JY, Mei, Ken and Ana around one table. */
async function party(before = async () => {}) {
  const browser = await chromium.launch({ executablePath });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2 });
  ctx.setDefaultTimeout(8000);
  await ctx.route(/firebaseio|firebasedatabase|googleapis\.com\/(?!css)/, (r) => {
    outside.push(r.request().url());
    return r.abort();
  });
  const open = async (url) => {
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await p.goto(url, { waitUntil: "domcontentloaded" });
    return p;
  };
  const jy = await open("http://127.0.0.1:5199/rooms");
  await button(jy, "Open a table").waitFor();
  await before(jy, "lobby");
  await button(jy, "Open a table").click();
  await jy.waitForURL(/#[A-Z]{4}/);
  await sit(jy, "JY");
  await button(jy, "Share link").waitFor();
  await before(jy, "alone");
  const rest = await Promise.all(["Mei", "Ken", "Ana"].map(() => open(jy.url())));
  for (const [i, name] of ["Mei", "Ken", "Ana"].entries()) {
    await sit(rest[i], name);
    await jy.getByText(name, { exact: true }).first().waitFor();
  }
  const table = () =>
    rest[0].evaluate(() => JSON.parse(Object.entries(localStorage).find(([k]) => k.startsWith("table:"))[1]));
  return { jy, mei: rest[0], ken: rest[1], ana: rest[2], table, browser };
}

async function dice() {
  const { jy, mei, ana, table, browser } = await party((p, name) => shot(p, name === "lobby" ? "01-lobby" : "02-alone"));
  await button(jy, "Tap calls").click();
  await button(jy, "Roll").click();
  await jy.waitForTimeout(400);
  await shot(jy, "03-first-call");
  await button(jy, "Call").click();
  await mei.waitForTimeout(300);
  await shot(mei, "04-mei-turn");
  assert.ok(Object.values((await table()).dice.hands).every((h) => h.hash && !h.dice), "dice stay secret");
  await button(mei, "Call").click();
  await ana.waitForTimeout(200);
  await shot(ana, "05-ana-waits");
  await button(ana, "Open").click();
  await jy.waitForTimeout(500);
  await shot(jy, "06-reveal");
  assert.equal((await table()).dice.phase, "done");
  await browser.close();
}

async function king() {
  const { jy, mei, ken, ana, table, browser } = await party();
  await button(jy, "King Joker").click();
  await button(jy, "Be King").click();
  await button(mei, "Be Joker").click();
  await ken.waitForTimeout(200);
  await shot(ken, "07-king-bet");
  await button(ken, /Joker.*Bet/).click();
  await button(ana, /King.*Bet/).click();
  await button(jy, "Deal").click();
  const play = async (p, card) => {
    await p.locator(".tiles").getByRole("button", { name: card }).first().click();
    await button(p, "Play tile").click();
  };
  await play(jy, "Commoner");
  await play(mei, "Commoner");
  await jy.waitForTimeout(300);
  await play(mei, "Joker");
  await jy.waitForTimeout(200);
  await shot(jy, "08-king-play");
  await play(jy, "King");
  await jy.waitForTimeout(700);
  await shot(jy, "09-king-done");
  assert.equal((await table()).king.won, "joker");
  await browser.close();
}

// The phone that spins closes straight away; the result must still come.
async function roulette() {
  const { jy, mei, ken, ana, browser } = await party();
  await button(jy, "Roulette").click();
  await button(jy, /^Red/).click();
  await button(jy, /^Red/).click();
  await button(mei, /^Odd/).click();
  await button(ken, /^25/).click();
  await button(ana, /^1–18/).click();
  await jy.waitForTimeout(200);
  await shot(jy, "10-roulette-bet");
  await mei.clock.install();
  await button(jy, "Spin").click();
  await jy.waitForTimeout(200);
  await jy.close();
  await mei.waitForTimeout(2500);
  await shot(mei, "11-spin");
  // Everybody but Mei drops. Her phone alone must still finish the round.
  await Promise.all([ken.close(), ana.close()]);
  await mei.locator(".seat.away").nth(2).waitFor();
  await shot(mei, "17-only-mei");
  assert.equal(await button(mei, "Next spin").count(), 0);
  // Skip the rest of the 21.6 second spin.
  await mei.clock.fastForward(20_000);
  await button(mei, "Next spin").waitFor();
  await mei.waitForTimeout(200);
  await shot(mei, "12-result");

  await mei.setViewportSize({ width: 1280, height: 800 });
  await shot(mei, "13-desktop");
  await button(mei, "Dice").click();
  await shot(mei, "14-alone-again");
  await mei.setViewportSize({ width: 360, height: 600 });
  await mei.waitForTimeout(200);
  await shot(mei, "15-small");
  assert.equal(await mei.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  await browser.close();
}

/** No seat may cover a count, on a big phone or a small one. */
const countsAreClear = async (p) => {
  for (const [width, height] of [[390, 760], [360, 684]]) {
    await p.setViewportSize({ width, height });
    const covered = await p.evaluate(() => {
      const box = (el) => el.getBoundingClientRect();
      const felt = box(document.querySelector(".felt"));
      const list = box(document.querySelector(".center .hands"));
      if (list.bottom > felt.bottom || box(document.querySelector(".totals")).top < felt.top) return 99;
      const seats = [...document.querySelectorAll(".seat > *")].map(box).filter((b) => b.width);
      return [...document.querySelectorAll(".totals button > *")].filter((el) => {
        const a = box(el);
        return seats.some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom);
      }).length;
    });
    assert.equal(covered, 0, `${covered} counts covered at ${width}x${height}`);
  }
};

/** Eight players on a phone, calling out loud: the most crowded the table gets. */
async function full() {
  const { jy, mei, table, browser } = await party();
  await button(jy, "Roll").click();
  await mei.waitForTimeout(300);
  await button(mei, "Open").click();
  await jy.locator(".totals b", { hasText: /\d/ }).first().waitFor();
  await countsAreClear(jy);
  await shot(jy, "19-four-small");
  for (const name of ["Ben", "Lin", "Zoe", "Wei"]) {
    const p = await mei.context().newPage();
    await p.goto(jy.url(), { waitUntil: "domcontentloaded" });
    await sit(p, name);
    await jy.getByText(name, { exact: true }).first().waitFor();
  }
  await button(jy, "Roll").click();
  await mei.waitForTimeout(300);
  assert.equal(await button(jy, "Call").count(), 0);
  await shot(jy, "18-spoken-roll");
  await button(mei, "Open").click();
  await jy.waitForTimeout(700);
  assert.equal((await table()).dice.phase, "done");
  await button(jy, /I lost/).click();
  await jy.getByRole("button", { name: /die showing 4/ }).click();
  await jy.waitForTimeout(200);
  await countsAreClear(jy);
  await shot(jy, "16-eight");
  await browser.close();
}

const timed = async (play) => {
  const start = performance.now();
  await play();
  console.log(`${play.name}: ${((performance.now() - start) / 1000).toFixed(1)}s`);
};
await Promise.all([dice, king, roulette, full].map(timed));
assert.deepEqual(outside, []);
assert.deepEqual(errors, []);
console.log("all three games played");
