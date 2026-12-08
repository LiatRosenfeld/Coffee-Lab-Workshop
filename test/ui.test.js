// Run: node test/ui.test.js  (needs Playwright; screenshots go to test/shots/)
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { load } = require('./gas-mock');

(async () => {
  const { ctx: g } = load();
  g.setupWorkshop();
  // Other teams' cards so the instructor page has data.
  ['B1', 'C1', 'D1'].forEach((t) => {
    g.saveMeasurement(t, 'Sam ' + t, 2, { tds: 1.35, mass: 205 });
    ['A', 'B', 'C', 'D'].forEach((grp, i) => g.saveTasting(t, 'Sam ' + t, 2, grp, { tds: 1.3, scores: { Fragrance: 5 + i, Acidity: 6, Flavor: 5 + i, Body: 6, Aftertaste: 5, Balance: 6 + (i % 2) } }));
  });

  const out = path.join(__dirname, 'shots');
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.exposeFunction('__server', (fn, args) => {
    const res = g[fn](...args);
    return JSON.parse(JSON.stringify(res === undefined ? null : res));
  });
  await page.addInitScript(() => { window.__mock = new Proxy({}, { get: (_, fn) => (...a) => window.__server(fn, a) }); });
  const html = (f) => 'file://' + path.join(__dirname, '..', 'src', f);

  await page.goto(html('Index.html'));
  await page.waitForSelector('#jName');
  await page.screenshot({ path: path.join(out, '1-join.png') });
  await page.fill('#jName', 'Maya');
  await page.fill('#jTeam', 'a2');
  await page.click('#jGo');
  await page.waitForSelector('[data-round="2"]');
  await page.screenshot({ path: path.join(out, '2-home.png'), fullPage: true });

  await page.click('[data-round="2"]');
  await page.waitForSelector('#mTds');
  await page.fill('#mTds', '0.95');
  await page.fill('#mMass', '210');
  const peText = await page.textContent('#mPe');
  if (!/12\.5% · under-extracted/.test(peText)) throw new Error('PE preview wrong: ' + peText);
  await page.click('#tGo');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(out, '3-brew.png'), fullPage: true });
  await page.click('#mSave');
  await page.waitForSelector('form[data-g="A"]');
  const ownTds = await page.inputValue('form[data-g="A"] input[name=tds]');
  if (ownTds !== '0.95') throw new Error('own TDS not prefilled: ' + ownTds);

  for (const grp of ['A', 'B', 'C', 'D']) {
    const f = `form[data-g="${grp}"]`;
    if (grp !== 'A') await page.fill(`${f} input[name=tds]`, '1.3' + grp.charCodeAt(0) % 10);
    for (const [i, c] of ['Fragrance', 'Acidity', 'Flavor', 'Body', 'Aftertaste', 'Balance'].entries()) {
      await page.click(`${f} .scale button[data-c="${c}"][data-n="${3 + ((i + grp.charCodeAt(0)) % 7)}"]`);
    }
    await page.fill(`${f} textarea[name=notes]`, 'Notes for ' + grp);
    if (grp === 'A') await page.screenshot({ path: path.join(out, '4-taste.png'), fullPage: true });
    await page.click(`${f} button[type=submit]`);
    await page.waitForTimeout(300);
  }
  await page.waitForSelector('#rForm');
  await page.screenshot({ path: path.join(out, '5-results-hidden.png'), fullPage: true });

  // Instructor reveals; the phone picks it up on its next poll.
  g.instructorSetRound(g.readConfig_().instructorKey, 2, 'revealed', true);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.click('.tab[data-tab="taste"]');
  await page.click('.tab[data-tab="results"]');
  await page.goto(html('Index.html'));
  await page.waitForSelector('[data-round="2"]');
  await page.click('[data-round="2"]');
  await page.click('.tab[data-tab="results"]');
  await page.waitForSelector('.rank');
  await page.screenshot({ path: path.join(out, '6-results-revealed.png'), fullPage: true });

  const st = g.getMyState('A2', 'Maya');
  if (Object.keys(st.tastings).length !== 4 || !st.measurements[2]) throw new Error('saves missing');

  await page.click('#backBtn');
  await page.click('[data-go="ref"]');
  await page.screenshot({ path: path.join(out, '7-reference.png'), fullPage: true });
  await page.click('#backBtn');
  await page.click('[data-go="brewoff"]');
  await page.screenshot({ path: path.join(out, '8-brewoff.png'), fullPage: true });

  const ins = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  ins.on('pageerror', (e) => errors.push('instructor: ' + e.message));
  // The page file holds a placeholder key; the real server swaps in the Config key. Do the same here.
  await ins.exposeFunction('__server', (fn, args) => JSON.parse(JSON.stringify(g[fn](...(fn.startsWith('instructor') ? [g.readConfig_().instructorKey].concat(args.slice(1)) : args)))));
  await ins.addInitScript(() => { window.__mock = new Proxy({}, { get: (_, fn) => (...a) => window.__server(fn, a) }); });
  await ins.goto(html('Instructor.html'));
  await ins.waitForSelector('.round');
  await ins.screenshot({ path: path.join(out, '9-instructor.png'), fullPage: true });
  // Change teams per group from the instructor page.
  await ins.fill('#teamsForm input[data-g="A"]', '3');
  await ins.fill('#teamsForm input[data-g="B"]', '2');
  await ins.click('#teamsForm button[type=submit]');
  await ins.waitForFunction(() => document.querySelector('#teamsForm input[data-g="B"]').value === '2' && !document.querySelector('#app .btn[disabled]'));
  if (g.getCardsData().teams.length !== 13) throw new Error('team counts not saved: ' + g.getCardsData().teams.length);

  // Printable cards follow the team list.
  const cardsPage = await browser.newPage({ viewport: { width: 900, height: 1200 } });
  cardsPage.on('pageerror', (e) => errors.push('cards: ' + e.message));
  await cardsPage.route('https://cdnjs.cloudflare.com/**', (r) => r.fulfill({ path: require.resolve('/tmp/qrnode/node_modules/qrcode-generator/qrcode.js'), contentType: 'text/javascript' }));
  await cardsPage.exposeFunction('__server', (fn, args) => JSON.parse(JSON.stringify(g[fn](...args))));
  await cardsPage.addInitScript(() => { window.__mock = new Proxy({}, { get: (_, fn) => (...a) => window.__server(fn, a) }); });
  await cardsPage.goto(html('Cards.html'));
  await cardsPage.waitForSelector('.card svg');
  const n = await cardsPage.locator('.card').count();
  if (n !== 13) throw new Error('expected 13 cards, got ' + n);
  await cardsPage.screenshot({ path: path.join(out, '10-cards.png') });
  await cardsPage.pdf({ path: path.join(out, 'cards.pdf'), format: 'Letter', printBackground: true, preferCSSPageSize: true });

  await browser.close();
  if (errors.length) throw new Error('Page errors: ' + errors.join(' | '));
  console.log('UI flow passed. Screenshots in test/shots/');
})().catch((e) => { console.error(e); process.exit(1); });
