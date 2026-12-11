// Run: node test/qr.test.js  (needs Playwright)
// Each table card has its own QR code whose link ends in ?team=A2. This checks that:
// - scanning it fills in the team, so the student only types a name (no scrolling on an iPhone SE);
// - "Change" still lets them type a different code;
// - a phone that already joined keeps its team when it scans another table's card;
// - a bad ?team= value falls back to typing the code;
// - the printable cards put a different link in every QR code.
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');
const { load } = require('./gas-mock');

(async () => {
  const { ctx: g } = load();
  g.setupWorkshop();
  const browser = await chromium.launch();
  const errors = [];
  const fails = [];
  const ok = (cond, msg) => { if (cond) console.log('ok  ' + msg); else { console.log('FAIL ' + msg); fails.push(msg); } };
  const file = (f, q) => 'file://' + path.join(__dirname, '..', 'src', f) + (q || '');

  async function phone(extraInit) {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.exposeFunction('__server', (fn, args) => { const r = g[fn](...args); return JSON.parse(JSON.stringify(r === undefined ? null : r)); });
    await page.addInitScript(() => { window.__mock = new Proxy({}, { get: (_, fn) => (...a) => window.__server(fn, a) }); });
    if (extraInit) await page.addInitScript(extraInit);
    return { ctx, page };
  }
  const me = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('coffeelab:me') || 'null'));
  const tooTall = (page) => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);

  // 1. Scan B2's card: welcome names the team, join form shows it fixed, name is enough.
  {
    const { ctx, page } = await phone();
    await page.goto(file('Index.html', '?team=b2'));
    await page.waitForSelector('#start');
    ok((await page.textContent('.welcome')).includes('Team B2'), 'welcome screen says which card was scanned');
    await page.click('#start');
    await page.waitForSelector('#jName');
    ok(await page.isVisible('#jTeamFixed'), 'team is shown filled in, not as a text box');
    ok((await tooTall(page)) <= 1, 'join screen fits an iPhone SE without scrolling');
    await page.fill('#jName', 'Rosa');
    await page.click('#jGo');
    await page.waitForSelector('[data-round="1"]');
    const m = await me(page);
    ok(m && m.team === 'B2' && m.group === 'B', 'joined Team B2 by typing only a name');
    // 2. Same phone scans D3's card while tasting: stays on B2.
    await page.goto(file('Index.html', '?team=D3'));
    await page.waitForSelector('[data-round="1"]');
    ok((await me(page)).team === 'B2', 'already-joined phone keeps its team after scanning another card');
    await ctx.close();
  }
  // 3. Change lets a student type a different code, and keeps the typed name.
  {
    const { ctx, page } = await phone();
    await page.goto(file('Index.html', '?team=A1'));
    await page.click('#start');
    await page.fill('#jName', 'Kai');
    await page.click('#jChange');
    ok(await page.isVisible('input#jTeam'), 'Change turns the team back into a text box');
    ok((await page.inputValue('#jName')) === 'Kai', 'Change keeps the name already typed');
    await page.fill('#jTeam', 'c4');
    await page.click('#jGo');
    await page.waitForSelector('[data-round="1"]');
    ok((await me(page)).team === 'C4', 'joined the typed team after Change');
    await ctx.close();
  }
  // 4. Junk in the link falls back to the normal form.
  for (const bad of ['?team=Z9', '?team=%3Cb%3E', '']) {
    const { ctx, page } = await phone();
    await page.goto(file('Index.html', bad));
    await page.click('#start');
    ok(await page.isVisible('input#jTeam') && !(await page.isVisible('#jTeamFixed')), `"${bad || 'no team'}" shows the type-your-code form`);
    await ctx.close();
  }
  // 5. Cards: one QR per team, each with its own ?team= link.
  {
    const urls = [];
    const { ctx, page } = await phone(() => {
      window.qrcode = () => { let u = ''; return { addData: (x) => { u = x; (window.__qr = window.__qr || []).push(x); }, make() {}, createSvgTag: () => '<svg data-url="' + u + '"></svg>' }; };
    });
    await page.route('**/qrcode.min.js', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }));
    await page.goto(file('Cards.html'));
    await page.waitForSelector('.card');
    urls.push(...(await page.evaluate(() => window.__qr || [])));
    const teams = Object.keys(g.getCardsData().teams.reduce((o, t) => (o[t.team] = 1, o), {}));
    ok(urls.length === teams.length && new Set(urls).size === urls.length, `${urls.length} cards, every QR link different`);
    ok(urls.every((u, i) => u === g.SITE_URL + '?team=' + teams[i]), 'each QR link is the app link plus ?team=<that card\'s team>');
    ok(!(await page.textContent('#out')).includes('Enter team code'), 'cards no longer ask students to type the team code');
    await ctx.close();
  }
  await browser.close();
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  if (fails.length) { console.log(`\n${fails.length} QR check(s) failed.`); process.exit(1); }
  console.log('\nAll QR checks passed.');
})().catch((e) => { console.error(e); process.exit(1); });
