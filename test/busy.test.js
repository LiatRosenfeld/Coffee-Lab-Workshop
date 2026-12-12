// Busy-server checks: node test/busy.test.js
// 1. Setup changes (open a round, teams per group) reach phones at once, even though setup tabs are cached.
// 2. When Google answers with an error page, drops the connection or says it is busy, the phone tries again
//    by itself and the save is not lost.
const http = require('http');
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { load } = require('./gas-mock');

const fails = [];
const ok = (cond, msg) => { if (!cond) fails.push(msg); };

(async () => {
  const { ctx: g } = load();
  g.setupWorkshop();
  const KEY = g.readConfig_().instructorKey;

  // 1. Cache is cleared by instructor actions and by edits in the Sheet.
  g.getStatus(); // fills the cache
  g.instructorSetRound(KEY, 3, 'open', false);
  ok(g.getStatus().rounds.find((r) => r.round === 3).open === false, 'closing a round did not reach getStatus at once');
  g.instructorSetRound(KEY, 3, 'open', true);
  ok(g.getStatus().rounds.find((r) => r.round === 3).open === true, 'opening a round did not reach getStatus at once');
  g.instructorSetTeamCounts(KEY, { A: 5, B: 4, C: 4, D: 4 });
  let joined = true; try { g.join('A5', 'Maya'); } catch (e) { joined = false; }
  ok(joined, 'a new team (A5) could not join right after Save teams');
  g.instructorSetTeamCounts(KEY, { A: 4, B: 4, C: 4, D: 4 });
  const cfg = g.SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Config');
  const rowIdx = cfg._rows.findIndex((r) => String(r[0]).toLowerCase() === 'saving open');
  cfg._rows[rowIdx][1] = false; g.onEdit();
  ok(g.getStatus().savingOpen === false, 'an edit in the Sheet (Saving open) did not reach phones at once');
  cfg._rows[rowIdx][1] = true; g.onEdit();
  g.instructorSetRound(KEY, 1, 'open', true);
  g.instructorSetRound(KEY, 1, 'revealed', true);
  ok(g.getStatus().rankings[1], 'Reveal did not reach getStatus at once');
  g.instructorSetRound(KEY, 1, 'revealed', false);
  ok(!g.getStatus().rankings[1], 'Hide did not reach getStatus at once');

  // A status check that read the Sheet just before Reveal must not keep the old answer afterwards.
  g.forget_(['rounds']); // the next check reads the Sheet
  g.cached_('rounds', 60, () => { const old = g.readRoundsSheet_(); g.instructorSetRound(KEY, 2, 'revealed', true); return old; });
  ok(g.getStatus().rounds.find((r) => r.round === 2).revealed === true, 'a status check racing with Reveal kept the old "not revealed" answer');
  g.instructorSetRound(KEY, 2, 'revealed', false);

  // Every save gets its own row, even if someone typed a row at the bottom of the tab in between.
  const tast = g.SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Tasting');
  const before = g.readTable_('Tasting').length;
  const sc = { Fragrance: 5, Acidity: 5, Flavor: 5, Body: 5, Aftertaste: 5, Balance: 5 };
  g.saveTasting('A1', 'Row One', 1, 'A', { scores: sc });
  tast.appendRow(['typed by hand']);
  g.saveTasting('A1', 'Row Two', 1, 'B', { scores: sc });
  g.saveTasting('A1', 'Row Three', 1, 'C', { scores: sc });
  const names = g.readTable_('Tasting').map((r) => r['Taster'] || r['Saved at']);
  ok(g.readTable_('Tasting').length === before + 4 && ['Row One', 'Row Two', 'Row Three'].every((n) => names.includes(n)) && names.includes('typed by hand'), 'saves overwrote each other or a typed row: ' + names.join(', '));

  // 2. A flaky server: the first try of every save fails (alternating error page, dropped connection, busy error).
  let n = 0;
  const server = http.createServer((req, res) => {
    let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      if (req.method === 'OPTIONS') return res.end();
      const fn = JSON.parse(body || '{}').fn;
      if (/^save/.test(fn) && n++ % 2 === 0) {
        const kind = (n >> 1) % 3;
        if (kind === 0) return res.end('<html><body>Google: Sorry, unable to open the file at this time.</body></html>');
        if (kind === 1) return req.socket.destroy();
        return res.end(JSON.stringify({ ok: false, error: 'Service invoked too many times in a short time. Try again later.' }));
      }
      res.end(g.doPost({ postData: { contents: body } }).text);
    });
  }).listen(0);
  const port = server.address().port;
  const html = fs.readFileSync(path.join(__dirname, '..', 'docs', 'index.html'), 'utf8').replace(/window\.API_URL = "[^"]*"/, `window.API_URL = "http://127.0.0.1:${port}/"`);
  const file = path.join(__dirname, 'shots', 'busy-index.html');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);

  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('file://' + file);
  await page.waitForSelector('#start, #jName');
  if (await page.$('#start')) await page.click('#start');
  await page.fill('#jName', 'Busy Tester'); await page.fill('#jTeam', 'B2'); await page.click('#jGo');
  await page.waitForSelector('[data-round="1"]');
  await page.click('[data-round="1"]');
  await page.click('[data-tile="taste"]');
  for (const grp of ['B', 'A', 'C', 'D']) {
    await page.waitForSelector(`[data-cup="${grp}"]`, { timeout: 15000 });
    await page.click(`[data-cup="${grp}"]`);
    await page.waitForSelector('#tSave');
    for (const [i, c] of ['Fragrance', 'Acidity', 'Flavor', 'Body', 'Aftertaste', 'Balance'].entries()) {
      const b = await page.$(`.scale button[data-c="${c}"][data-n="${4 + (i % 3)}"]`);
      await b.evaluate((x) => x.click());
    }
    await page.evaluate((g2) => document.querySelector(`[data-cupteam="${g2}1"]`).click(), grp);
    await page.evaluate(() => document.querySelector('#tSave').click());
    await page.waitForFunction((g2) => new RegExp('Saved ' + (g2 === 'B' ? 'your group' : 'group ' + g2)).test(document.querySelector('#toast').textContent), grp, { timeout: 20000 });
  }
  const st = g.getMyState('B2', 'Busy Tester');
  ok(Object.keys(st.tastings).length === 4, `only ${Object.keys(st.tastings).length} of 4 cards saved through a flaky connection`);
  ok(!errors.length, 'page errors: ' + errors.join(' | '));
  await browser.close(); server.close();

  if (fails.length) { console.log('FAIL\n  ' + fails.join('\n  ')); process.exit(1); }
  console.log('Busy-server checks passed: setup changes reach phones at once, and saves survive error pages, dropped connections and "too busy" answers.');
})().catch((e) => { console.error(e); process.exit(1); });
