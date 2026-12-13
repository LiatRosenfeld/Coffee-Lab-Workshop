// Run: node test/rounds.test.js  (needs Playwright; screenshots go to test/shots/)
// The instructor picks which rounds a workshop runs; phones show only those, numbered 1, 2, 3… in order.
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const { chromium } = require('playwright');
const { load } = require('./gas-mock');

(async () => {
  const { ctx: g } = load();
  g.setupWorkshop();
  const key = g.readConfig_().instructorKey;
  const out = path.join(__dirname, 'shots');
  fs.mkdirSync(out, { recursive: true });
  const scale = Number(process.env.SHOT_SCALE || 1);
  const browser = await chromium.launch();
  const errors = [];
  const bridge = async (page) => {
    page.on('pageerror', (e) => errors.push(e.message));
    await page.exposeFunction('__server', (fn, args) => { const r = g[fn](...(fn.startsWith('instructor') ? [key].concat(args.slice(1)) : args)); return JSON.parse(JSON.stringify(r === undefined ? null : r)); });
    await page.addInitScript(() => { window.__mock = new Proxy({}, { get: (_, fn) => (...a) => window.__server(fn, a) }); });
  };

  const ins = await browser.newPage({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: scale });
  await bridge(ins);
  await ins.goto('file://' + path.join(__dirname, '..', 'src', 'Instructor.html'));
  await ins.waitForSelector('#roundsForm');
  const form = ins.locator('#roundsForm');
  assert.strictEqual(await ins.locator('input[data-use]').count(), 5, 'all 5 rounds listed');
  assert.strictEqual(await ins.locator('input[data-use]:checked').count(), 5, 'all in use at first');
  await form.screenshot({ path: path.join(out, 'rounds-1-all.png') });

  // None ticked: refused.
  for (const n of [1, 2, 3, 4, 5]) await ins.uncheck(`input[data-use="${n}"]`);
  await ins.click('#roundsForm button[type="submit"]');
  assert.match(await ins.textContent('#roundsMsg'), /at least one round/);

  // Run rounds 1, 2 and 5 (AeroPress) only.
  for (const n of [1, 2, 5]) await ins.check(`input[data-use="${n}"]`);
  await ins.click('#roundsForm button[type="submit"]');
  await ins.waitForFunction(() => /shows as Round 3/.test(document.querySelector('#roundsForm').innerText));
  assert.strictEqual(g.getWorkshop().rounds.map((r) => r.round).join(), '1,2,5');
  const roundsCard = await ins.locator('.rounds').innerText();
  assert.ok(/Round 3: AeroPress filters/.test(roundsCard) && !/Roast level/.test(roundsCard), 'rounds card shows only the chosen rounds, renumbered');
  await form.screenshot({ path: path.join(out, 'rounds-2-chosen.png') });

  // A phone sees 3 rounds; the AeroPress one is "Round 3 of 3".
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: scale === 1 ? 1 : 2, isMobile: true, hasTouch: true });
  const ph = await ctx.newPage();
  await bridge(ph);
  await ph.goto('file://' + path.join(__dirname, '..', 'src', 'Index.html') + '?team=A1');
  await ph.waitForSelector('#start');
  await ph.click('#start');
  await ph.fill('#jName', 'Maya');
  await ph.click('#jGo');
  await ph.waitForSelector('[data-round="5"]');
  assert.strictEqual(await ph.locator('[data-round]').count(), 3, 'phone lists 3 rounds');
  assert.ok(!(await ph.locator('[data-round="3"]').count()), 'round 3 hidden');
  assert.strictEqual((await ph.textContent('[data-round="5"] .num')).trim(), '3', 'AeroPress round numbered 3');
  await ph.screenshot({ path: path.join(out, 'rounds-3-phone.png') });
  await ph.click('[data-round="5"]');
  await ph.waitForSelector('#tiles [data-tile="brew"]');
  assert.match(await ph.textContent('.nav'), /Round 3 of 3/);
  await ph.screenshot({ path: path.join(out, 'rounds-4-phone-round.png') });

  await browser.close();
  if (errors.length) { console.error('Page errors:', errors); process.exit(1); }
  console.log('Rounds-in-use checks passed. Screenshots in test/shots/rounds-*.png');
})().catch((e) => { console.error(e); process.exit(1); });
