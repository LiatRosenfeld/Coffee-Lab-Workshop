// Mock workshop against the LIVE app: 16 teams x 3 people = 48 phones at once, through all 4 rounds and Reveal.
// Run from a computer with internet:  node test/load-test.js <instructor key>
// It WRITES fake data to the live Sheet (names start with "Mock "). Afterwards use Coffee Lab > Clear results in the Sheet.
// Each phone behaves like the real app: polls status every 20 s, teammates poll the live brew every 3 s,
// the recorder types (draft pushes) then saves, and everyone saves 4 tasting cards.
const fs = require('fs');
const path = require('path');
const API = process.env.API_URL || (fs.readFileSync(path.join(__dirname, '..', 'src', 'server.gs'), 'utf8').match(/var APP_URL = '([^']*)'/) || [])[1];
const KEY = process.argv[2] || process.env.INSTRUCTOR_KEY;
if (!KEY) { console.error('Usage: node test/load-test.js <instructor key>'); process.exit(2); }
const ROUNDS = (process.env.ROUNDS || '1,2,3,4').split(',').map(Number);
const GROUPS = ['A', 'B', 'C', 'D'];
const CATS = ['Fragrance', 'Acidity', 'Flavor', 'Body', 'Aftertaste', 'Balance'];
const DOSE = { 1: 16, 2: 16, 3: 16, 4: 15 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = (ms) => sleep(Math.random() * ms);
const stats = {}; // fn -> {n, err, ms: []}
const errors = [];
let inFlight = 0, maxInFlight = 0;

// Like the phones: a call that times out, drops or gets a Google error page is tried up to 3 times.
const RETRIES = Number(process.env.RETRIES || 3);
const BUSY = /too many|simultaneous|Lock timeout|timed out|try again later|Service (error|invoked)|Internal error|Exceeded|not JSON|fetch failed|aborted/i;
let retried = 0;
async function api(fn, ...args) {
  for (let i = 0; ; i++) {
    try { return await api1(fn, ...args); } catch (e) {
      if (i >= RETRIES - 1 || !BUSY.test(e.message)) { const s = stats[fn]; s.lost = (s.lost || 0) + 1; throw e; }
      retried++; await sleep(1500 * (i + 1) + Math.random() * 1500);
    }
  }
}
async function api1(fn, ...args) {
  const s = stats[fn] || (stats[fn] = { n: 0, err: 0, ms: [] });
  const t0 = Date.now();
  inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
  try {
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn, args }), redirect: 'follow', signal: AbortSignal.timeout(fn.startsWith('instructor') ? 45000 : 30000) });
    const text = await r.text();
    let d;
    try { d = JSON.parse(text); } catch (e) { throw new Error('HTTP ' + r.status + ' not JSON: ' + text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 160)); }
    if (!d.ok) throw new Error(d.error);
    return d.result;
  } catch (e) {
    s.err++; errors.push(`${fn}: ${e.message}${e.cause ? ' [' + (e.cause.code || e.cause.message) + ']' : ''}`);
    throw e;
  } finally {
    inFlight--; s.n++; s.ms.push(Date.now() - t0);
  }
}
const safe = (p) => p.catch(() => null);

// Fake but plausible numbers, deterministic per team/person so we can verify them afterwards.
const brewOf = (team, round) => {
  const k = team.charCodeAt(0) * 7 + Number(team.slice(1)) * 13 + round * 5;
  return { tds: (1.1 + (k % 40) / 100).toFixed(2), mass: String(195 + (k % 25)), brewTime: [4, [1, 4, 8, 12][GROUPS.indexOf(team[0])], 4, 1.5][round - 1], waterTemp: round === 4 ? '90' : '94' };
};
const scoresOf = (name, round, g) => Object.fromEntries(CATS.map((c, i) => [c, 1 + ((name.length * 3 + round * 7 + g.charCodeAt(0) * 5 + i * 11 + Number(name.slice(-1)) * 2) % 10)]));

const TEAMS = GROUPS.flatMap((g) => [1, 2, 3, 4].map((i) => g + i));
const PEOPLE = TEAMS.flatMap((t) => [1, 2, 3].map((p) => ({ team: t, name: `Mock ${t}-${p}`, recorder: p === 1 })));

