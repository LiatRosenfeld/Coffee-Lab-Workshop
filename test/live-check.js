// Live check of the published app: run after every publish with  node test/live-check.js
// It only reads. It writes nothing to the Sheet.
// It checks that GitHub Pages serves the pages built from this copy of the code, and that the
// Apps Script backend answers every request the pages make (catches "forgot to redeploy").
// Needs internet access to github.io and script.google.com (Node 18 or newer).
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const SITE = (fs.readFileSync(path.join(root, 'src', 'server.gs'), 'utf8').match(/var SITE_URL = '([^']*)'/) || [])[1];
const API = (fs.readFileSync(path.join(root, 'src', 'server.gs'), 'utf8').match(/var APP_URL = '([^']*)'/) || [])[1];
const results = [];
const check = async (name, fn) => {
  try { const why = await fn(); results.push({ ok: !why, name, why }); } catch (e) { results.push({ ok: false, name, why: e.message }); }
};
const api = async (fn, args = []) => {
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn, args }), redirect: 'follow' });
  return r.json();
};

(async () => {
  for (const f of ['index.html', 'instructor.html', 'cards.html', 'slides.html']) {
    await check(`The published ${f} matches this code`, async () => {
      const r = await fetch(SITE + f + '?nocache=' + Date.now());
      if (!r.ok) return 'GitHub Pages answered ' + r.status;
      const live = (await r.text()).trim();
      const local = fs.readFileSync(path.join(root, 'docs', f), 'utf8').trim();
      if (live !== local) return 'the live page is different: push, wait two minutes for GitHub Pages, or run node tools/build.js';
    });
  }

  let w = null;
  await check('The backend answers and the Sheet is set up', async () => {
    const r = await api('getWorkshop');
    if (!r.ok) return r.error;
    w = r.result;
    if (w.rounds.length !== 4) return w.rounds.length + ' rounds';
    if (Object.keys(w.groups).length !== 4) return Object.keys(w.groups).length + ' groups';
  });
  await check('Saving is open', async () => { if (w && !w.savingOpen) return 'Config tab has Saving open = FALSE'; });

  // Every request the pages make must exist on the backend. Called without real data, so each one stops at its first check.
  const fns = new Set();
  for (const f of ['Index.html', 'Instructor.html', 'Cards.html']) {
    for (const m of fs.readFileSync(path.join(root, 'src', f), 'utf8').matchAll(/(?:call|act)\('([a-zA-Z]+)'/g)) fns.add(m[1]);
  }
  const SAFE_ARGS = { getTeamBrew: ['ZZ9', 0], pushBrewDraft: ['ZZ9', '', 0, {}] };
  const missing = [];
  for (const fn of fns) {
    const r = await api(fn, SAFE_ARGS[fn] || []);
    if (!r.ok && /Unknown request/.test(r.error)) missing.push(fn);
  }
  await check(`The backend has all ${fns.size} requests the pages use (Apps Script redeployed)`, async () => {
    if (missing.length) return 'missing: ' + missing.join(', ') + '. Paste apps-script/Code.gs and deploy a new version';
  });

  console.log('\nLive check of ' + SITE + '\n');
  results.forEach((r) => console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : '\n      → ' + r.why}`));
  if (results.some((r) => !r.ok)) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
