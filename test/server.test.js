// Run: node test/server.test.js
const assert = require('assert');
const { load } = require('./gas-mock');

const { ctx: g, sheets, alerts, created } = load();
g.setupWorkshop();
assert.ok(alerts[0].startsWith('Done! Created tabs'), 'setup reports created tabs');

// Both pages are served from the single file.
assert.ok(g.doGet({ parameter: {} }).html.includes('Join my team'));
// Instructor page needs the long key from the Config tab; without it the participant app is shown.
const key = g.readConfig_().instructorKey;
assert.ok(key.length >= 32, 'setup creates a long instructor key');
assert.ok(!g.doGet({ parameter: { view: 'instructor' } }).html.includes('Instructor view'), 'no key, no instructor page');
assert.ok(!g.doGet({ parameter: { view: 'instructor', k: 'wrong-key-wrong-key' } }).html.includes('Instructor view'), 'wrong key refused');
const insPage = g.doGet({ parameter: { view: 'instructor', k: key } }).html;
assert.ok(insPage.includes('Instructor view') && insPage.includes(key) && !insPage.includes('__INSTRUCTOR_KEY__'), 'right key opens instructor page');
assert.throws(() => g.instructorState('wrong-key-wrong-key'), /not valid/);
assert.throws(() => g.instructorSetRound('', 1, 'open', false), /not valid/);
assert.ok(g.instructorUrl_().endsWith('instructor.html?k=' + key));
// Setup also works when run from the script editor (no Sheet UI there).
{
  const { ctx: g2, sheets: s2 } = load();
  g2.SpreadsheetApp.getUi = () => { throw new Error('Cannot call SpreadsheetApp.getUi() from this context.'); };
  g2.setupWorkshop();
  assert.strictEqual(s2.Teams.getLastRow(), 17);
}

