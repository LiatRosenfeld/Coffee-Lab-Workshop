// Number checks: run with  node test/checks.test.js
// Impossible numbers (typos) are blocked with a clear message; unusual ones need a second tap ("Save anyway").
// Screenshots of the messages go to test/shots/checks-*.png (iPhone SE in Safari, the tightest screen).
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { load } = require('./gas-mock');

const CATS = ['Fragrance', 'Acidity', 'Flavor', 'Body', 'Aftertaste', 'Balance'];
const SE = { width: 375, height: 548 };
const results = [];
const out = path.join(__dirname, 'shots');
fs.mkdirSync(out, { recursive: true });

(async () => {
  const { ctx: g, sheets } = load();
  g.setupWorkshop();
  const KEY = g.readConfig_().instructorKey;
  [1, 2, 3, 4].forEach((n) => g.instructorSetRound(KEY, n, 'open', true));
  const rows = (tab) => sheets[tab].getLastRow();

  const browser = await chromium.launch();
  const errors = [];
  const c = await browser.newContext({ viewport: SE, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.exposeFunction('__server', (fn, args) => JSON.parse(JSON.stringify(g[fn](...args) ?? null)));
  await p.addInitScript(() => { window.__mock = new Proxy({}, { get: (_, fn) => (...a) => window.__server(fn, a) }); });
  await p.goto('file://' + path.join(__dirname, '..', 'src', 'Index.html'));
  await p.click('#start');
  await p.fill('#jName', 'Maya'); await p.fill('#jTeam', 'B2'); await p.click('#jGo');
  await p.waitForSelector('[data-round="1"]');

  const next = () => p.click('[data-pn]');
  const toast = async () => { await p.waitForSelector('#toast.show', { timeout: 4000 }); const t = await p.$eval('#toast', (x) => x.textContent); await p.evaluate(() => document.getElementById('toast').classList.remove('show')); return t; };
  const fits = () => p.evaluate(() => { const pg = Array.from(document.querySelectorAll('.page')).find((x) => x.getAttribute('aria-hidden') !== 'true'); return !pg || pg.scrollHeight <= pg.clientHeight + 1; });
  async function check(name, fn) {
    try { const why = await fn(); if (why) throw new Error(why); results.push({ ok: true, name }); }
    catch (e) { results.push({ ok: false, name, why: e.message.split('\n')[0] }); await p.screenshot({ path: path.join(out, 'checks-fail-' + results.length + '.png') }); }
  }

  // Brew form, round 2 (group B brews 4 minutes, 16 g / 240 g water, 94 °C).
  await p.click('[data-round="2"]'); await p.click('[data-rt="brew"]');
  await next(); await p.waitForTimeout(150); await next();
  await p.waitForSelector('#claim'); await p.click('#claim'); await p.waitForSelector('#mTds');
  const before = rows('Measurements');

  await check('TDS typed as 13 is blocked, and the message suggests 1.3%', async () => {
    await p.fill('#mTds', '13'); await p.fill('#mMass', '205'); await p.click('#mSave');
    const t = await toast();
    if (!/1\.3%/.test(t)) return 'message was: ' + t;
    if (rows('Measurements') !== before) return 'it was saved';
    const line = await p.$eval('#mMsg', (x) => x.textContent);
    if (!/too high/.test(line)) return 'no message under the form: ' + line;
    if (!(await fits())) return 'the form needs scrolling with the message showing';
    await p.screenshot({ path: path.join(out, 'checks-tds-blocked.png') });
  });

  await check('Brew mass above the water (cup not tared, 390 g) is blocked', async () => {
    await p.fill('#mTds', '1.3'); await p.fill('#mMass', '390'); await p.click('#mSave');
    const t = await toast();
    if (!/240 g of water/.test(t)) return 'message was: ' + t;
    if (rows('Measurements') !== before) return 'it was saved';
  });

  await check('Water temperature 9.4 is blocked', async () => {
    await p.fill('#mMass', '205'); await p.fill('#mTemp', '9.4'); await p.click('#mSave');
    const t = await toast();
    if (!/between 50 and 100/.test(t)) return 'message was: ' + t;
  });

  await check('Unusual brew time (8 min for a 4 min group) warns, and saves on the second tap', async () => {
    await p.fill('#mTemp', '94'); await p.selectOption('#mTime', '8');
    await p.click('#mSave');
    const t = await toast();
    if (!/4 min/.test(t)) return 'message was: ' + t;
    if (rows('Measurements') !== before) return 'saved on the first tap';
    const label = await p.$eval('#mSave', (x) => x.textContent);
    if (label !== 'Save anyway') return 'button says ' + label;
    await p.screenshot({ path: path.join(out, 'checks-time-warning.png') });
    if (!(await fits())) return 'the form needs scrolling with the warning showing';
    await p.click('#mSave');
    await p.waitForSelector('[data-tg]', { timeout: 5000 });
    if (rows('Measurements') !== before + 1) return 'second tap did not save';
  });

  await check('Normal numbers (1.35%, 208 g, 4 min, 94 °C) save on the first tap with no warning', async () => {
    await p.click('[data-rt="brew"]'); await next(); await p.waitForTimeout(150); await next();
    await p.waitForSelector('#mTds');
    await p.fill('#mTds', '1.35'); await p.fill('#mMass', '208'); await p.selectOption('#mTime', '4');
    const n = rows('Measurements');
    await p.click('#mSave');
    await p.waitForSelector('[data-tg]', { timeout: 5000 });
    if (rows('Measurements') !== n + 1) return 'not saved';
  });

  await check('Taster TDS typed as 0.013 is blocked; the scores are kept', async () => {
    await p.click('[data-tg="A"]');
    await next();
    for (const cat of CATS.slice(0, 3)) await p.click(`.scale button[data-c="${cat}"][data-n="6"]`);
    await p.waitForTimeout(400);
    for (const cat of CATS.slice(3)) await p.click(`.scale button[data-c="${cat}"][data-n="7"]`);
    await p.waitForTimeout(400);
    await p.waitForSelector('#tTds', { state: 'visible' });
    await p.fill('#tTds', '0.013');
    const n = rows('Tasting');
    await p.click('#tSave');
    const t = await toast();
    if (!/too low/.test(t)) return 'message was: ' + t;
    if (rows('Tasting') !== n) return 'it was saved';
    if (!(await fits())) return 'the notes page needs scrolling with the message showing';
    await p.screenshot({ path: path.join(out, 'checks-taster-tds.png') });
    await p.fill('#tTds', '1.3'); await p.click('#tSave');
    await p.waitForTimeout(400);
    if (rows('Tasting') !== n + 1) return 'fixed value did not save';
  });

  await check('The server also refuses impossible numbers', async () => {
    const bad = [() => g.saveMeasurement('B2', 'Maya', 1, { tds: 13, mass: 205 }), () => g.saveMeasurement('B2', 'Maya', 1, { tds: 1.3, mass: 2050 }), () => g.saveTasting('B2', 'Maya', 1, 'C', { tds: 0.01, scores: { Fragrance: 5, Acidity: 5, Flavor: 5, Body: 5, Aftertaste: 5, Balance: 5 } })];
    for (const f of bad) { let threw = false; try { f(); } catch (e) { threw = true; } if (!threw) return 'accepted ' + f.toString().slice(6, 80); }
  });

  await check('Brew-Off: a 160 g dose is blocked and the app jumps to the Recipe page', async () => {
    await p.click('[data-rt]'); // leave nothing pending
    await p.click('#backBtn'); await p.click('[data-tab="brewoff"]');
    await next(); await p.fill('input[data-k="Dose (g)"]', '160'); await p.fill('input[data-k="Water (g)"]', '240');
    await next(); await next();
    await p.click('#bSave');
    const t = await toast();
    if (!/Dose/.test(t)) return 'message was: ' + t;
    const pg = await p.evaluate(() => Array.from(document.querySelectorAll('.page')).findIndex((x) => x.getAttribute('aria-hidden') !== 'true'));
    if (pg !== 1) return 'stayed on page ' + pg;
    if (!(await fits())) return 'the Recipe page needs scrolling with the message showing';
    await p.waitForTimeout(700); await p.evaluate(() => document.getElementById('toast').classList.remove('show')); await p.waitForTimeout(400);
    await p.screenshot({ path: path.join(out, 'checks-brewoff-dose.png') });
  });

  if (errors.length) results.push({ ok: false, name: 'No page errors', why: errors[0] });
  await browser.close();
  console.log('\nNumber checks\n');
  results.forEach((r) => console.log((r.ok ? 'PASS  ' : 'FAIL  ') + r.name + (r.ok ? '' : '\n      → ' + r.why)));
  const ok = results.filter((r) => r.ok).length;
  console.log(`\n${ok} of ${results.length} checks passed.`);
  process.exit(ok === results.length ? 0 : 1);
})();
