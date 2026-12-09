// Run: node test/ui.test.js  (needs Playwright; screenshots go to test/shots/)
// Two phones on team A2 (Maya records, Leo watches) walk every participant screen.
// On every screen it checks that nothing needs scrolling, on an iPhone 15 size and an iPhone SE size.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { load } = require('./gas-mock');

const SIZES = [{ name: 'iphone15', width: 390, height: 844 }, { name: 'iphoneSE', width: 375, height: 667 }];
// UI_SIZE=safari checks the smaller space Safari leaves with its address bar showing (iPhone SE).
if (process.env.UI_SIZE === 'safari') SIZES.splice(0, 2, { name: 'iphoneSE', width: 375, height: 548 });

(async () => {
  const { ctx: g } = load();
  g.setupWorkshop();
  ['B1', 'C1', 'D1'].forEach((t) => {
    g.saveMeasurement(t, 'Sam ' + t, 2, { tds: 1.35, mass: 205 });
    ['A', 'B', 'C', 'D'].forEach((grp, i) => g.saveTasting(t, 'Sam ' + t, 2, grp, { tds: 1.3, scores: { Fragrance: 5 + i, Acidity: 6, Flavor: 5 + i, Body: 6, Aftertaste: 5, Balance: 6 + (i % 2) } }));
  });

  const out = path.join(__dirname, 'shots');
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const errors = [];
  const overflow = [];
  const html = (f) => 'file://' + path.join(__dirname, '..', 'src', f);

  async function phone(size, scale = 2) {
    const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: scale, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.exposeFunction('__server', (fn, args) => {
      const res = g[fn](...args);
      return JSON.parse(JSON.stringify(res === undefined ? null : res));
    });
    await page.addInitScript(() => { window.__mock = new Proxy({}, { get: (_, fn) => (...a) => window.__server(fn, a) }); });
    return page;
  }

  // Fails if the page or the visible pager page would need scrolling.
  async function check(page, label, size) {
    await page.waitForTimeout(450);
    const r = await page.evaluate(() => {
      const doc = document.documentElement;
      const pg = Array.from(document.querySelectorAll('.page')).find((p) => p.getAttribute('aria-hidden') !== 'true' && p.offsetParent);
      return { doc: doc.scrollHeight - window.innerHeight, page: pg ? pg.scrollHeight - pg.clientHeight : 0 };
    });
    if (r.doc > 1 || r.page > 1) overflow.push(`${size.name} ${label}: page ${r.page}px, doc ${r.doc}px too tall`);
  }
  async function shot(page, label, size) {
    await check(page, label, size);
    await page.waitForFunction(() => !document.querySelector('.banner.show'), null, { timeout: 5000 });
    await page.screenshot({ path: path.join(out, `${size.name}-${label}.png`) });
  }
  const next = (page) => page.click('[data-pn]');

  for (const size of SIZES) {
    const team = size.name === 'iphone15' ? 'A2' : 'A3';
    const maya = await phone(size);
    await maya.goto(html('Index.html'));
    await maya.waitForSelector('#start');
    await shot(maya, '00-welcome', size);
    await maya.click('#start');
    await maya.waitForSelector('#jName');
    await shot(maya, '01-join', size);
    await maya.fill('#jName', 'Maya');
    await maya.fill('#jTeam', team.toLowerCase());
    await maya.click('#jGo');
    await maya.waitForSelector('[data-round="2"]');
    await shot(maya, '02-rounds', size);

    // A phone that still holds an old draft where brew time became a date shows it as minutes.
    if (size.name === 'iphoneSE') await maya.evaluate((t) => localStorage.setItem('coffeelab:m:' + t + ':2', JSON.stringify({ tds: '', mass: '', brewTime: 'Sat Dec 30 1899 03:30:00 GMT-0752 (Pacific Standard Time)', waterTemp: '94' })), team);
    // Brew pages
    await maya.click('[data-round="2"]');
    await maya.waitForSelector('.hero');
    await shot(maya, '03-brew-setting', size);
    await next(maya);
    await maya.click('#tGo');
    await maya.waitForTimeout(1200);
    await shot(maya, '04-brew-recipe', size);
    await next(maya);
    await maya.waitForSelector('#claim');
    await shot(maya, '05-brew-who-records', size);

    // Leo joins the same team and opens the same page before anyone records.
    const leo = await phone(size);
    await leo.goto(html('Index.html'));
    await leo.click('#start');
    await leo.waitForSelector('#jName');
    // Leo first types Maya's name: the app asks whether he is a different person.
    await leo.fill('#jName', 'Maya');
    await leo.fill('#jTeam', team);
    await leo.click('#jGo');
    await leo.waitForSelector('#jTaken:not(.hide)');
    if (size.name === 'iphone15') await shot(leo, '01b-join-name-taken', size);
    await leo.click('#jOther');
    await leo.fill('#jName', 'Leo');
    await leo.fill('#jTeam', team);
    await leo.click('#jGo');
    await leo.waitForSelector('[data-round="2"]');
    await leo.click('[data-round="2"]');
    await leo.waitForSelector('.hero');
    await next(leo); await next(leo);
    await leo.waitForSelector('#claim');
    // Leo says someone else records; his phone waits, then follows Maya live.
    await leo.click('#other');
    await leo.waitForSelector('#mine');
    if (size.name === 'iphone15') await shot(leo, '05b-brew-teammate-waiting', size);

    await maya.click('#claim');
    await maya.waitForSelector('#mTds');
    const bt = await maya.inputValue('#mTime');
    if (bt !== (size.name === 'iphoneSE' ? '3.5' : '1')) throw new Error('brew time not in minutes: ' + bt);
    const opts = await maya.$$eval('#mTime option[value]:not([value=""])', (o) => o.map((x) => x.value));
    if (opts[0] !== '0.5' || opts[opts.length - 1] !== '10' || opts.length !== 20) throw new Error('brew time choices wrong: ' + opts.join());
    await maya.selectOption('#mTime', '1');
    await maya.fill('#mTds', '0.95');
    await maya.fill('#mMass', '210');
    const peText = await maya.textContent('#mPe');
    if (!/12\.5%/.test(peText) || !/Under-extracted/.test(peText)) throw new Error('PE preview wrong: ' + peText);
    await shot(maya, '06-brew-recorder', size);

    // Leo's phone shows Maya's numbers live, read-only.
    await leo.waitForFunction(() => /Maya/.test(document.body.textContent) && /0\.95/.test(document.querySelector('#live').textContent), null, { timeout: 8000 });
    if (await leo.$('#mTds')) throw new Error('teammate should not get the form');
    if (!(await leo.textContent('#live')).includes('Live')) throw new Error('live tag missing');
    await shot(leo, '07-brew-teammate-live', size);

    await maya.click('#mSave');
    await maya.waitForSelector('[data-tg]');
    await leo.waitForSelector('#toTaste', { timeout: 8000 });
    await shot(leo, '08-brew-teammate-saved', size);
    // Leo can't save over Maya without taking over.
    let threw = false;
    try { g.saveMeasurement(team, 'Leo', 2, { tds: 1, mass: 200 }); } catch (e) { threw = /Maya is recording/.test(e.message); }
    if (!threw) throw new Error('teammate save should be refused');

    // Taste: own group first, own TDS prefilled.
    await shot(maya, '09-taste-1', size);
    for (const grp of ['A', 'B', 'C', 'D']) {
      // First page: that group's brew numbers, before scoring.
      await maya.waitForSelector('.page[aria-hidden="false"] #tBrew');
      if (grp === 'B') {
        await maya.waitForFunction(() => /1\.35/.test(document.querySelector('#tBrew').textContent) && /205/.test(document.querySelector('#tBrew').textContent));
        await shot(maya, '09b-taste-their-brew', size);
      }
      await next(maya); await maya.waitForTimeout(300);
      for (const [i, c] of ['Fragrance', 'Acidity', 'Flavor', 'Body', 'Aftertaste', 'Balance'].entries()) {
        await maya.click(`.page[aria-hidden="false"] .scale button[data-c="${c}"][data-n="${3 + ((i + grp.charCodeAt(0)) % 7)}"]`);
        if (grp === 'A' && i === 3) await shot(maya, '10-taste-2', size);
      }
      await maya.waitForSelector('.page[aria-hidden="false"] #tTds');
      if (grp === 'A') {
        const ownTds = await maya.inputValue('#tTds');
        if (ownTds !== '0.95') throw new Error('own TDS not prefilled: ' + ownTds);
      } else await maya.fill('#tTds', '1.3' + (grp.charCodeAt(0) % 10));
      await maya.fill('#tNotes', 'Notes for ' + grp);
      if (grp === 'A') await shot(maya, '11-taste-3', size);
      await maya.click('#tSave');
      await maya.waitForTimeout(350);
    }
    await maya.waitForSelector('#rText');
    await shot(maya, '12-results-mine', size);
    await next(maya);
    await maya.waitForFunction(() => /PE/.test(document.querySelector('#classM').textContent));
    if (!/2 teams|3 teams|1 team/.test(await maya.textContent('#classM'))) throw new Error('class measurements missing');
    await shot(maya, '12b-results-all-groups', size);
    await next(maya);
    await shot(maya, '13-results-ranking-hidden', size);
    await next(maya);
    await shot(maya, '14-results-reflect', size);

    // Instructor reveals; reopen the round to see it.
    g.instructorSetRound(g.readConfig_().instructorKey, 2, 'revealed', true);
    await maya.goto(html('Index.html'));
    await maya.waitForSelector('[data-round="2"]');
    await maya.click('[data-round="2"]');
    await maya.waitForSelector('#rText');
    await next(maya); await maya.waitForTimeout(200); await next(maya);
    await maya.waitForSelector('.bar i');
    await shot(maya, '15-results-ranking', size);
    g.instructorSetRound(g.readConfig_().instructorKey, 2, 'revealed', false);

    const st = g.getMyState(team, 'Maya');
    if (Object.keys(st.tastings).length !== 4 || !st.measurements[2]) throw new Error('saves missing');

    // Leo takes over recording (two taps).
    await leo.waitForSelector('#take');
    await leo.click('#take'); await leo.click('#take');
    await leo.waitForSelector('#mTds');
    if (g.getTeamBrew(team, 2).recorder !== 'Leo') throw new Error('take over failed');

    // Tab bar screens
    await maya.click('#backBtn');
    await maya.click('[data-tab="data"]');
    await shot(maya, '16-mydata', size);
    await next(maya);
    await shot(maya, '17-mydata-question', size);
    await maya.click('[data-tab="brewoff"]');
    await shot(maya, '18-brewoff-plan', size);
    for (let i = 1; i < 4; i++) { await next(maya); await shot(maya, `19-brewoff-${i + 1}`, size); }
    await maya.click('[data-tab="guide"]');
    for (let i = 0; i < 7; i++) { await shot(maya, `20-guide-${i + 1}`, size); if (i < 6) await next(maya); }
    await maya.context().close(); await leo.context().close();
  }

  // Instructor page and table cards still work.
  const ins = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  ins.on('pageerror', (e) => errors.push('instructor: ' + e.message));
  await ins.exposeFunction('__server', (fn, args) => JSON.parse(JSON.stringify(g[fn](...(fn.startsWith('instructor') ? [g.readConfig_().instructorKey].concat(args.slice(1)) : args)))));
  await ins.addInitScript(() => { window.__mock = new Proxy({}, { get: (_, fn) => (...a) => window.__server(fn, a) }); });
  await ins.goto(html('Instructor.html'));
  await ins.waitForSelector('.round');

  await browser.close();
  if (errors.length) throw new Error('Page errors: ' + errors.join(' | '));
  if (overflow.length) throw new Error('Screens that would scroll:\n' + overflow.join('\n'));
  console.log('UI flow passed on both phone sizes, no screen scrolls. Screenshots in test/shots/');
})().catch((e) => { console.error(e); process.exit(1); });