// Rounds: 1-3 Clever Dripper, 4 = paper vs metal on the Clever Dripper (4 min), 5 = AeroPress paper vs metal (3 min steep).
// An existing Sheet from before (round 4 = AeroPress at 1.5 min, no round 5, no "In use" column) is updated once, by itself.
{
  const { ctx: g3, sheets: s3 } = load();
  g3.setupWorkshop();
  const w0 = g3.getWorkshop();
  const rec = (w, n) => w.rounds.find((r) => r.round === n).recipe.join(' ');
  assert.strictEqual(w0.rounds.length, 5, 'new Sheet: 5 rounds');
  assert.ok(/Clever Dripper/.test(rec(w0, 4)) && /Medium grind/.test(rec(w0, 4)) && /4 min contact/.test(rec(w0, 4)), 'new Sheet: round 4 Clever Dripper, medium grind, 4 min');
  assert.ok(/AeroPress/.test(rec(w0, 5)) && /3 min steep/.test(rec(w0, 5)), 'new Sheet: round 5 AeroPress 3 min steep');
  assert.strictEqual(w0.groups.A.rounds[4].timer, 240);
  assert.strictEqual(w0.groups.B.rounds[5].timer, 180);
  assert.strictEqual(w0.groups.B.rounds[5].setting, 'Metal filter');
  // Make it look like the old Sheet.
  const oldRounds = s3.Rounds.getDataRange().getValues().filter((r) => Number(r[0]) !== 5).map((r) => r.slice(0, 9));
  const r4 = oldRounds.findIndex((r) => Number(r[0]) === 4);
  oldRounds[r4][4] = 'AeroPress\n15 g coffee / 200 g water\n90 °C water\nRoast level: City+ (medium)\n1.5 min steep + 25 sec press\nVariable: filter (paper or metal)';
  oldRounds[r4][5] = 15; oldRounds[r4][6] = 90;
  s3.Rounds.deleteRows(1, s3.Rounds.getLastRow());
  s3.Rounds.getRange(1, 1, oldRounds.length, 9).setValues(oldRounds);
  const oldSet = s3.Settings.getDataRange().getValues().filter((r) => Number(r[1]) !== 5).map((r) => (Number(r[1]) === 4 ? [r[0], r[1], r[2], 90] : r));
  s3.Settings.deleteRows(1, s3.Settings.getLastRow());
  s3.Settings.getRange(1, 1, oldSet.length, 4).setValues(oldSet);
  ['mig:r4steep3', 'mig:r5aeropress'].forEach((k) => g3.PropertiesService.getScriptProperties().deleteProperty(k));
  g3.forgetSetup_(); // as after an hour, when the cache has expired
  const w1 = g3.getWorkshop();
  assert.strictEqual(w1.rounds.length, 5, 'old Sheet: now 5 rounds');
  assert.ok(/Clever Dripper/.test(rec(w1, 4)) && /Medium grind/.test(rec(w1, 4)), 'old Sheet: round 4 is now the Clever Dripper');
  assert.strictEqual(w1.rounds.find((r) => r.round === 4).dose, 16);
  assert.ok(/AeroPress/.test(rec(w1, 5)) && /3 min steep \+ 25 sec press/.test(rec(w1, 5)), 'old Sheet: round 5 is the AeroPress at 3 min');
  assert.strictEqual(w1.rounds.find((r) => r.round === 5).open, false, 'round 5 starts closed');
  assert.strictEqual(w1.rounds.find((r) => r.round === 5).dose, 15);
  ['A', 'B', 'C', 'D'].forEach((gr) => {
    assert.strictEqual(w1.groups[gr].rounds[4].timer, 240, 'round 4 timer 4 min for ' + gr);
    assert.strictEqual(w1.groups[gr].rounds[5].timer, 180, 'round 5 timer 3 min for ' + gr);
    assert.strictEqual(w1.groups[gr].rounds[5].setting, w1.groups[gr].rounds[4].setting, 'same filter in rounds 4 and 5 for ' + gr);
  });
  assert.strictEqual(w1.groups.A.rounds[2].timer, 60, 'other rounds untouched');
  assert.ok(s3.Rounds.getDataRange().getValues()[0].includes('In use'), 'In use column added');
  // Running again changes nothing.
  g3.forgetSetup_();
  assert.strictEqual(g3.getWorkshop().rounds.length, 5);
  assert.strictEqual(s3.Settings.getDataRange().getValues().filter((r) => Number(r[1]) === 5).length, 4, 'round 5 settings added once');

  // The instructor picks the rounds for this workshop: phones see only those.
  const k3 = g3.readConfig_().instructorKey;
  assert.throws(() => g3.instructorSetRoundsInUse(k3, []), /at least one/);
  assert.throws(() => g3.instructorSetRoundsInUse('wrong-key-wrong-key', [1]), /not valid/);
  const st = g3.instructorSetRoundsInUse(k3, [1, 2, 5]);
  assert.strictEqual(st.rounds.length, 5, 'instructor still sees every round');
  assert.strictEqual(st.rounds.filter((r) => r.inUse).map((r) => r.round).join(), '1,2,5');
  assert.strictEqual(g3.getWorkshop().rounds.map((r) => r.round).join(), '1,2,5', 'phones get only the chosen rounds');
  assert.strictEqual(g3.getStatus().rounds.map((r) => r.round).join(), '1,2,5', 'status too');
  // A new workshop opens the first chosen round.
  g3.instructorSetRoundsInUse(k3, [2, 3]);
  g3.instructorStartNewWorkshop(k3, 'NEW WORKSHOP');
  assert.strictEqual(g3.getWorkshop().rounds.filter((r) => r.open).map((r) => r.round).join(), '2', 'new workshop opens the first chosen round');
  g3.instructorSetRoundsInUse(k3, [1, 2, 3, 4, 5]);
  assert.strictEqual(g3.getWorkshop().rounds.length, 5);
}

// Setup is safe to run twice.
g.setupWorkshop();
assert.ok(alerts[1].startsWith('All tabs were already there'));

const w = g.getWorkshop();
assert.strictEqual(w.rounds.length, 5);
assert.strictEqual(w.groups.C.rounds[2].setting, '8 minutes');
assert.strictEqual(w.groups.C.rounds[2].timer, 480);
assert.strictEqual(w.rounds[3].dose, 16); assert.strictEqual(w.rounds[4].dose, 15);

// Bad input is refused with a readable message.
assert.throws(() => g.join('Z9', 'Pat'), /not on the list/);
assert.throws(() => g.join('A1', ''), /type your name/);
// Two different phones can't join one team under the same name without saying it's the same person.
assert.strictEqual(g.join('C3', 'Noa', 'phone-1').nameTaken, undefined);
assert.strictEqual(g.join('C3', 'noa ', 'phone-2').nameTaken, true, 'second phone, same name');
assert.strictEqual(g.join('C3', 'Noa', 'phone-1').nameTaken, undefined, 'same phone again is fine');
assert.strictEqual(g.join('C3', 'Noa', 'phone-2', true).nameTaken, undefined, "\"That's me\" lets the new phone in");
assert.strictEqual(g.join('C2', 'Noa', 'phone-3').nameTaken, undefined, 'other teams are separate');
assert.strictEqual(g.join('C3', 'Noa R', 'phone-3').nameTaken, undefined);
assert.throws(() => g.saveMeasurement('A1', 'Pat', 1, { tds: 'abc', mass: 200 }), /TDS/);

