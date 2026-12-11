// Run: node test/newworkshop.test.js  (needs Playwright; screenshots go to test/shots/)
// Walks the instructor page's "Start a new workshop" button: ask, cancel, ask again, confirm, done.
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const { chromium } = require('playwright');
const { load } = require('./gas-mock');

(async () => {
  const { ctx: g, sheets, created } = load();
  g.setupWorkshop();
  ['A1', 'B1', 'C1', 'D1'].forEach((t) => {
    g.saveMeasurement(t, 'Sam ' + t, 1, { tds: 1.35, mass: 205 });
    ['A', 'B', 'C', 'D'].forEach((grp) => g.saveTasting(t, 'Sam ' + t, 1, grp, { tds: 1.3, scores: { Fragrance: 6, Acidity: 6, Flavor: 6, Body: 6, Aftertaste: 6, Balance: 6 } }));
  });
  const key = g.readConfig_().instructorKey;
  g.instructorSetRound(key, 1, 'revealed', true);
  const out = path.join(__dirname, 'shots');
  fs.mkdirSync(out, { recursive: true });
  const scale = Number(process.env.SHOT_SCALE || 1);
  const browser = await chromium.launch();
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: scale });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.exposeFunction('__server', (fn, args) => JSON.parse(JSON.stringify(g[fn](...(fn.startsWith('instructor') ? [key].concat(args.slice(1)) : args)))));
  await page.addInitScript(() => { window.__mock = new Proxy({}, { get: (_, fn) => (...a) => window.__server(fn, a) }); });
  // A phone that joined before the reset (one more as an old phone that joined before workshop ids existed).
  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const ph = await phoneCtx.newPage();
  ph.on('pageerror', (e) => errors.push(e.message));
  await ph.exposeFunction('__server', (fn, args) => { const r = g[fn](...args); return JSON.parse(JSON.stringify(r === undefined ? null : r)); });
  await ph.addInitScript(() => { window.__mock = new Proxy({}, { get: (_, fn) => (...a) => window.__server(fn, a) }); });
  const site = 'file://' + path.join(__dirname, '..', 'src', 'Index.html');
  await ph.goto(site + '?team=A1');
  await ph.waitForSelector('#start');
  await ph.click('#start');
  await ph.fill('#jName', 'Maya');
  await ph.click('#jGo');
  await ph.waitForSelector('#openNow');
  await ph.goto(site + '?team=A1');
  await ph.waitForSelector('#openNow');  // same workshop: a joined phone skips the welcome screen
  await page.goto('file://' + path.join(__dirname, '..', 'src', 'Instructor.html'));
  await page.waitForSelector('#newWs');
  const card = page.locator('#newWs');
  assert.match(await card.innerText(), /holds 24 saved entries/);
  await card.scrollIntoViewIfNeeded();
  await card.screenshot({ path: path.join(out, 'new-1-button.png') });
  await page.click('[data-new="ask"]');
  assert.match(await card.innerText(), /A copy of all 24 saved entries/);
  await card.screenshot({ path: path.join(out, 'new-2-confirm.png') });
  await page.click('[data-new="cancel"]');
  assert.strictEqual(await page.locator('[data-new="go"]').count(), 0, 'cancel closes the box');
  assert.strictEqual(sheets.Tasting.getLastRow(), 17, 'cancel wipes nothing');
  await page.click('[data-new="ask"]');
  await page.click('[data-new="go"]');
  await page.waitForSelector('.done');
  assert.match(await card.innerText(), /old results \(24 entries\) are saved in/);
  assert.match(await card.innerText(), /holds 0 saved entries/);
  assert.strictEqual(created.length, 1);
  assert.strictEqual(sheets.Tasting.getLastRow(), 1);
  assert.match(await page.locator('.round').nth(0).innerText(), /Open/);
  assert.match(await page.locator('.round').nth(1).innerText(), /Closed/);
  await card.screenshot({ path: path.join(out, 'new-3-done.png') });
  // After the reset the joined phone shows the welcome screen again, team still taken from its card.
  await ph.goto(site + '?team=A1');
  await ph.waitForSelector('#start');
  await ph.click('#start');
  await ph.waitForSelector('#jName');
  assert.strictEqual(await ph.inputValue('#jName'), 'Maya', 'name is offered again');
  assert.match(await ph.locator('.welcome, main').first().innerText(), /A1/);
  await ph.evaluate(() => localStorage.setItem('coffeelab:me', JSON.stringify({ name: 'Old', team: 'B1', group: 'B' })));
  await ph.goto(site);
  await ph.waitForSelector('#start');  // an old join with no workshop id is forgotten too
  await browser.close();
  if (errors.length) throw new Error('Page errors: ' + errors.join(' | '));
  console.log('New workshop button passed. Screenshots in test/shots/new-*.png');
})().catch((e) => { console.error(e); process.exit(1); });
