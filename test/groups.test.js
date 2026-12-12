// Run: node test/groups.test.js  (needs Playwright; screenshots go to test/shots/)
// Teams per group on the instructor page: whole numbers 0 to 10, and 0 removes the group from the phones.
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
  await ins.waitForSelector('#teamsForm');
  const form = ins.locator('#teamsForm');

  // Not a whole number from 0 to 10: refused on the page, nothing changes.
  for (const bad of ['11', '2.5', '-1']) {
    await ins.fill('input[data-g="A"]', bad);
    await ins.click('#teamsForm button[type="submit"]');
    assert.match(await ins.textContent('#teamsMsg'), /whole number from 0 to 10 for group A/, 'refuses ' + bad);
  }
  assert.strictEqual(Object.values(g.readTeams_()).filter((x) => x === 'A').length, 4, 'teams unchanged');
  await form.screenshot({ path: path.join(out, 'groups-1-refused.png') });

  // Group C set to 0: removed.
  await ins.fill('input[data-g="A"]', '3');
  await ins.fill('input[data-g="C"]', '0');
  await ins.click('#teamsForm button[type="submit"]');
  await ins.waitForSelector('.removed');
  assert.match(await form.innerText(), /Group C[\s\S]*Removed/);
  assert.ok(!(await ins.locator('.rounds').innerText()).includes('Group C'), 'C left out of the live rankings');
  await form.screenshot({ path: path.join(out, 'groups-2-removed.png') });

  // A phone joins: only groups A, B and D are tasted.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: scale === 1 ? 1 : 2, isMobile: true, hasTouch: true });
  const ph = await ctx.newPage();
  await bridge(ph);
  await ph.goto('file://' + path.join(__dirname, '..', 'src', 'Index.html') + '?team=A1');
  await ph.waitForSelector('#start');
  await ph.click('#start');
  await ph.fill('#jName', 'Maya');
  await ph.click('#jGo');
  await ph.waitForSelector('#openNow');
  await ph.click('#openNow');
  await ph.click('[data-tile="taste"]');
  await ph.waitForSelector('[data-cup="B"]');
  assert.strictEqual(await ph.locator('[data-cup]').count(), 3, 'three cups');
  assert.strictEqual(await ph.locator('[data-cup="C"]').count(), 0, 'no cup for group C');
  assert.match(await ph.textContent('#shead'), /Taste 3 cups/);
  await ph.waitForTimeout(400);
  await ph.screenshot({ path: path.join(out, 'groups-3-phone-3-cups.png') });

  await browser.close();
  if (errors.length) throw new Error('Page errors: ' + errors.join(' | '));
  console.log('Teams-per-group checks passed. Screenshots in test/shots/groups-*.png');
})().catch((e) => { console.error(e); process.exit(1); });
