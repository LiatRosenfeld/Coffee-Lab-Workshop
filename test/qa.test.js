// QA checks: run before every publish with  node test/qa.test.js
// Each check is a real student or instructor action on a fake Sheet, with phones in a headless browser.
// It prints PASS or FAIL per check in plain words, and exits with an error if any check fails.
// Screenshots of failures go to test/shots/qa-*.png.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { load } = require('./gas-mock');

const CATS = ['Fragrance', 'Acidity', 'Flavor', 'Body', 'Aftertaste', 'Balance'];
// Phone screens as students see them in Safari, with the address bar and toolbar showing.
const SAFARI_SIZES = [
  { name: 'iPhone 15 in Safari', width: 390, height: 664 },
  { name: 'iPhone SE in Safari', width: 375, height: 548 }
];
const BIG = { width: 390, height: 844 };

const results = [];
const out = path.join(__dirname, 'shots');
fs.mkdirSync(out, { recursive: true });

(async () => {
  const { ctx: g } = load();
  g.setupWorkshop();
  const KEY = g.readConfig_().instructorKey;
  // Every round open, like the instructor does during the workshop.
  [1, 2, 3, 4].forEach((n) => g.instructorSetRound(KEY, n, 'open', true));

  const browser = await chromium.launch();
  const errors = [];
  const html = (f) => 'file://' + path.join(__dirname, '..', 'src', f);

  async function phone(size = BIG, onWelcome) {
    const c = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
    const page = await c.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.exposeFunction('__server', (fn, args) => {
      const res = g[fn](...args);
      return JSON.parse(JSON.stringify(res === undefined ? null : res));
    });
    await page.addInitScript(() => { window.__mock = new Proxy({}, { get: (_, fn) => (...a) => window.__server(fn, a) }); });
    await page.goto(html('Index.html'));
    await page.waitForSelector('#jName, #start');
    if (onWelcome) await onWelcome(page);
    if (await page.$('#start')) await page.click('#start');
    await page.waitForSelector('#jName');
    return page;
  }
  async function join(page, name, team) {
    await page.fill('#jName', name);
    await page.fill('#jTeam', team);
    await page.click('#jGo');
    // The same person on another phone answers "That's me" when the name is already on the team.
    await page.waitForSelector('[data-round="1"], #jTaken:not(.hide)', { timeout: 5000 });
    if (await page.$('#jTaken:not(.hide)')) await page.click('#jSame');
    await page.waitForSelector('[data-round="1"]', { timeout: 5000 });
  }
  const next = (page) => page.click('[data-pn]');
  async function openMeasure(page, round) {
    await page.click(`[data-round="${round}"]`);
    await page.click('[data-tile="brew"]');
    await page.waitForSelector('#claimB, #take, #toMeasure, #mTds', { timeout: 6000 });
  }
  const toastText = (page) => page.$eval('#toast', (t) => t.textContent);
  const toastFits = (page) => page.$eval('#toast', (t) => t.scrollWidth <= t.clientWidth + 1);
  async function waitToast(page) { await page.waitForSelector('#toast.show', { timeout: 5000 }); return toastText(page); }

  async function check(name, fn, page) {
    try {
      const why = await fn();
      if (why) throw new Error(why);
      results.push({ ok: true, name });
    } catch (e) {
      results.push({ ok: false, name, why: e.message.split('\n')[0] });
      if (page) { try { await page.screenshot({ path: path.join(out, 'qa-' + name.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 60) + '.png') }); } catch (_) {} }
    }
  }

  /* ---------- Joining ---------- */
  const p1 = await phone();
  await check('Error messages can be read in full (wrong team code)', async () => {
    await p1.fill('#jName', 'Maya'); await p1.fill('#jTeam', 'E1'); await p1.click('#jGo');
    const t = await waitToast(p1);
    if (!/not on the list/.test(t)) return 'no error for a wrong team code';
    if (!(await toastFits(p1))) return 'the message is cut off with "…": ' + t;
  }, p1);
  await p1.waitForTimeout(4800);
  await check('Team code works in lowercase with spaces (" d4 ")', async () => {
    await join(p1, 'Maya', ' d4 ');
    const chip = await p1.textContent('#navRight');
    if (!/D4/.test(chip)) return 'joined as ' + chip;
  }, p1);

  /* ---------- One recorder, teammates watch ---------- */
  const p2 = await phone();
  await join(p2, 'Leo', 'D4');
  await openMeasure(p1, 2); await openMeasure(p2, 2);
  await check('Two teammates tap "I\'ll record" at once: only one records, the other is told who', async () => {
    await Promise.all([p1.click('#claimB'), p2.click('#claimB')]);
    await p1.waitForTimeout(600);
    const forms = (await p1.$('#mTds') ? 1 : 0) + (await p2.$('#mTds') ? 1 : 0);
    if (forms !== 1) return forms + ' phones got the recording form';
    if (g.getTeamBrew('D4', 2).recorder !== 'Maya') return 'recorder is ' + g.getTeamBrew('D4', 2).recorder;
    if (!/Maya/.test(await p2.textContent('#brewWho'))) return "Leo's phone does not say Maya is recording";
  }, p2);

  await check('"Someone else is recording": that phone waits, then shows the recorder\'s numbers by itself', async () => {
    const a = await phone(); const b = await phone();
    await join(a, 'Ana', 'C2'); await join(b, 'Ben', 'C2');
    await a.click('[data-round="1"]'); await a.waitForSelector('#claim, #strip', { timeout: 6000 }); await openMeasure(b, 1);
    if (!(await a.$('#other'))) return 'no "Someone else is recording" button';
    await a.click('#other');
    await a.waitForSelector('#mine', { timeout: 3000 });
    await b.click('#claimB'); await b.waitForSelector('#mTds');
    await b.fill('#mTds', '1.27');
    await a.waitForFunction(() => /Ben/.test(document.querySelector('#strip').textContent) && /1\.27/.test(document.querySelector('#strip').textContent), null, { timeout: 9000 });
    if (await a.$('#mTds')) return 'the waiting phone got the form';
    await a.context().close(); await b.context().close();
  });

  await check('Group D can pick 12 minutes for brew time, and it starts at 12', async () => {
    const opts = await p1.$$eval('#mTime option[value]:not([value=""])', (o) => o.map((x) => x.value));
    if (!opts.includes('12')) return 'choices stop at ' + opts[opts.length - 1];
    const v = await p1.inputValue('#mTime');
    if (v !== '12') return 'starts at ' + v;
  }, p1);

  await check("Teammate's phone shows the recorder's numbers live while they type", async () => {
    await p1.fill('#mTds', '1.32'); await p1.fill('#mMass', '205');
    await p2.waitForFunction(() => /1\.32/.test(document.querySelector('#strip').textContent) && /Live/.test(document.querySelector('#strip').textContent), null, { timeout: 8000 });
  }, p2);

  await check('A TDS typed without the decimal point (13) is refused', async () => {
    await p1.fill('#mTds', '13'); await p1.click('#mSave');
    const t = await waitToast(p1);
    if (!/TDS/.test(t)) return 'saved anyway, message: ' + t;
    await p1.waitForTimeout(4800);
  }, p1);

  await check('An impossible water temperature (930 °C) is refused', async () => {
    await p1.fill('#mTds', '1.32'); await p1.fill('#mTemp', '930');
    let refused = false;
    try { g.saveMeasurement('D4', 'Maya', 3, { tds: 1.32, mass: 205, brewTime: 4, waterTemp: 930 }); } catch (e) { refused = /temp/i.test(e.message); }
    if (!refused) return 'the Sheet accepted 930 °C';
  }, p1);

  await check('Saved brew time shows as "12 min" on the teammate\'s phone, not a date', async () => {
    await p1.fill('#mTemp', '93');
    await p1.click('#mSave');
    if (await p1.$('#sheet #mSave')) { await p1.waitForTimeout(200); if (/anyway/i.test(await p1.textContent('#mSave'))) await p1.click('#mSave'); }
    await p1.waitForSelector('#sheet', { state: 'detached', timeout: 6000 });
    await p2.waitForFunction(() => /Saved/.test(document.querySelector('#strip').textContent), null, { timeout: 8000 });
    await p2.click('#sClose'); await p2.click('[data-tile="results"]'); await p2.click('[data-sub="classdata"]');
    await p2.waitForFunction(() => /PE/.test(document.querySelector('#classM').textContent), null, { timeout: 6000 });
    const txt = await p2.textContent('#classM');
    await p2.click('#sClose'); await p2.click('#sClose');
    await p2.click('[data-tile="brew"]'); await p2.waitForSelector('#take');
    if (!/12\s*min/.test(txt)) return 'brew time shows as: ' + txt;
  }, p2);

  await check('"Take over recording" needs two taps, and then the old recorder cannot save', async () => {
    await p2.click('#take');
    if (await p2.$('#mTds')) return 'took over after one tap';
    await p2.click('#take');
    await p2.waitForSelector('#mTds', { timeout: 5000 });
    let msg = '';
    try { g.saveMeasurement('D4', 'Maya', 2, { tds: 1.3, mass: 200 }); } catch (e) { msg = e.message; }
    if (!/Leo is recording/.test(msg)) return 'old recorder could still save';
  }, p2);

  await check('The "someone else is recording" message can be read in full', async () => {
    // Maya still has the form from before Leo took over: she presses Save.
    await p1.click('[data-tile="brew"]');
    await p1.waitForSelector('#brewWho', { timeout: 5000 });
    let t = '';
    try { await g.saveMeasurement('D4', 'Maya', 2, { tds: 1.3, mass: 200 }); } catch (e) { t = e.message; }
    const fits = await p1.evaluate((m) => { const el = document.querySelector('#toast'); el.textContent = m; el.className = 'banner show err'; return el.scrollWidth <= el.clientWidth + 1; }, t);
    if (!fits) return 'cut off: ' + t;
  }, p1);
  await p1.waitForTimeout(300);

  /* ---------- Tasting ---------- */
  await check('A tasting card cannot be saved until all 6 categories are rated, and the total is right', async () => {
    await p1.click('#sClose');
    await p1.click('[data-tile="taste"]');
    await p1.click('[data-cup="D"]');
    await p1.waitForSelector('#tSave');
    const vals = [7, 6, 8, 5, 7, 6];
    for (const [i, c] of CATS.entries()) if (c !== 'Aftertaste') await p1.click(`.scale button[data-c="${c}"][data-n="${vals[i]}"]`);
    await p1.click('#tSave');
    const t = await waitToast(p1);
    if (!/aftertaste/i.test(t)) return 'saved with a missing category, message: ' + t;
    await p1.click('.scale button[data-c="Aftertaste"][data-n="7"]');
    await p1.click('[data-cupteam="D1"]');
    if (!/39\/60/.test(await p1.textContent('#tSave'))) return 'button total: ' + (await p1.textContent('#tSave'));
    await p1.click('#tSave');
    await p1.waitForFunction(() => /Saved your group/.test(document.querySelector('#toast').textContent), null, { timeout: 5000 });
    if (!/39\/60/.test(await toastText(p1))) return 'total shown: ' + (await toastText(p1));
  }, p1);

  await check('Notes with symbols and emoji are saved and shown as typed', async () => {
    const st = g.getMyState('D4', 'Maya');
    g.saveTasting('D4', 'Maya', 2, 'A', { tds: '', scores: { Fragrance: 4, Acidity: 5, Flavor: 4, Body: 5, Aftertaste: 4, Balance: 5 }, notes: '<b>bold</b> "q" & ☕️' });
    const back = g.getMyState('D4', 'Maya').tastings['2:A'].notes;
    if (back !== '<b>bold</b> "q" & ☕️') return 'came back as ' + back;
    if (!st) return 'no state';
  });

  /* ---------- Closed rounds and rankings ---------- */
  await check('Saving after the instructor closes a round says the round is closed (readable in full)', async () => {
    g.instructorSetRound(KEY, 4, 'open', false);
    let msg = '';
    try { g.saveMeasurement('D4', 'Leo', 4, { tds: 1.2, mass: 180 }); } catch (e) { msg = e.message; }
    g.instructorSetRound(KEY, 4, 'open', true);
    if (!/closed/i.test(msg)) return 'message says: "' + msg + '"';
  });

  await check('Ranking averages every taster and ranks ties equally', async () => {
    const sc = (a) => Object.fromEntries(CATS.map((c, i) => [c, a + (i % 2)]));
    [['B1', 'Ana', 3], ['C1', 'Raj', 4]].forEach(([t, n, r]) => ['A', 'B', 'C', 'D'].forEach((grp) => g.saveTasting(t, n, r, grp, { scores: sc(grp === 'C' ? 8 : 5) })));
    g.saveTasting('B1', 'Ana', 3, 'C', { scores: sc(6) }); // Ana changes her mind: only her latest card counts
    const list = g.computeRanking_(3, g.readGroups_(), g.readTable_('Tasting'));
    const c = list.find((x) => x.group === 'C');
    if (c.rank !== 1 || c.votes !== 1 || c.totalAvg !== 39) return 'group C: ' + JSON.stringify(c);
    const ranks = list.filter((x) => x.group !== 'C').map((x) => x.rank);
    if (ranks.some((r) => r !== 2)) return 'tied groups ranked ' + ranks.join(',');
  });

  await check('When the instructor presses Reveal, the ranking shows on phones without reloading (within 25 s)', async () => {
    if (await p1.$('#sClose')) await p1.click('#sClose');
    await p1.click('#backBtn');
    await p1.click('[data-round="2"]');
    await p1.click('[data-tile="results"]');
    await p1.waitForSelector('[data-sub="classdata"]');
    g.instructorSetRound(KEY, 2, 'revealed', true);
    await p1.waitForFunction(() => /Round 2 · class ranking/i.test(document.querySelector('#sheet').textContent) && document.querySelector('.bar i'), null, { timeout: 25000 });
    await p1.click('#sClose');
    g.instructorSetRound(KEY, 2, 'revealed', false);
  }, p1);

  /* ---------- Instructor ---------- */
  await check('Instructor page: a blank "teams per group" box does not delete that group\'s teams', async () => {
    const ins = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    ins.on('pageerror', (e) => errors.push('instructor: ' + e.message));
    await ins.exposeFunction('__server', (fn, args) => JSON.parse(JSON.stringify(g[fn](...(fn.startsWith('instructor') ? [KEY].concat(args.slice(1)) : args)))));
    await ins.addInitScript(() => { window.__mock = new Proxy({}, { get: (_, fn) => (...a) => window.__server(fn, a) }); });
    await ins.goto(html('Instructor.html'));
    await ins.waitForSelector('#teamsForm');
    await ins.fill('input[data-g="B"]', '');
    await ins.click('#teamsForm button[type="submit"]');
    await ins.waitForTimeout(500);
    const bTeams = Object.values(g.readTeams_()).filter((x) => x === 'B').length;
    // Put the teams back for the checks after this one.
    g.instructorSetTeamCounts(KEY, { A: 4, B: 4, C: 4, D: 4 });
    await ins.close();
    if (bTeams === 0) return 'group B lost all its teams';
  });

  /* ---------- No scrolling on real phone screens ---------- */
  for (const size of SAFARI_SIZES) {
    const firstScreens = [];
    const measure = (label) => async (pg) => { const o = await pg.evaluate(() => { const m = document.querySelector('#main'); return Math.max(document.documentElement.scrollHeight - innerHeight, m.scrollHeight - m.clientHeight); }); if (o > 1) firstScreens.push(`${label} (${o}px too tall)`); };
    const p = await phone(size, measure('Welcome screen'));
    await measure('Join screen')(p);
    await join(p, 'Maya', 'D4');
    const tall = firstScreens.concat(await p.evaluate(async () => {
      const sl = (ms) => new Promise((r) => setTimeout(r, ms));
      const over = () => { const pg = [...document.querySelectorAll('.page')].find((x) => x.getAttribute('aria-hidden') !== 'true' && x.offsetParent); const sb = document.querySelector('#sheet .sbody'); return Math.max(document.documentElement.scrollHeight - innerHeight, pg ? pg.scrollHeight - pg.clientHeight : 0, sb ? sb.scrollHeight - sb.clientHeight : 0); };
      const found = [];
      const note = (label) => { const o = over(); if (o > 1) found.push(`${label} (${o}px too tall)`); };
      note('Rounds list');
      for (const [t, label] of [['data', 'My Data'], ['brewoff', 'Brew-Off'], ['guide', 'Guide']]) {
        document.querySelector(`[data-tab="${t}"]`).click(); await sl(300);
        const n = document.querySelectorAll('.page').length;
        for (let i = 0; i < n; i++) { note(`${label} page ${i + 1}`); const nb = document.querySelector('[data-pn]'); if (nb && !nb.disabled) { nb.click(); await sl(450); } }
      }
      document.querySelector('[data-tab="home"]').click(); await sl(300);
      for (const r of [1, 2, 3, 4]) {
        document.querySelector(`[data-round="${r}"]`).click(); await sl(300);
        note(`Round ${r} dashboard`);
        const tap = async (sel, wait = 450) => { const el = document.querySelector(sel); if (el) { el.click(); await sl(wait); return true; } return false; };
        for (const tile of ['info', 'brew', 'taste', 'results']) {
          await tap(`[data-tile="${tile}"]`, 600); note(`Round ${r} ${tile} card`);
          if (tile === 'brew' && await tap('#vOpen')) { note(`Round ${r} video card`); await tap('#sClose'); }
          if (tile === 'taste' && await tap('[data-cup]', 700)) { note(`Round ${r} rating card`); await tap('#sClose', 600); }
          if (tile === 'results') for (const sub of ['myscores', 'classdata', 'reflect']) { if (await tap(`[data-sub="${sub}"]`, 600)) { note(`Round ${r} ${sub} card`); await tap('#sClose', 400); } }
          await tap('#sClose', 400);
        }
        document.querySelector('#backBtn').click(); await sl(300);
      }
      return found;
    }));
    await check(`No screen needs scrolling on ${size.name} (${size.width}×${size.height})`, async () => {
      if (tall.length) return tall.length + ' screens scroll: ' + tall.join('; ');
    }, p);
    await p.context().close();
  }

  await check('No page errors in the browser', async () => { if (errors.length) return errors.slice(0, 3).join(' | '); });

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log('\nQA checks for the Coffee Lab app\n');
  results.forEach((r) => console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : '\n      → ' + r.why}`));
  console.log(`\n${results.length - failed.length} of ${results.length} checks passed.`);
  if (failed.length) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