// 13 teams of 3 (A1-A4, B1-B3, C1-C3, D1-D3) run round 1.
const teams = ['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'C1', 'C2', 'C3', 'D1', 'D2', 'D3'];
const quality = { A: 5, B: 8, C: 6, D: 7 }; // what tasters give each group
teams.forEach((t, i) => {
  const r = g.saveMeasurement(t, `Person ${t}-1`, 1, { tds: 1.2 + i * 0.01, mass: 205, brewTime: '4:00', waterTemp: 94 });
  assert.strictEqual(r.pe, Math.round((1.2 + i * 0.01) * 205 / 16 * 10) / 10);
  for (let p = 1; p <= 3; p++) {
    ['A', 'B', 'C', 'D'].forEach((grp) => {
      const v = quality[grp];
      const scores = { Fragrance: v, Acidity: v, Flavor: v, Body: v, Aftertaste: v, Balance: v };
      g.saveTasting(t, `Person ${t}-${p}`, 1, grp, { tds: 1.3, scores, notes: 'ok' });
    });
  }
});
// One person changes their mind about group A: only their latest card counts.
g.saveTasting('A1', 'person a1-1 ', 1, 'A', { tds: 1.3, scores: { Fragrance: 10, Acidity: 10, Flavor: 10, Body: 10, Aftertaste: 10, Balance: 10 }, notes: 'better' });

// Privacy: a team sees only its own measurements and its own person's cards.
const st = g.getMyState('B2', 'Person B2-1');
assert.strictEqual(Object.keys(st.measurements).join(), '1');
assert.strictEqual(Object.keys(st.tastings).length, 4);
assert.strictEqual(Object.keys(st.rankings).length, 0, 'nothing revealed yet');
assert.strictEqual(Object.keys(g.getStatus().rankings).length, 0);

// Every group's brew measurements are shared with the class (no taste scores).
const cm = g.getClassMeasurements(1);
assert.strictEqual(cm.groups.length, 4);
assert.strictEqual(cm.groups[1].group, 'B');
assert.strictEqual(cm.groups[1].teams.length, 3);
assert.strictEqual(cm.groups[0].avg.brewTime, 4);
assert.ok(cm.groups[0].avg.tds > 1.2 && cm.groups[0].avg.pe > 15);
assert.ok(!JSON.stringify(cm).includes('Fragrance'), 'no taste scores');

// Instructor: live ranking visible to instructor only.
let ins = g.instructorState(key);
const live = ins.liveRankings[1];
assert.strictEqual(live[0].group, 'B');
assert.strictEqual(live[0].votes, 39);
assert.strictEqual(live[0].totalAvg, 48);
const a = live.find((x) => x.group === 'A');
assert.strictEqual(a.votes, 39, 'the changed card replaced, not added');
assert.strictEqual(a.totalAvg, Math.round((38 * 30 + 60) / 39 * 10) / 10);
assert.strictEqual(ins.teams.C2.rounds[1].tasterCount, 3);
assert.strictEqual(ins.teams.C2.rounds[1].cardsDone, 12);
assert.strictEqual(ins.teams.A4.rounds[2].measured, false);

// Reveal round 1: phones now get the ranking.
ins = g.instructorSetRound(key, 1, 'revealed', true);
const rk = g.getStatus().rankings[1];
assert.strictEqual(rk.map((x) => x.group).join(), 'B,D,C,A');
assert.strictEqual(rk[0].rank, 1);
assert.strictEqual(g.getMyState('D3', 'Person D3-2').rankings[1].length, 4);

// Closing a round blocks saves.
g.instructorSetRound(key, 2, 'open', false);
assert.throws(() => g.saveMeasurement('A1', 'Pat', 2, { tds: 1.3, mass: 200 }), /closed/);
g.instructorSetRound(key, 2, 'open', true);

// One recorder per team. The first save made Person A1-1 the recorder, so Pat can't save until taking over.
assert.strictEqual(g.getTeamBrew('A1', 1).recorder, 'Person A1-1');
assert.strictEqual(g.getTeamBrew('a1', 1).saved.tds, 1.2, 'teammates see the last save');
assert.throws(() => g.saveMeasurement('A1', 'Pat', 4, { tds: 1.5, mass: 180 }), /Person A1-1 is recording/);
assert.deepStrictEqual(JSON.parse(JSON.stringify(g.claimRecorder('A1', 'Pat', false))), { recorder: 'Person A1-1', claimed: false });
assert.strictEqual(g.pushBrewDraft('A1', 'Pat', 4, { tds: '1.5' }).ok, false, 'only the recorder sends live values');
assert.strictEqual(g.claimRecorder('A1', 'Pat', true).claimed, true, 'take over');
assert.strictEqual(g.pushBrewDraft('A1', 'pat ', 4, { tds: '1.5', mass: '18' }).ok, true);
let tb = g.getTeamBrew('A1', 4);
assert.strictEqual(tb.recorder, 'Pat');
assert.strictEqual(tb.draft.tds, '1.5');
assert.strictEqual(tb.draft.mass, '18');
assert.strictEqual(tb.saved, null);
assert.strictEqual(g.getTeamBrew('A2', 4).recorder, 'Person A2-1', 'other teams are separate');
assert.strictEqual(g.getTeamBrew('A2', 4).draft, null);

// Brew time is stored and returned in minutes.
assert.strictEqual(g.brewMinutes_('1:30'), 1.5);
assert.strictEqual(g.brewMinutes_('4'), 4);
assert.strictEqual(g.brewMinutes_('Sat Dec 30 1899 04:00:00 GMT-0752 (Pacific Standard Time)'), 4, 'date saved as text');
assert.strictEqual(g.brewMinutes_('soon'), '');
assert.strictEqual(g.brewMinutes_(new Date(1899, 11, 30, 4, 0)), 4, 'old rows Sheets turned into a time');
assert.strictEqual(g.getMyState('A1', 'Pat').measurements[1].brewTime, 4, 'round 1 typed as 4:00');

assert.throws(() => g.saveMeasurement('A1', 'Pat', 4, { tds: 1.5, mass: 180, waterTemp: 930 }), /between 50 and 100/);
// Round 5 uses the AeroPress dose (15 g); round 4 the Clever Dripper's 16 g.
assert.strictEqual(g.saveMeasurement('A1', 'Pat', 5, { tds: 1.5, mass: 180 }).pe, 18);
assert.strictEqual(g.saveMeasurement('A1', 'Pat', 4, { tds: 1.5, mass: 192 }).pe, 18);
tb = g.getTeamBrew('A1', 4);
assert.strictEqual(tb.draft, null, 'saving clears the live draft');
assert.strictEqual(tb.saved.pe, 18);
assert.strictEqual(tb.saved.savedBy, 'Pat');

// Reflections and brew-off round-trip.
g.saveReflection('A1', 'Pat', 1, 'pattern', 'Finer grind, more extraction');
g.saveBrewOff('A1', 'Pat', { Equipment: 'AeroPress', 'Dose (g)': '15', 'TDS (%)': '1.4', 'Brew mass (g)': '190' });
const pat = g.getMyState('A1', 'pat');
assert.strictEqual(pat.reflections['1:pattern'], 'Finer grind, more extraction');
assert.strictEqual(pat.brewOff.Equipment, 'AeroPress');
assert.strictEqual(pat.brewOff['PE (%)'], '17.7');

// Instructor sets teams per group; saved results stay; removed codes can't join.
const before = sheets.Measurements.getLastRow();
ins = g.instructorSetTeamCounts(key, { A: 3, B: 4, C: 3, D: 3 });
assert.strictEqual(ins.teamCounts.A, 3);
assert.strictEqual(ins.teamCounts.B, 4);
assert.strictEqual(Object.keys(ins.teams).length, 13);
assert.strictEqual(sheets.Measurements.getLastRow(), before);
assert.throws(() => g.join('A4', 'Pat'), /not on the list/);
assert.strictEqual(g.join('B4', 'Pat').group, 'B');
assert.throws(() => g.instructorSetTeamCounts(key, { A: 11 }), /whole number from 0 to 10/);
assert.throws(() => g.instructorSetTeamCounts(key, { A: 2.5 }), /whole number from 0 to 10/);
assert.throws(() => g.instructorSetTeamCounts(key, { A: -1 }), /whole number from 0 to 10/);
assert.strictEqual(g.instructorSetTeamCounts(key, { A: 10 }).teamCounts.A, 10);
assert.strictEqual(g.instructorSetTeamCounts(key, { A: 3, B: '', C: 3, D: 3 }).teamCounts.B, 4, 'a blank box keeps the teams');
const cards = g.getCardsData();
assert.strictEqual(cards.teams.map((t) => t.team).join(), 'A1,A2,A3,B1,B2,B3,B4,C1,C2,C3,D1,D2,D3');
assert.ok(g.doGet({ parameter: { view: 'cards' } }).html.includes('Table cards'));
// 0 teams removes a group: phones, tasting, class numbers and rankings leave it out; a number above 0 brings it back.
{
  const st = g.instructorSetTeamCounts(key, { A: 3, B: 3, C: 0, D: 3 });
  assert.strictEqual(st.teamCounts.C, 0);
  assert.strictEqual(st.activeGroups.join(), 'A,B,D');
  assert.ok(!g.getWorkshop().groups.C, 'phones no longer get group C');
  assert.ok(!Object.keys(g.getWorkshop().teams).some((t) => t[0] === 'C'));
  assert.throws(() => g.join('C1', 'Pat'), /not on the list/);
  const sc = { Fragrance: 5, Acidity: 5, Flavor: 5, Body: 5, Aftertaste: 5, Balance: 5 };
  assert.throws(() => g.saveTasting('A1', 'Pat', 1, 'C', { scores: sc }), /not part of this workshop/);
  assert.ok(!st.liveRankings[1].some((x) => x.group === 'C'), 'no ranking entry for C');
  assert.ok(!g.getClassMeasurements(2).groups.some((x) => x.group === 'C'));
  g.forget_(['cm:1', 'cm:2']);
  assert.ok(g.instructorSetTeamCounts(key, { C: 2 }).activeGroups.includes('C'), 'group C can come back');
}
g.instructorSetTeamCounts(key, { A: 4, B: 4, C: 4, D: 4 });

// "Start a new workshop" on the instructor page: backs up, then empties the results; setup stays.
const tastingRows = sheets.Tasting.getLastRow() - 1;
assert.ok(tastingRows > 0);
g.instructorSetRound(key, 2, 'open', false);
const cfgRow = sheets.Config._rows.findIndex((r) => r[0] === 'Saving open');
sheets.Config._rows[cfgRow][1] = false;
const pre = g.instructorState(key);
assert.ok(pre.resultRows.total >= tastingRows && pre.resultRows.Tasting === tastingRows, 'instructor sees how many entries there are');
assert.deepStrictEqual(Array.from(pre.backups), [], 'no backups yet');
assert.throws(() => g.instructorStartNewWorkshop(key), /Not confirmed/, 'needs the confirm word');
assert.throws(() => g.instructorStartNewWorkshop('wrong-key-wrong-key', 'NEW WORKSHOP'), /not valid/);
assert.strictEqual(sheets.Tasting.getLastRow() - 1, tastingRows, 'nothing wiped by refused requests');
const viaApi = JSON.parse(g.doPost({ postData: { contents: JSON.stringify({ fn: 'instructorStartNewWorkshop', args: [key, 'NEW WORKSHOP'] }) } }).text);
assert.ok(viaApi.ok, 'API new workshop: ' + viaApi.error);
const nw = viaApi.result;
assert.strictEqual(nw.justCleared.backup.rows, pre.resultRows.total);
assert.strictEqual(created.length, 1, 'one backup Sheet made');
const bk = created[0];
assert.deepStrictEqual(bk.getSheets().map((t) => t.getName()), ['Measurements', 'Tasting', 'Reflections', 'BrewOff', 'Rankings'], 'backup has the results tabs only');
assert.strictEqual(bk.getSheetByName('Tasting').getLastRow() - 1, tastingRows, 'backup keeps every tasting row');
assert.strictEqual(nw.resultRows.total, 0, 'results emptied');
['Measurements', 'Tasting', 'Reflections', 'BrewOff', 'Rankings'].forEach((t) => assert.strictEqual(sheets[t].getLastRow(), 1, t + ' emptied, header kept'));
assert.strictEqual(nw.backups.length, 1);
assert.strictEqual(nw.backups[0].url, bk.getUrl(), 'backup listed for the instructor');
assert.strictEqual(sheets.Backups.getLastRow(), 2, 'Backups tab notes it');
assert.deepStrictEqual(nw.rounds.map((r) => r.open), [true, false, false, false, false], 'only round 1 open');
assert.ok(nw.rounds.every((r) => !r.revealed), 'no ranking shown');
assert.strictEqual(g.readConfig_().savingOpen, true, 'saving switched back on');
assert.strictEqual(sheets.Teams.getLastRow(), 17, 'teams kept');
assert.strictEqual(sheets.Settings.getLastRow(), 21, 'settings kept');
assert.strictEqual(g.getTeamBrew('A1', 1).recorder, '', 'recorders forgotten');
assert.strictEqual(g.join('C3', 'Noa', 'phone-9').nameTaken, undefined, 'joined names forgotten');
assert.strictEqual(g.instructorState(key).liveRankings[1].reduce((s, x) => s + x.votes, 0), 0);
// New saves land at the top again (row counters reset).
g.saveMeasurement('A1', 'Pat', 1, { tds: 1.3, mass: 205, brewTime: '4:00', waterTemp: 94 });
assert.strictEqual(sheets.Measurements.getLastRow(), 2, 'first new save goes in row 2');

// The Sheet menu does the same; with nothing new to keep it makes no empty backup.
g.SpreadsheetApp.getUi = () => ({ alert: () => 'OK', ButtonSet: { OK_CANCEL: 1 }, Button: { OK: 'OK' } });
sheets.Measurements.deleteRows(2, 1);
g.clearResults();
assert.strictEqual(created.length, 1, 'no backup when there is nothing to save');
assert.strictEqual(sheets.Tasting.getLastRow(), 1);
assert.strictEqual(g.getStatus().rounds[0].revealed, false);
assert.strictEqual(sheets.Teams.getLastRow(), 17);

// JSON API used by the GitHub Pages copies.
const api = (fn, args) => JSON.parse(g.doPost({ postData: { contents: JSON.stringify({ fn, args }) } }).text);
assert.ok(api('getWorkshop', []).ok, 'API getWorkshop');
assert.strictEqual(api('instructorState', ['wrong-key-wrong-key']).ok, false, 'API checks instructor key');
assert.ok(api('instructorState', [key]).ok, 'API instructor with key');
assert.match(api('setupWorkshop', []).error, /Unknown request/, 'API refuses other functions');
assert.match(api('readConfig_', []).error, /Unknown request/);
assert.ok(api('getTeamBrew', ['A1', 1]).ok, 'API live brew view');
assert.strictEqual(g.getCardsData().url, g.SITE_URL, 'QR codes use the hosted pages');
assert.ok(g.instructorUrl_().startsWith(g.SITE_URL + 'instructor.html?k='));
// Which team's cup was tasted (one cup per group at each station).
{
  const { ctx: h, sheets: sh } = load();
  h.setupWorkshop();
  assert.ok(h.getWorkshop().teams.B2 === 'B', 'getWorkshop lists the teams');
  const sc = { Fragrance: 7, Acidity: 7, Flavor: 7, Body: 7, Aftertaste: 7, Balance: 7 };
  // An older Sheet without the column: it is added the first time a cup is saved.
  const head = sh.Tasting.getRange(1, 1, 1, sh.Tasting.getLastColumn()).getValues()[0];
  const at = head.indexOf('Cup from team');
  assert.ok(at >= 0, 'new Sheets have the column');
  sh.Tasting.getRange(1, at + 1).setValue('');
  h.forget_(['head:Tasting']);
  h.saveTasting('A1', 'Kim', 1, 'B', { tds: 1.4, scores: sc, cup: 'b2' });
  const head2 = sh.Tasting.getRange(1, 1, 1, sh.Tasting.getLastColumn()).getValues()[0].map(String);
  const col = head2.lastIndexOf('Cup from team');
  assert.ok(col >= 0, 'missing column added to an older Sheet');
  assert.strictEqual(sh.Tasting.getRange(2, col + 1).getValues()[0][0], 'B2');
  assert.strictEqual(h.getMyState('A1', 'Kim').tastings['1:B'].cup, 'B2');
  assert.throws(() => h.saveTasting('A1', 'Kim', 1, 'B', { scores: sc, cup: 'C1' }), /not in group B/);
  h.saveTasting('A1', 'Kim', 1, 'C', { scores: sc });  // no cup chosen still saves
}
console.log('All server tests passed.');
