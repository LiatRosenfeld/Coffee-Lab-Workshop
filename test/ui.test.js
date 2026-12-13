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
// UI_SIZE=360x560 checks one other phone size (see test/sizes.sh for the list of phones).
{ const m = /^(\d+)x(\d+)$/.exec(process.env.UI_SIZE || ''); if (m) SIZES.splice(0, 2, { name: 'p' + m[1] + 'x' + m[2], width: Number(m[1]), height: Number(m[2]) }); }

(async () => {
  const { ctx: g } = load();
  g.setupWorkshop();
  ['B1', 'C1', 'D1'].forEach((t) => {
    g.saveMeasurement(t, 'Sam ' + t, 2, { B1: { tds: 1.42, mass: 206, brewTime: 4, waterTemp: 94 }, C1: { tds: 1.58, mass: 201, brewTime: 8, waterTemp: 93 }, D1: { tds: 1.71, mass: 198, brewTime: 12, waterTemp: 94 } }[t]);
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
      const sb = document.querySelector('#sheet .sbody');
      return { doc: doc.scrollHeight - window.innerHeight, page: Math.max(pg ? pg.scrollHeight - pg.clientHeight : 0, sb ? sb.scrollHeight - sb.clientHeight : 0) };
    });
    if (r.doc > 1 || r.page > 1) overflow.push(`${size.name} ${label}: page ${r.page}px, doc ${r.doc}px too tall`);
  }
  async function shot(page, label, size) {
    await check(page, label, size);
    await page.waitForFunction(() => !document.querySelector('.banner.show'), null, { timeout: 5000 });
    await page.waitForTimeout(400);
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
    // Round dashboard: 4 tiles, and the team picks a recorder on it.
    await maya.click('[data-round="2"]');
    await maya.waitForSelector('#tiles [data-tile="brew"]');
    await maya.waitForSelector('#claim');
    await shot(maya, '03-dashboard', size);
    // Your setting card
    await maya.click('[data-tile="info"]');
    await maya.waitForSelector('#sheet .hero');
    await shot(maya, '04-card-setting', size);
    // The setting card of every round fits (long settings like "Medium (Encore 14–16)" must not be cut).
    for (const n of [1, 3, 4, 5]) {
      await maya.click('#sClose'); await maya.waitForSelector('#sheet', { state: 'detached' });
      await maya.click('#backBtn'); await maya.click(`[data-round="${n}"]`);
      await maya.waitForSelector('#tiles [data-tile="info"]'); await maya.click('[data-tile="info"]'); await maya.waitForSelector('#sheet .hero');
      const cut = await maya.evaluate(() => Array.from(document.querySelectorAll('#sheet .sbody *')).filter((e) => e.children.length === 0 && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
      if (cut.length) overflow.push(`${size.name} round ${n} setting card: text cut off: ${cut.join(' | ')}`);
      await shot(maya, `04r${n}-card-setting`, size);
      if (n === 4 || n === 5) { // round 4 Clever Dripper 4 min, round 5 AeroPress 3 min steep
        await maya.click('#sClose'); await maya.waitForSelector('#sheet', { state: 'detached' });
        await maya.click('[data-tile="brew"]'); await maya.waitForSelector('#tT');
        const tt = await maya.textContent('#tT');
        if (tt.trim() !== (n === 4 ? '4:00' : '3:00')) throw new Error('Round ' + n + ' timer wrong: ' + tt);
        await shot(maya, `05r${n}-card-brew`, size);
      }
    }
    await maya.click('#sClose'); await maya.waitForSelector('#sheet', { state: 'detached' });
    await maya.click('#backBtn'); await maya.click('[data-round="2"]'); await maya.waitForSelector('#tiles [data-tile="info"]');
    await maya.click('[data-tile="info"]'); await maya.waitForSelector('#sheet .hero');
    await maya.click('#sClose');
    await maya.waitForSelector('#sheet', { state: 'detached' });

    // Leo joins the same team and opens the same round before anyone records.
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
    await leo.waitForSelector('#claim');
    // Leo says someone else records; his phone waits, then follows Maya live.
    await leo.click('#other');
    await leo.waitForSelector('#mine');
    if (size.name === 'iphone15') await shot(leo, '03b-dashboard-teammate-waiting', size);

    // Brew card: recipe, demo video, timer. Maya claims recording from it.
    await maya.click('[data-tile="brew"]');
    await maya.waitForSelector('#tGo');
    if (!(await maya.$('#vOpen'))) throw new Error('brew video missing');
    await maya.click('#tGo');
    await maya.waitForTimeout(1200);
    await shot(maya, '05-card-brew', size);
    await maya.click('#vOpen');
    await maya.waitForSelector('.video iframe');
    if (!/YXO8x5Ey-JM/.test(await maya.getAttribute('.video iframe', 'src'))) throw new Error('round 2 should show the Clever Dripper video');
    await shot(maya, '05b-card-video', size);
    await maya.click('#vBack');
    await maya.waitForSelector('#claimB');
    await maya.click('#claimB');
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
    await shot(maya, '06-card-our-numbers', size);
    // With the phone keyboard open (about 45% of the screen), the field being typed in stays readable and in view.
    await maya.focus('#mMass');
    await maya.setViewportSize({ width: size.width, height: Math.round(size.height * 0.55) });
    await maya.waitForTimeout(500);
    const kb = await maya.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return { id: document.activeElement.id, bottom: r.bottom, h: r.height, vh: window.innerHeight }; });
    if (kb.id !== 'mMass' || kb.bottom > kb.vh || kb.h < 30) overflow.push(`${size.name} typing in Our numbers: field hidden or squashed ${JSON.stringify(kb)}`);
    await maya.screenshot({ path: path.join(out, `${size.name}-06k-our-numbers-typing.png`) });
    await maya.setViewportSize({ width: size.width, height: size.height });
    await maya.evaluate(() => document.activeElement.blur());
    await maya.waitForTimeout(300);

    // Leo's dashboard shows Maya's numbers live, read-only.
    await leo.waitForFunction(() => /Maya/.test(document.querySelector('#strip').textContent) && /0\.95/.test(document.querySelector('#strip').textContent), null, { timeout: 8000 });
    if (await leo.$('#mTds')) throw new Error('teammate should not get the form');
    if (!(await leo.textContent('#strip')).includes('Live')) throw new Error('live tag missing');
    await shot(leo, '07-dashboard-teammate-live', size);

    // Maya saves: the card closes, the Brew tile is done, and Taste is next. The checks ask for a second tap on unusual numbers.
    await maya.click('#mSave');
    if (await maya.$('#sheet #mSave')) { await maya.waitForTimeout(200); if (/anyway/i.test(await maya.textContent('#mSave'))) await maya.click('#mSave'); }
    await maya.waitForSelector('#sheet', { state: 'detached' });
    await maya.waitForSelector('[data-tile="taste"].ring');
    await leo.waitForFunction(() => /Saved/.test(document.querySelector('#strip').textContent), null, { timeout: 8000 });
    await shot(leo, '08-dashboard-teammate-saved', size);
    // Leo can't save over Maya without taking over.
    let threw = false;
    try { g.saveMeasurement(team, 'Leo', 2, { tds: 1, mass: 200 }); } catch (e) { threw = /Maya is recording/.test(e.message); }
    if (!threw) throw new Error('teammate save should be refused');

    // Taste: 4 cups, then one card per cup with all 6 scores.
    await shot(maya, '09-dashboard-taste-next', size);
    await maya.click('[data-tile="taste"]');
    await maya.waitForSelector('[data-cup="B"]');
    await maya.waitForFunction(() => /minute/.test(document.querySelector('[data-cup="B"]').textContent));
    await shot(maya, '10-card-cups', size);
    for (const grp of ['A', 'B', 'C', 'D']) {
      await maya.click(`[data-cup="${grp}"]`);
      await maya.waitForSelector('#sheet .scale');
      for (const [i, c] of ['Fragrance', 'Acidity', 'Flavor', 'Body', 'Aftertaste', 'Balance'].entries()) {
        await maya.click(`.scale button[data-c="${c}"][data-n="${3 + ((i + grp.charCodeAt(0)) % 7)}"]`);
      }
      // One cup per group at each station: pick which team made it (own team for your group).
      if (grp === 'B') {
        if (!/Pick the team/.test(await maya.textContent('#tSave'))) throw new Error('save should ask for the cup team first');
        await shot(maya, '11a-card-rate-pick-team', size);
      }
      await maya.click(`[data-cupteam="${grp === 'A' ? team : grp + '1'}"]`);
      if (grp === 'A') {
        await shot(maya, '11-card-rate', size);
        await maya.click('#tNotesOpen');
        await maya.waitForSelector('#tNotes');
        await maya.fill('#tNotes', 'Notes for ' + grp);
        await shot(maya, '11b-card-rate-notes', size);
        await maya.click('#tNotesDone');
        await maya.waitForSelector('#tSave');
        if (!/✓ Notes/.test(await maya.textContent('#tNotesOpen'))) throw new Error('notes button should show saved notes');
      }
      if (grp === 'B') {
        // Another group's cup shows that group's setting and brew numbers on the rating page.
        await maya.waitForFunction(() => /TDS[\s\S]*%/.test(document.querySelector('#rParams').textContent) && /Mass/.test(document.querySelector('#rParams').textContent));
        const pt = await maya.textContent('#rParams');
        if (!/Extraction time\s*4 min/.test(pt)) throw new Error('rating page should show group B setting: ' + pt);
        const box = await maya.evaluate(() => { const s = document.querySelector('#sheet').getBoundingClientRect(); return { top: s.top, h: s.height, vh: window.innerHeight }; });
        if (box.top > 1 || Math.abs(box.h - box.vh) > 1) throw new Error('rating page should fill the screen: ' + JSON.stringify(box));
        await shot(maya, '11c-card-rate-other-group', size);
      }
      if (grp === 'C') {
        // Going back without saving: the cup says it is not saved yet, and the scores are still there.
        await maya.click('#sClose');
        await maya.waitForSelector('[data-cup="C"] .cs.draft');
        await shot(maya, '11d-card-cups-unsaved', size);
        await maya.click('[data-cup="C"]');
        await maya.waitForSelector('#sheet .scale button.on');
      }
      await maya.click('#tSave');
      if (grp !== 'D') await maya.waitForSelector(`[data-cup="${grp}"] .cs.ok`);
    }
    await maya.waitForSelector('#sheet', { state: 'detached' });
    await shot(maya, '12-dashboard-all-tasted', size);
    const tA = g.getMyState(team, 'Maya').tastings['2:A'];
    if (!tA || String(tA.tds) !== '0.95' || tA.notes !== 'Notes for A') throw new Error('own group tasting should carry the team TDS and notes: ' + JSON.stringify(tA));

    // Results card before Reveal: ranking hidden, own ratings, every group's brew, reflection.
    await maya.click('[data-tile="results"]');
    await maya.waitForSelector('[data-sub="classdata"]');
    await shot(maya, '13-card-results-hidden', size);
    await maya.click('[data-sub="myscores"]');
    await maya.waitForSelector('#sheet .val');
    await shot(maya, '13b-card-my-ratings', size);
    await maya.click('#sClose');
    await maya.click('[data-sub="classdata"]');
    await maya.waitForFunction(() => /PE/.test(document.querySelector('#classM').textContent));
    if (!/2 teams|3 teams|1 team/.test(await maya.textContent('#classM'))) throw new Error('class measurements missing');
    await shot(maya, '13c-card-all-groups', size);
    await maya.click('#sClose');
    await maya.click('[data-sub="reflect"]');
    await maya.waitForSelector('#rText');
    await shot(maya, '14-card-reflect', size);
    await maya.click('#sClose');

    // Instructor reveals; the Results tile turns gold and shows the ranking.
    g.instructorSetRound(g.readConfig_().instructorKey, 2, 'revealed', true);
    await maya.goto(html('Index.html'));
    await maya.waitForSelector('[data-round="2"]');
    await maya.click('[data-round="2"]');
    await maya.waitForSelector('[data-tile="results"].gold');
    await maya.click('[data-tile="results"]');
    await maya.waitForSelector('.bar i');
    await shot(maya, '15-card-results-ranking', size);
    g.instructorSetRound(g.readConfig_().instructorKey, 2, 'revealed', false);

    const st = g.getMyState(team, 'Maya');
    if (Object.keys(st.tastings).length !== 4 || !st.measurements[2]) throw new Error('saves missing');

    // Leo takes over recording (two taps on the Brew card).
    await leo.click('[data-tile="brew"]');
    await leo.waitForSelector('#take');
    await leo.click('#take'); await leo.click('#take');
    await leo.waitForSelector('#mTds');
    if (g.getTeamBrew(team, 2).recorder !== 'Leo') throw new Error('take over failed');

    // Round 5 shows the AeroPress video.
    await maya.click('#sClose');
    await maya.click('#backBtn');
    await maya.click('[data-round="5"]');
    await maya.click('[data-tile="brew"]');
    await maya.click('#vOpen');
    await maya.waitForSelector('.video iframe');
    if (!/zVKsw1v1u_8/.test(await maya.getAttribute('.video iframe', 'src'))) throw new Error('round 5 should show the AeroPress video');
    await maya.click('#sClose'); await maya.click('#sClose');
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