async function main() {
  console.log(`Live API: ${API}\n48 phones (16 teams x 3), rounds ${ROUNDS.join(', ')}\n`);
  const before = await api('instructorState', KEY);
  const roundsBefore = before.rounds.map((r) => ({ round: r.round, open: r.open, revealed: r.revealed }));
  const countsBefore = before.teamCounts;
  console.log('Before: teams per group', JSON.stringify(countsBefore), '| rounds', JSON.stringify(roundsBefore));
  if (GROUPS.some((g) => countsBefore[g] !== 4)) { await api('instructorSetTeamCounts', KEY, { A: 4, B: 4, C: 4, D: 4 }); console.log('Set teams per group to 4.'); }

  // Everyone opens the app and joins (as the QR code scan would).
  let t0 = Date.now();
  await Promise.all(PEOPLE.map(async (p) => { await jitter(1500); await safe(api('getWorkshop')); await safe(api('join', p.team, p.name)); await safe(api('getMyState', p.team, p.name)); }));
  console.log(`Join: 48 phones in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

  const report = [];
  for (const n of ROUNDS) {
    const rs = { round: n };
    for (const r of before.rounds) if (r.round === n && (!r.open || r.revealed)) { await api('instructorSetRound', KEY, n, 'open', true); if (r.revealed) await api('instructorSetRound', KEY, n, 'revealed', false); }
    let stop = false;
    // Background polling, like the real phones: status every 20 s for everyone; instructor page every 20 s.
    const pollers = PEOPLE.map(async (p) => { await jitter(Number(process.env.POLL||20000)); while (!stop) { await safe(api('getStatus')); await sleep(Number(process.env.POLL||20000)); } });
    const insPoll = (async () => { while (!stop) { await safe(api('instructorState', KEY)); await sleep(Number(process.env.POLL||20000)); } })();

    // --- Brew: recorders type and save, teammates watch live (poll every 3 s until they see the save).
    t0 = Date.now();
    const brewDone = {};
    await Promise.all(PEOPLE.map(async (p) => {
      const b = brewOf(p.team, n);
      if (p.recorder) {
        await jitter(3000);
        await safe(api('claimRecorder', p.team, p.name, true));
        for (const k of ['tds', 'mass', 'brewTime', 'waterTemp']) { await sleep(1200 + Math.random() * 800); await safe(api('pushBrewDraft', p.team, p.name, n, b)); void k; }
        try { await api('saveMeasurement', p.team, p.name, n, b); brewDone[p.team] = true; } catch (e) { /* counted */ }
        if (process.env.OLD_CLIENT) await safe(api('getMyState', p.team, p.name));
      } else {
        const start = Date.now();
        while (Date.now() - start < 90000) {
          const t = await safe(api('getTeamBrew', p.team, n));
          if (t && t.saved && String(t.saved.tds) === String(Number(b.tds))) break;
          await sleep(3000);
        }
        if (process.env.OLD_CLIENT) await safe(api('getMyState', p.team, p.name));
      }
    }));
    rs.brewSec = (Date.now() - t0) / 1000;

    // --- Taste: everyone scores all 4 groups (own first), about at the same time.
    t0 = Date.now();
    await Promise.all(PEOPLE.map(async (p) => {
      await jitter(2000);
      await safe(api('getClassMeasurements', n));
      const order = [p.team[0]].concat(GROUPS.filter((g) => g !== p.team[0]));
      for (const g of order) {
        await sleep(1500 + Math.random() * 2500); // tapping 6 scores
        await safe(api('saveTasting', p.team, p.name, n, g, { tds: '', scores: scoresOf(p.name, n, g), notes: 'mock' }));
        if (process.env.OLD_CLIENT) await safe(api('getMyState', p.team, p.name));
      }
    }));
    rs.tasteSec = (Date.now() - t0) / 1000;

    // --- Check nothing was lost: every team measured with the right PE, 3 tasters x 4 cards each.
    const st = await api('instructorState', KEY);
    rs.missingBrew = TEAMS.filter((t) => { const c = st.teams[t] && st.teams[t].rounds[n]; const b = brewOf(t, n); return !c || !c.measured || Math.abs(Number(c.pe) - Math.round(b.tds * b.mass / DOSE[n] * 10) / 10) > 0.05; });
    rs.missingCards = TEAMS.filter((t) => { const c = st.teams[t].rounds[n]; return c.tasterCount < 3 || c.cardsDone < 12; }).map((t) => `${t} (${st.teams[t].rounds[n].tasterCount} tasters, ${st.teams[t].rounds[n].cardsDone} cards)`);
    // Expected ranking from the mock scores alone (latest card per person; nothing else should be in the round unless earlier test data is).
    const exp = {};
    GROUPS.forEach((g) => { const tot = PEOPLE.map((p) => CATS.reduce((s, c) => s + scoresOf(p.name, n, g)[c], 0)); exp[g] = Math.round(tot.reduce((a, b) => a + b, 0) / tot.length * 10) / 10; });
    rs.votes = Object.fromEntries(st.liveRankings[n].map((x) => [x.group, x.votes]));
    rs.rankingMatches = st.liveRankings[n].every((x) => x.votes !== 48 || x.totalAvg === exp[x.group]);
    rs.expected = exp;

    // --- Reveal: instructor presses Reveal; phones see it on their next status poll.
    t0 = Date.now();
    await api('instructorSetRound', KEY, n, 'revealed', true);
    rs.revealSec = (Date.now() - t0) / 1000;
    const seen = await Promise.all(PEOPLE.map(async () => { const s0 = Date.now(); await jitter(Number(process.env.POLL||20000)); const s = await safe(api('getStatus')); return s && s.rankings && s.rankings[n] && s.rankings[n].length ? (Date.now() - s0) / 1000 : null; }));
    rs.phonesSawRanking = seen.filter((x) => x !== null).length;
    stop = true;
    await Promise.all(pollers.concat([insPoll]));
    report.push(rs);
    console.log(`Round ${n}: brew ${rs.brewSec.toFixed(0)} s, taste ${rs.tasteSec.toFixed(0)} s, reveal ${rs.revealSec.toFixed(1)} s, ${rs.phonesSawRanking}/48 phones saw the ranking, votes ${JSON.stringify(rs.votes)}, missing brews [${rs.missingBrew}], short teams [${rs.missingCards}], ranking matches mock scores: ${rs.rankingMatches}`);
  }

  // Put rounds and teams back the way they were.
  const retry = async (f) => { for (let i = 0; i < 5; i++) { try { return await f(); } catch (e) { await sleep(5000); } } console.log('Could not restore one setting; check the instructor page.'); };
  for (const r of roundsBefore) {
    if (!ROUNDS.includes(r.round)) continue;
    await retry(() => api('instructorSetRound', KEY, r.round, 'revealed', r.revealed));
    await retry(() => api('instructorSetRound', KEY, r.round, 'open', r.open));
  }
  if (GROUPS.some((g) => countsBefore[g] !== 4)) await retry(() => api('instructorSetTeamCounts', KEY, countsBefore));
  console.log('Restored rounds and teams per group.');

  const pct = (a, q) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0; };
  console.log('\nResponse times (seconds)   tries  failed   lost   median   95%    slowest');
  Object.keys(stats).sort().forEach((fn) => { const s = stats[fn]; console.log(`${fn.padEnd(26)} ${String(s.n).padStart(5)} ${String(s.err).padStart(7)} ${String(s.lost || 0).padStart(6)} ${(pct(s.ms, 0.5) / 1000).toFixed(1).padStart(8)} ${(pct(s.ms, 0.95) / 1000).toFixed(1).padStart(6)} ${(Math.max(...s.ms) / 1000).toFixed(1).padStart(9)}`); });
  console.log(`\nMost requests in flight at once: ${maxInFlight}. Calls that needed a retry: ${retried}.`);
  const kinds = {};
  errors.forEach((e) => { const k = e.slice(0, 140); kinds[k] = (kinds[k] || 0) + 1; });
  console.log(`Errors: ${errors.length}`);
  Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 15).forEach(([k, v]) => console.log(`  ${v} x ${k}`));
  fs.writeFileSync(path.join(__dirname, 'load-report.json'), JSON.stringify({ report, stats: Object.fromEntries(Object.entries(stats).map(([k, s]) => [k, { n: s.n, err: s.err, median: pct(s.ms, 0.5), p95: pct(s.ms, 0.95), max: Math.max(...s.ms) }])), maxInFlight, errors: kinds }, null, 2));
}
main().catch((e) => { console.error('Stopped:', e.message, e.cause ? '[' + (e.cause.code || e.cause.message) + ']' : ''); process.exit(1); });
