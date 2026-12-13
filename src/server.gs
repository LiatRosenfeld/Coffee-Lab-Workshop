/**
 * Coffee Lab Experience: workshop web app (server side).
 *
 * This script is bound to the workshop Google Sheet. It serves the phone app
 * (Index.html) and the instructor page (Instructor.html), and reads and writes
 * the Sheet's tabs. Tabs and their headers are created by setupWorkshop() in
 * Setup.gs.
 */

var TAB = {
  CONFIG: 'Config',
  ROUNDS: 'Rounds',
  GROUPS: 'Groups',
  SETTINGS: 'Settings',
  TEAMS: 'Teams',
  MEASUREMENTS: 'Measurements',
  TASTING: 'Tasting',
  REFLECTIONS: 'Reflections',
  BREWOFF: 'BrewOff',
  RANKINGS: 'Rankings'
};

var CATEGORIES = ['Fragrance', 'Acidity', 'Flavor', 'Body', 'Aftertaste', 'Balance'];

var HEADERS = {
  Measurements: ['Saved at', 'Team', 'Group', 'Round', 'Setting', 'TDS (%)', 'Brew mass (g)', 'Dose (g)', 'PE (%)', 'Brew time', 'Water temp (C)', 'Saved by'],
  Tasting: ['Saved at', 'Taster', 'Team', 'Taster group', 'Round', 'Group tasted', 'Setting tasted', 'TDS (%)'].concat(CATEGORIES).concat(['Total', 'Notes', 'Cup from team']),
  Reflections: ['Saved at', 'Name', 'Team', 'Round', 'Question', 'Answer'],
  BrewOff: ['Saved at', 'Name', 'Team', 'Equipment', 'Grind', 'Filter', 'Dose (g)', 'Water (g)', 'Temp (C)', 'Time (min)', 'Roast', 'Why', 'TDS (%)', 'Brew mass (g)', 'PE (%)', 'Blind votes', 'Final ranking', 'Next time'],
  Rankings: ['Round', 'Rank', 'Group', 'Setting', 'Votes'].concat(CATEGORIES.map(function (c) { return c + ' avg'; })).concat(['Total avg (of 60)', 'Total sum', 'Computed at'])
};

/* ---------- Web entry ---------- */

// The web app's fixed /exec link. The pages call it as a JSON API (see doPost).
// ScriptApp.getService().getUrl() can return a dead link from the Sheet menu, so the real one is kept here.
// If you set the app up again with a new deployment, put its /exec link here (or leave it empty to auto-detect).
var APP_URL = 'https://script.google.com/macros/s/AKfycbwopgP2GzWvDryJv9EX8Tg-oKq66Ec5RDZZTYIgxT9iCv38S0K3BaM8vWJUucIuX2LPXg/exec';

// Where the pages are hosted (GitHub Pages, built from docs/ by tools/build.js). This is the link in the QR codes.
// Pages on script.google.com fail with "unable to open the file" for people signed in to several Google
// accounts, so participants use these copies instead. Leave it empty to use the Apps Script pages.
var SITE_URL = 'https://liatrosenfeld.github.io/Coffee-Lab-Workshop/';

function appUrl_() {
  if (APP_URL) return APP_URL;
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}

/** The participant link (the one in the QR codes). */
function participantUrl_() { return SITE_URL || appUrl_(); }

function cardsUrl_() {
  if (SITE_URL) return SITE_URL + 'cards.html';
  var url = appUrl_();
  return url ? url + '?view=cards' : '';
}

function doGet(e) {
  var view = (e && e.parameter && e.parameter.view) || '';
  var file = view === 'cards' ? 'Cards' : 'Index';
  var html = PAGE_HTML[file];
  // The instructor page needs the secret key from the Config tab in the link (?view=instructor&k=...).
  // Without the right key the participant app is shown instead.
  if (view === 'instructor' && isInstructorKey_(e.parameter.k)) {
    html = PAGE_HTML.Instructor.replace('__INSTRUCTOR_KEY__', String(e.parameter.k).trim());
  }
  var cfg = readConfig_();
  return HtmlService.createHtmlOutput(html)
    .setTitle(cfg.workshopName || 'Coffee Lab')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/* ---------- JSON API for the hosted pages ---------- */

function apiFunctions_() {
  return { getWorkshop: getWorkshop, join: join, getMyState: getMyState, saveMeasurement: saveMeasurement,
    saveTasting: saveTasting, saveReflection: saveReflection, saveBrewOff: saveBrewOff, getStatus: getStatus,
    getCardsData: getCardsData, getTeamBrew: getTeamBrew, getClassMeasurements: getClassMeasurements, claimRecorder: claimRecorder, pushBrewDraft: pushBrewDraft,
    instructorState: instructorState, instructorSetRound: instructorSetRound,
    instructorRefreshRanking: instructorRefreshRanking, instructorSetTeamCounts: instructorSetTeamCounts,
    instructorStartNewWorkshop: instructorStartNewWorkshop, instructorSetRoundsInUse: instructorSetRoundsInUse };
}

/** Body: {"fn": "getWorkshop", "args": [...]}. Answer: {"ok": true, "result": ...} or {"ok": false, "error": "..."}. */
function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var fns = apiFunctions_();
    var fn = Object.prototype.hasOwnProperty.call(fns, req.fn) ? fns[req.fn] : null;
    if (!fn) throw new Error('Unknown request.');
    out = { ok: true, result: fn.apply(null, Array.isArray(req.args) ? req.args : []) };
  } catch (err) {
    out = { ok: false, error: (err && err.message) || String(err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- Sheet helpers ---------- */

function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function sheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('The Sheet has no "' + name + '" tab. Run Coffee Lab > Set up workshop tabs.');
  return sh;
}

/** Reads a tab into an array of objects keyed by its header row. */
function readTable_(name) {
  var values = sheet_(name).getDataRange().getValues();
  if (values.length < 2) return [];
  var head = values[0].map(function (h) { return String(h).trim(); });
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    if (row.join('') === '') continue;
    var o = { _row: r + 1 };
    for (var c = 0; c < head.length; c++) if (head[c]) o[head[c]] = row[c];
    out.push(o);
  }
  return out;
}

/*
 * Speed: with 48 phones at once, every Sheet read counts. The setup tabs (Config, Rounds, Groups, Settings,
 * Teams), revealed rankings and each tab's header row are kept in the script cache, so polling and saving
 * do not read them from the Sheet each time. Instructor actions and edits in the Sheet (onEdit) clear the
 * cache at once; otherwise it refreshes itself after a minute.
 */
var CACHE_V = 'v2:';
var SETUP_KEYS = ['config', 'rounds', 'groups', 'teams', 'rankings'];
/*
 * The setup values live under a "generation" number kept in Script Properties. Changing a setting starts a new
 * generation, so a phone's status check that read the Sheet just before Reveal can't put the old answer back
 * under the new name: the next check reads the Sheet again.
 */
var gen__ = null;
var genCount__ = 0;
function gen_() {
  if (gen__ === null) { try { gen__ = PropertiesService.getScriptProperties().getProperty('cacheGen') || '0'; } catch (e) { gen__ = '0'; } }
  return gen__;
}
function cacheKey_(key) { return CACHE_V + (SETUP_KEYS.indexOf(key) >= 0 ? 'g' + gen_() + ':' : '') + key; }
function cached_(key, ttl, build) {
  var cache = CacheService.getScriptCache();
  var ck = cacheKey_(key);
  var hit = null;
  try { hit = cache.get(ck); } catch (e) { hit = null; }
  if (hit) { try { return JSON.parse(hit); } catch (e) { /* rebuild */ } }
  var val = build();
  try { var str = JSON.stringify(val); if (str.length < 90000) cache.put(ck, str, ttl); } catch (e) { /* too big or cache busy: fine */ }
  return val;
}
function forget_(keys) {
  var cache = CacheService.getScriptCache();
  if (keys.some(function (k) { return SETUP_KEYS.indexOf(k) >= 0; })) {
    try { SpreadsheetApp.flush(); } catch (e) { /* make the change visible before the new generation starts */ }
    // Time + a counter + a long random part, so two changes in the same millisecond never reuse a generation
    // (a reused one could bring back cached values from before, e.g. a ranking that was just hidden).
    genCount__ += 1;
    gen__ = Date.now() + '-' + genCount__ + '-' + Math.random().toString(36).slice(2, 10);
    try { PropertiesService.getScriptProperties().setProperty('cacheGen', gen__); } catch (e) { /* ignore */ }
  }
  keys.forEach(function (k) { if (SETUP_KEYS.indexOf(k) < 0) { try { cache.remove(CACHE_V + k); } catch (e) { /* ignore */ } } });
}
/** Clears every cached setup tab and header row (after setup or an edit in the Sheet). */
function forgetSetup_() {
  forget_(SETUP_KEYS.concat(Object.keys(TAB).map(function (k) { return 'head:' + TAB[k]; })).concat(['cm:1', 'cm:2', 'cm:3', 'cm:4']));
}

/*
 * Saving rows. Many phones save at the same moment, and Sheets' appendRow can put two of them on the same row
 * (one is lost without an error). So each save first takes the next free row number under a very short lock
 * (a counter in Script Properties, "row:Tasting"), then writes its own row outside the lock. No two saves share
 * a row, and saves don't wait for each other's writing. Clear results resets the counters.
 */
var RESERVED_TABS = { Measurements: true, Tasting: true, Reflections: true, BrewOff: true };
function appendRow_(name, obj) {
  var sh = sheet_(name);
  var head = cached_('head:' + name, 21600, function () { return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String); });
  // A column added in a newer version (e.g. "Cup from team") is added to an older Sheet's header row the first time it is needed.
  var missing = (HEADERS[name] || []).filter(function (h) { return obj[h] !== undefined && obj[h] !== '' && head.indexOf(h) < 0; });
  if (missing.length) {
    head = withLock_(function () {
      var h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
      missing.forEach(function (m) { if (h.indexOf(m) < 0) { var cell = sh.getRange(1, h.length + 1); cell.setValue(m); cell.setFontWeight('bold'); h.push(m); } });
      return h;
    });
    forget_(['head:' + name]);
  }
  var row = [head.map(function (h) { return obj[h] === undefined ? '' : obj[h]; })];
  if (!RESERVED_TABS[name]) { sh.appendRow(row[0]); return; }
  var floor = sh.getLastRow() + 1;
  var at = withLock_(function () {
    var props = PropertiesService.getScriptProperties();
    var next = Math.max(Number(props.getProperty('row:' + name)) || 0, floor);
    props.setProperty('row:' + name, String(next + 1));
    return next;
  });
  for (var tries = 0; ; tries++) {
    try {
      if (at > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), Math.max(200, at - sh.getMaxRows() + 50));
      sh.getRange(at, 1, 1, head.length).setValues(row);
      return;
    } catch (e) {
      if (tries >= 2) throw e;
      Utilities.sleep(300 + Math.floor(Math.random() * 400));
    }
  }
}

function bool_(v) { return v === true || String(v).trim().toUpperCase() === 'TRUE' || String(v).trim().toUpperCase() === 'YES'; }
function norm_(s) { return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase(); }
function num_(v) { var n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; }
function round1_(n) { return Math.round(n * 10) / 10; }

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('The lab is busy right now. Try again later.');
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ---------- Config ---------- */

function readConfig_() { return cached_('config', 60, readConfigSheet_); }
function readConfigSheet_() {
  var cfg = { workshopName: 'The Coffee Lab Experience', instructorKey: '', savingOpen: true };
  try {
    readTable_(TAB.CONFIG).forEach(function (r) {
      var k = norm_(r['Setting']);
      if (k === 'workshop name') cfg.workshopName = String(r['Value']);
      if (k === 'instructor key') cfg.instructorKey = String(r['Value']).trim();
      if (k === 'saving open') cfg.savingOpen = bool_(r['Value']);
    });
  } catch (err) { /* tabs not set up yet */ }
  return cfg;
}

/*
 * One-time changes to an existing Sheet's setup tabs, each run once (remembered in Script Properties).
 * mig:r4steep3 (12/12): the round 4 AeroPress steep is 3 minutes (was 1.5), in the recipe and every group's timer.
 */
function migrateSetup_() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('mig:r4steep3')) migrateR4Steep_(props);
  if (!props.getProperty('mig:r5aeropress')) migrateR5AeroPress_(props);
}
function migrateR4Steep_(props) {
  try {
    var rounds = sheet_(TAB.ROUNDS), rv = rounds.getDataRange().getValues(), rh = rv[0].map(function (h) { return String(h).trim(); });
    var rc = rh.indexOf('Round'), recipe = rh.indexOf('Recipe');
    for (var i = 1; i < rv.length; i++) {
      if (Number(rv[i][rc]) === 4 && recipe >= 0 && /1\.5 min steep/.test(String(rv[i][recipe]))) {
        rounds.getRange(i + 1, recipe + 1).setValue(String(rv[i][recipe]).replace(/1\.5 min steep/, '3 min steep'));
      }
    }
    var set = sheet_(TAB.SETTINGS), sv = set.getDataRange().getValues(), sh = sv[0].map(function (h) { return String(h).trim(); });
    var sr = sh.indexOf('Round'), st = sh.indexOf('Timer (s)');
    for (var j = 1; j < sv.length; j++) {
      if (Number(sv[j][sr]) === 4 && st >= 0 && Number(sv[j][st]) === 90) set.getRange(j + 1, st + 1).setValue(180);
    }
    props.setProperty('mig:r4steep3', new Date().toISOString());
    forget_(['rounds', 'groups']);
  } catch (e) { /* a Sheet without these tabs is handled by the readers */ }
}
/*
 * mig:r5aeropress (12/12): the AeroPress round moves to round 5 (closed, ranking hidden) with the same filters and its
 * 3 min timer. Round 4 becomes paper vs metal on the Clever Dripper with round 1's recipe and a medium grind (4 min timer).
 * Adds the "In use" column (every round in use) if the Rounds tab has none.
 */
var ROUND4_CLEVER_RECIPE = 'Clever Dripper\n16 g coffee / 240 g water\n94 °C water\nMedium grind\nRoast level: City+ (medium)\n4 min contact time\nVariable: filter (paper or metal)';
function migrateR5AeroPress_(props) {
  try {
    var rounds = sheet_(TAB.ROUNDS), rv = rounds.getDataRange().getValues(), rh = rv[0].map(function (h) { return String(h).trim(); });
    var col = function (name) { return rh.indexOf(name); };
    var i4 = -1, has5 = false;
    for (var i = 1; i < rv.length; i++) { if (Number(rv[i][col('Round')]) === 4) i4 = i; if (Number(rv[i][col('Round')]) === 5) has5 = true; }
    if (i4 > 0 && !has5 && /aeropress/i.test(String(rv[i4][col('Recipe')]))) {
      // Round 5 = the old round 4, closed and hidden.
      var r5 = rv[i4].slice();
      r5[col('Round')] = 5;
      if (col('Title') >= 0) r5[col('Title')] = 'AeroPress filters';
      if (col('Open') >= 0) r5[col('Open')] = false;
      if (col('Results revealed') >= 0) r5[col('Results revealed')] = false;
      rounds.getRange(rv.length + 1, 1, 1, r5.length).setValues([r5]);
      // Round 4 = Clever Dripper, round 1's recipe, medium grind.
      if (col('Title') >= 0) rounds.getRange(i4 + 1, col('Title') + 1).setValue('Filter materials');
      rounds.getRange(i4 + 1, col('Recipe') + 1).setValue(ROUND4_CLEVER_RECIPE);
      if (col('Dose (g)') >= 0) rounds.getRange(i4 + 1, col('Dose (g)') + 1).setValue(16);
      if (col('Water temp (C)') >= 0) rounds.getRange(i4 + 1, col('Water temp (C)') + 1).setValue(94);
      // Settings: round 5 copies round 4's filters with the 3 min AeroPress timer; round 4 gets the 4 min Clever Dripper timer.
      var set = sheet_(TAB.SETTINGS), sv = set.getDataRange().getValues(), sh = sv[0].map(function (h) { return String(h).trim(); });
      var sr = sh.indexOf('Round'), st = sh.indexOf('Timer (s)'), add = [];
      for (var j = 1; j < sv.length; j++) {
        if (Number(sv[j][sr]) !== 4) continue;
        var row = sv[j].slice(); row[sr] = 5; if (st >= 0) row[st] = 180; add.push(row);
        if (st >= 0) set.getRange(j + 1, st + 1).setValue(240);
      }
      if (add.length) set.getRange(sv.length + 1, 1, add.length, add[0].length).setValues(add);
    }
    // The "In use" column: every round in use until the instructor chooses.
    if (col('In use') < 0) {
      var n = rounds.getLastRow(), c = rounds.getLastColumn() + 1;
      rounds.getRange(1, c).setValue('In use');
      if (n > 1) rounds.getRange(2, c, n - 1, 1).setValues(Array.apply(null, Array(n - 1)).map(function () { return [true]; }));
    }
    props.setProperty('mig:r5aeropress', new Date().toISOString());
    forget_(['rounds', 'groups']);
  } catch (e) { /* a Sheet without these tabs is handled by the readers */ }
}

function readRounds_() { return cached_('rounds', 60, readRoundsSheet_); }
/** The rounds this workshop runs (chosen on the instructor page). Phones, tasting and rankings only see these. */
function activeRounds_() {
  var all = readRounds_();
  var used = all.filter(function (r) { return r.inUse; });
  return used.length ? used : all;
}
function readRoundsSheet_() {
  migrateSetup_();
  return readTable_(TAB.ROUNDS).map(function (r) {
    return {
      round: Number(r['Round']),
      title: String(r['Title']),
      variable: String(r['Variable']),
      science: String(r['Science']),
      recipe: String(r['Recipe']).split('\n').filter(String),
      dose: num_(r['Dose (g)']),
      waterTemp: num_(r['Water temp (C)']),
      open: bool_(r['Open']),
      revealed: bool_(r['Results revealed']),
      // Rounds the instructor chose for this workshop. A blank cell (or an old Sheet without the column) counts as in use.
      inUse: r['In use'] === undefined || String(r['In use']).trim() === '' ? true : bool_(r['In use']),
      _row: r._row
    };
  }).sort(function (a, b) { return a.round - b.round; });
}

/** Groups with their per-round settings: {A: {color, rounds: {1: {setting, timer}}}} */
function readGroups_() { return cached_('groups', 60, readGroupsSheet_); }
/** The groups that take part today: a group set to 0 teams on the instructor page is left out everywhere (phones, tasting, rankings). */
function activeGroups_() {
  var groups = readGroups_();
  var counts = teamCounts_(groups, readTeams_());
  var out = {};
  Object.keys(groups).forEach(function (g) { if (counts[g] > 0) out[g] = groups[g]; });
  return Object.keys(out).length ? out : groups;
}
function readGroupsSheet_() {
  migrateSetup_();
  var groups = {};
  readTable_(TAB.GROUPS).forEach(function (r) {
    var g = String(r['Group']).trim().toUpperCase();
    if (g) groups[g] = { id: g, color: String(r['Color'] || '#6b4f3a'), rounds: {} };
  });
  readTable_(TAB.SETTINGS).forEach(function (r) {
    var g = String(r['Group']).trim().toUpperCase();
    if (!groups[g]) return;
    groups[g].rounds[Number(r['Round'])] = { setting: String(r['Setting']), timer: num_(r['Timer (s)']) || 0 };
  });
  return groups;
}

function readTeams_() { return cached_('teams', 60, readTeamsSheet_); }
function readTeamsSheet_() {
  var teams = {};
  readTable_(TAB.TEAMS).forEach(function (r) {
    var t = String(r['Team']).trim().toUpperCase();
    if (t) teams[t] = String(r['Group']).trim().toUpperCase();
  });
  return teams;
}

/** Everything the phone needs that is not anyone's data. */
function getWorkshop() {
  var cfg = readConfig_();
  return {
    workshopName: cfg.workshopName,
    savingOpen: cfg.savingOpen,
    workshopId: workshopId_(),
    categories: CATEGORIES,
    rounds: activeRounds_().map(function (r) { delete r._row; return r; }),
    groups: activeGroups_(),
    teams: readTeams_()
  };
}

/** Changes each time the instructor starts a new workshop, so phones joined to the old one go back to the welcome screen. */
function workshopId_() {
  try { return PropertiesService.getScriptProperties().getProperty('workshopId') || ''; } catch (e) { return ''; }
}

/* ---------- Participant API ---------- */

function teamGroup_(team) {
  var t = String(team || '').trim().toUpperCase();
  var g = readTeams_()[t];
  if (!g) throw new Error('Team code "' + t + '" is not on the list. Check the card on your table.');
  return { team: t, group: g };
}

function requireName_(name) {
  var n = String(name || '').trim().replace(/\s+/g, ' ');
  if (n.length < 2) throw new Error('Please type your name.');
  if (n.length > 60) n = n.slice(0, 60);
  return n;
}

function requireOpen_(round) {
  var cfg = readConfig_();
  if (!cfg.savingOpen) throw new Error('Saving is closed for this workshop.');
  var r = readRounds_().filter(function (x) { return x.round === Number(round); })[0];
  if (!r) throw new Error('Unknown round ' + round + '.');
  if (!r.open) throw new Error('Round ' + round + ' is closed right now. Your instructor can open it again.');
  return r;
}

/**
 * Joining a team. Two different people must not share a name on one team (their tasting cards would merge),
 * so each phone sends a random device id. If another phone already joined this team with the same name,
 * the answer says nameTaken, and the phone asks: "That's me on another phone" (same = true) or pick another name.
 * The ids live in Script Properties ("who:A2:maya"); the Sheet is unchanged.
 */
function join(team, name, deviceId, same) {
  var tg = teamGroup_(team);
  var who = requireName_(name);
  var dev = String(deviceId || '').slice(0, 64);
  if (!dev) return tg;
  return withLock_(function () {
    var props = PropertiesService.getScriptProperties();
    var key = 'who:' + teamKey_(tg.team) + ':' + norm_(who).slice(0, 60);
    var cur = props.getProperty(key);
    if (cur && cur !== dev && !same) return { team: tg.team, group: tg.group, nameTaken: true };
    if (cur !== dev) props.setProperty(key, dev);
    return tg;
  });
}

/** The team's own measurements, this person's tastings, reflections and brew-off, and revealed rankings. */
function getMyState(team, name) {
  var tg = teamGroup_(team);
  var me = norm_(name);
  var meas = {};
  readTable_(TAB.MEASUREMENTS).forEach(function (r) {
    if (String(r['Team']).toUpperCase() !== tg.team) return;
    meas[Number(r['Round'])] = {
      tds: r['TDS (%)'], mass: r['Brew mass (g)'], pe: r['PE (%)'],
      brewTime: brewMinutes_(r['Brew time']), waterTemp: r['Water temp (C)'], savedBy: String(r['Saved by']),
      savedAt: stamp_(r['Saved at'])
    };
  });
  var tast = {};
  readTable_(TAB.TASTING).forEach(function (r) {
    if (String(r['Team']).toUpperCase() !== tg.team || norm_(r['Taster']) !== me) return;
    var key = Number(r['Round']) + ':' + String(r['Group tasted']).toUpperCase();
    var scores = {};
    CATEGORIES.forEach(function (c) { scores[c] = Number(r[c]); });
    tast[key] = { tds: r['TDS (%)'], scores: scores, notes: String(r['Notes']), cup: String(r['Cup from team'] || ''), savedAt: stamp_(r['Saved at']) };
  });
  var refl = {};
  readTable_(TAB.REFLECTIONS).forEach(function (r) {
    if (String(r['Team']).toUpperCase() !== tg.team || norm_(r['Name']) !== me) return;
    refl[String(r['Round']) + ':' + String(r['Question'])] = String(r['Answer']);
  });
  var brew = null;
  readTable_(TAB.BREWOFF).forEach(function (r) {
    if (String(r['Team']).toUpperCase() !== tg.team || norm_(r['Name']) !== me) return;
    brew = {};
    HEADERS.BrewOff.slice(3).forEach(function (h) { brew[h] = r[h] instanceof Date ? '' : String(r[h]); });
  });
  return { team: tg.team, group: tg.group, measurements: meas, tastings: tast, reflections: refl, brewOff: brew, rankings: getRevealedRankings() };
}

/**
 * Brew time in minutes, as a number (4, 1.5, 12). Accepts "4", "1.5", "4 min" or "m:ss" like "1:30".
 * Older rows may hold a Date: Sheets turned typed "4:00" into a time of day (4 hours), which meant 4 minutes.
 */
function brewMinutes_(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return Math.round((v.getHours() + v.getMinutes() / 60) * 2) / 2;
  var s = String(v).trim();
  var m = s.match(/^(\d+):(\d{1,2})/);
  if (m) return round2_(Number(m[1]) + Number(m[2]) / 60);
  // A date saved as text, like "Sat Dec 30 1899 04:00:00 GMT-0800": its hours:minutes are the minutes:seconds typed.
  var t = /\d{4}/.test(s) && s.match(/(\d{1,2}):(\d{2})(:\d{2})?/);
  if (t) return Math.round((Number(t[1]) + Number(t[2]) / 60) * 2) / 2;
  if (!/^\d+([.,]\d+)?(\s*min)?$/i.test(s)) return '';
  var n = num_(s);
  return n === null || n < 0 || n > 120 ? '' : round2_(n);
}
function round2_(n) { return Math.round(n * 100) / 100; }

function stamp_(d) { return d instanceof Date ? d.getTime() : null; }

function saveMeasurement(team, name, round, data) {
  var tg = teamGroup_(team);
  var who = requireName_(name);
  var r = requireOpen_(round);
  var rec = recorder_(tg.team);
  if (rec && norm_(rec.name) !== norm_(who)) throw new Error(rec.name + ' is recording for your team. Tap "Take over" to record instead.');
  var tds = num_(data.tds), mass = num_(data.mass);
  // Same hard limits as the phone app (src/Index.html LIMITS); the app also warns about unusual values before saving.
  if (tds === null || tds < 0.3 || tds > 4) throw new Error('TDS should be a number between 0.3 and 4, like 1.30.');
  if (mass === null || mass < 50 || mass > 400) throw new Error('Brew mass should be in grams, between 50 and 400 (like 210).');
  var temp = num_(data.waterTemp);
  if (temp !== null && (temp < 50 || temp > 100)) throw new Error('Water temperature should be in °C, between 50 and 100 (like 94).');
  var pe = r.dose ? round1_(tds * mass / r.dose) : '';
  var groups = readGroups_();
  var setting = ((groups[tg.group] || {}).rounds || {})[r.round];
  return (function () {
    appendRow_(TAB.MEASUREMENTS, {
      'Saved at': new Date(), 'Team': tg.team, 'Group': tg.group, 'Round': r.round,
      'Setting': setting ? setting.setting : '', 'TDS (%)': tds, 'Brew mass (g)': mass, 'Dose (g)': r.dose,
      'PE (%)': pe, 'Brew time': brewMinutes_(data.brewTime), 'Water temp (C)': num_(data.waterTemp) === null ? '' : num_(data.waterTemp),
      'Saved by': who
    });
    if (!rec) setRecorder_(tg.team, who);
    var savedAt = Date.now();
    var cache = CacheService.getScriptCache();
    cache.put(liveKey_('saved', tg.team, r.round), JSON.stringify({ tds: tds, mass: mass, pe: pe, brewTime: brewMinutes_(data.brewTime),
      waterTemp: num_(data.waterTemp) === null ? '' : num_(data.waterTemp), savedBy: who, savedAt: savedAt }), LIVE_TTL);
    cache.remove(liveKey_('draft', tg.team, r.round));
    forget_(['cm:' + r.round]);
    return { pe: pe, savedAt: savedAt };
  })();
}

/* ---------- One recorder per team, with a live view for teammates ----------
 * The recorder is kept in Script Properties ("rec:A2"), so it lasts across the workshop.
 * What the recorder is typing, and the team's last save, are kept in the script cache for 6 hours.
 * Teammates' phones poll getTeamBrew every few seconds; it never reads the Sheet, so it stays fast.
 * Nothing here changes the Sheet's tabs: saved measurements still go to the Measurements tab.
 */
var LIVE_TTL = 21600;

function teamKey_(team) { return String(team || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); }
function liveKey_(kind, team, round) { return kind + ':' + teamKey_(team) + ':' + (Number(round) || 0); }

function recorder_(team) {
  var v = PropertiesService.getScriptProperties().getProperty('rec:' + teamKey_(team));
  try { return v ? JSON.parse(v) : null; } catch (e) { return null; }
}

function setRecorder_(team, name) {
  PropertiesService.getScriptProperties().setProperty('rec:' + teamKey_(team), JSON.stringify({ name: name, since: Date.now() }));
}

/** Becomes the team's recorder if nobody is, or always when force is true (the "Take over" button). */
function claimRecorder(team, name, force) {
  var tg = teamGroup_(team);
  var who = requireName_(name);
  return withLock_(function () {
    var cur = recorder_(tg.team);
    if (cur && norm_(cur.name) !== norm_(who) && !force) return { recorder: cur.name, claimed: false };
    if (!cur || norm_(cur.name) !== norm_(who)) setRecorder_(tg.team, who);
    return { recorder: who, claimed: true };
  });
}

/** The recorder's phone sends what they are typing; teammates see it on their next poll. */
function pushBrewDraft(team, name, round, data) {
  var rec = recorder_(team);
  if (!rec || norm_(rec.name) !== norm_(name)) return { ok: false, recorder: rec ? rec.name : '' };
  var d = data || {};
  var clip = function (v) { return String(v == null ? '' : v).slice(0, 20); };
  CacheService.getScriptCache().put(liveKey_('draft', team, round),
    JSON.stringify({ tds: clip(d.tds), mass: clip(d.mass), brewTime: clip(d.brewTime), waterTemp: clip(d.waterTemp), by: rec.name, at: Date.now() }), LIVE_TTL);
  return { ok: true, recorder: rec.name };
}

/** Light call for teammates' phones: who records, what they are typing, and the last save. */
function getTeamBrew(team, round) {
  var rec = recorder_(team);
  var cache = CacheService.getScriptCache();
  var parse = function (v) { try { return v ? JSON.parse(v) : null; } catch (e) { return null; } };
  return { recorder: rec ? rec.name : '', draft: parse(cache.get(liveKey_('draft', team, round))), saved: parse(cache.get(liveKey_('saved', team, round))), now: Date.now() };
}

function saveTasting(team, name, round, groupTasted, data) {
  var tg = teamGroup_(team);
  var who = requireName_(name);
  var r = requireOpen_(round);
  var g = String(groupTasted || '').trim().toUpperCase();
  var groups = activeGroups_();
  if (!groups[g]) throw new Error('Group ' + g + ' is not part of this workshop.');
  var tt = num_(data.tds);
  if (String(data.tds == null ? '' : data.tds).trim() !== '' && (tt === null || tt < 0.3 || tt > 4)) throw new Error('Their TDS should be a number between 0.3 and 4, like 1.30.');
  // Each station holds one cup of the group: the taster says which team brewed it.
  var cup = String(data.cup || '').trim().toUpperCase();
  if (cup && readTeams_()[cup] !== g) throw new Error('Team ' + cup + ' is not in group ' + g + '.');
  var row = {
    'Cup from team': cup,
    'Saved at': new Date(), 'Taster': who, 'Team': tg.team, 'Taster group': tg.group, 'Round': r.round,
    'Group tasted': g, 'Setting tasted': (groups[g].rounds[r.round] || {}).setting || '',
    'TDS (%)': num_(data.tds) === null ? '' : num_(data.tds), 'Notes': String(data.notes || '').slice(0, 1000)
  };
  var total = 0;
  CATEGORIES.forEach(function (c) {
    var v = Math.round(Number((data.scores || {})[c]));
    if (!(v >= 1 && v <= 10)) throw new Error('Rate ' + c.toLowerCase() + ' from 1 to 10.');
    row[c] = v; total += v;
  });
  row['Total'] = total;
  appendRow_(TAB.TASTING, row);
  return { total: total, savedAt: Date.now() };
}

function saveReflection(team, name, round, question, answer) {
  var tg = teamGroup_(team);
  var who = requireName_(name);
  if (!readConfig_().savingOpen) throw new Error('Saving is closed for this workshop.');
  return (function () {
    appendRow_(TAB.REFLECTIONS, { 'Saved at': new Date(), 'Name': who, 'Team': tg.team, 'Round': String(round), 'Question': String(question).slice(0, 200), 'Answer': String(answer || '').slice(0, 2000) });
    return { savedAt: Date.now() };
  })();
}

function saveBrewOff(team, name, data) {
  var tg = teamGroup_(team);
  var who = requireName_(name);
  if (!readConfig_().savingOpen) throw new Error('Saving is closed for this workshop.');
  var row = { 'Saved at': new Date(), 'Name': who, 'Team': tg.team };
  HEADERS.BrewOff.slice(3).forEach(function (h) { row[h] = String((data || {})[h] || '').slice(0, 500); });
  var tds = num_(row['TDS (%)']), mass = num_(row['Brew mass (g)']), dose = num_(row['Dose (g)']);
  row['PE (%)'] = tds && mass && dose ? round1_(tds * mass / dose) : '';
  appendRow_(TAB.BREWOFF, row);
  return { pe: row['PE (%)'], savedAt: Date.now() };
}

/* ---------- Every group's brew measurements (shared with the whole class) ---------- */

/** Each team's latest measurements for one round, grouped, with group averages. Taste scores are not included. */
function getClassMeasurements(round) {
  return cached_('cm:' + (Number(round) || 0), 10, function () { return classMeasurementsSheet_(round); });
}
function classMeasurementsSheet_(round) {
  var n = Number(round);
  var groups = activeGroups_();
  var latest = {};
  readTable_(TAB.MEASUREMENTS).forEach(function (r) { if (Number(r['Round']) === n) latest[String(r['Team']).toUpperCase()] = r; });
  var out = {};
  Object.keys(groups).forEach(function (g) { out[g] = { group: g, setting: (groups[g].rounds[n] || {}).setting || '', teams: [] }; });
  Object.keys(latest).sort().forEach(function (t) {
    var r = latest[t], g = String(r['Group']).toUpperCase();
    if (!out[g]) return;
    out[g].teams.push({ team: t, tds: num_(r['TDS (%)']), mass: num_(r['Brew mass (g)']), pe: num_(r['PE (%)']), brewTime: brewMinutes_(r['Brew time']), waterTemp: num_(r['Water temp (C)']) });
  });
  var avg = function (list, k, d) {
    var v = list.map(function (x) { return x[k]; }).filter(function (x) { return typeof x === 'number' && isFinite(x); });
    if (!v.length) return null;
    var f = Math.pow(10, d);
    return Math.round(v.reduce(function (a, b) { return a + b; }, 0) / v.length * f) / f;
  };
  return { round: n, groups: Object.keys(out).sort().map(function (g) {
    var o = out[g];
    o.avg = { tds: avg(o.teams, 'tds', 2), mass: avg(o.teams, 'mass', 0), pe: avg(o.teams, 'pe', 1), brewTime: avg(o.teams, 'brewTime', 1), waterTemp: avg(o.teams, 'waterTemp', 0) };
    return o;
  }) };
}

/* ---------- Rankings ---------- */

/** Averages every taster's latest card per group for one round, ranked by average total. */
function computeRanking_(round, groups, tastingRows) {
  var latest = {};
  tastingRows.forEach(function (r) {
    if (Number(r['Round']) !== Number(round)) return;
    var key = norm_(r['Taster']) + '|' + String(r['Team']).toUpperCase() + '|' + String(r['Group tasted']).toUpperCase();
    var t = r['Saved at'] instanceof Date ? r['Saved at'].getTime() : r._row;
    if (!latest[key] || latest[key].t <= t) latest[key] = { t: t, r: r };
  });
  var agg = {};
  Object.keys(groups).forEach(function (g) {
    agg[g] = { group: g, setting: (groups[g].rounds[round] || {}).setting || '', votes: 0, sums: {}, total: 0 };
    CATEGORIES.forEach(function (c) { agg[g].sums[c] = 0; });
  });
  Object.keys(latest).forEach(function (k) {
    var r = latest[k].r, g = String(r['Group tasted']).toUpperCase();
    if (!agg[g]) return;
    agg[g].votes++;
    CATEGORIES.forEach(function (c) { var v = Number(r[c]) || 0; agg[g].sums[c] += v; agg[g].total += v; });
  });
  var list = Object.keys(agg).map(function (g) {
    var a = agg[g], n = a.votes;
    var avgs = {};
    CATEGORIES.forEach(function (c) { avgs[c] = n ? round1_(a.sums[c] / n) : null; });
    return { group: g, setting: a.setting, votes: n, averages: avgs, totalAvg: n ? round1_(a.total / n) : null, totalSum: a.total };
  });
  list.sort(function (a, b) { return (b.totalAvg || -1) - (a.totalAvg || -1) || a.group.localeCompare(b.group); });
  var rank = 0, prev = null;
  list.forEach(function (x, i) {
    if (x.totalAvg === null) { x.rank = null; return; }
    if (x.totalAvg !== prev) rank = i + 1;
    x.rank = rank; prev = x.totalAvg;
  });
  return list;
}

/** Rankings for rounds the instructor has revealed, read from the Rankings tab. */
function getRevealedRankings() { return cached_('rankings', 60, readRankingsSheet_); }
function readRankingsSheet_() {
  var revealed = {};
  readRounds_().forEach(function (r) { if (r.revealed) revealed[r.round] = true; });
  var out = {};
  readTable_(TAB.RANKINGS).forEach(function (r) {
    var n = Number(r['Round']);
    if (!revealed[n]) return;
    var avgs = {};
    CATEGORIES.forEach(function (c) { avgs[c] = r[c + ' avg'] === '' ? null : Number(r[c + ' avg']); });
    (out[n] = out[n] || []).push({ rank: r['Rank'] === '' ? null : Number(r['Rank']), group: String(r['Group']), setting: String(r['Setting']), votes: Number(r['Votes']), averages: avgs, totalAvg: r['Total avg (of 60)'] === '' ? null : Number(r['Total avg (of 60)']) });
  });
  Object.keys(out).forEach(function (k) { out[k].sort(function (a, b) { return (a.rank || 99) - (b.rank || 99); }); });
  return out;
}

/** Light call the phones poll: which rounds are open and revealed, plus revealed rankings. */
function getStatus() {
  return {
    rounds: activeRounds_().map(function (r) { return { round: r.round, open: r.open, revealed: r.revealed }; }),
    rankings: getRevealedRankings(),
    savingOpen: readConfig_().savingOpen
  };
}

function writeRanking_(round, list) {
  forget_(['rankings']);
  var sh = sheet_(TAB.RANKINGS);
  var values = sh.getDataRange().getValues();
  for (var i = values.length - 1; i >= 1; i--) if (Number(values[i][0]) === Number(round)) sh.deleteRow(i + 1);
  var now = new Date();
  list.forEach(function (x) {
    var row = { 'Round': Number(round), 'Rank': x.rank === null ? '' : x.rank, 'Group': x.group, 'Setting': x.setting, 'Votes': x.votes, 'Total avg (of 60)': x.totalAvg === null ? '' : x.totalAvg, 'Total sum': x.totalSum, 'Computed at': now };
    CATEGORIES.forEach(function (c) { row[c + ' avg'] = x.averages[c] === null ? '' : x.averages[c]; });
    appendRow_(TAB.RANKINGS, row);
  });
}

/* ---------- Instructor API ---------- */

/**
 * Returns the secret instructor key from the Config tab, creating a long random one if there is none.
 * An old "Instructor passcode" row is reused for it, so the Config tab keeps one instructor row.
 */
function instructorKey_() {
  var key = readConfig_().instructorKey;
  if (key.length >= 16) return key;
  return withLock_(function () {
    var sh = sheet_(TAB.CONFIG);
    var vals = sh.getDataRange().getValues();
    for (var i = 1; i < vals.length; i++) {
      if (norm_(vals[i][0]) === 'instructor key' && String(vals[i][1]).trim().length >= 16) return String(vals[i][1]).trim();
    }
    var newKey = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
    var row = ['Instructor key', newKey, 'Secret part of the instructor link. Change it to lock out an old link.'];
    for (var j = 1; j < vals.length; j++) {
      var name = norm_(vals[j][0]);
      if (name === 'instructor key' || name === 'instructor passcode') { sh.getRange(j + 1, 1, 1, 3).setValues([row]); forget_(['config']); return newKey; }
    }
    sh.appendRow(row);
    forget_(['config']);
    return newKey;
  });
}

function isInstructorKey_(k) {
  var given = String(k || '').trim();
  return given.length >= 16 && given === instructorKey_();
}

function checkKey_(k) {
  if (!isInstructorKey_(k)) throw new Error('This instructor link is not valid. Open Coffee Lab > Show app links in the Sheet for the right one.');
}

/** The full instructor link, with its key. */
function instructorUrl_() {
  var url = appUrl_();
  if (SITE_URL) return SITE_URL + 'instructor.html?k=' + instructorKey_();
  return url ? url + '?view=instructor&k=' + instructorKey_() : '';
}

function instructorState(key) {
  checkKey_(key);
  var rounds = readRounds_();
  var groups = readGroups_();
  var teams = readTeams_();
  var meas = readTable_(TAB.MEASUREMENTS);
  var tast = readTable_(TAB.TASTING);
  var status = {};
  Object.keys(teams).forEach(function (t) { status[t] = { group: teams[t], rounds: {} }; });
  rounds.forEach(function (r) {
    Object.keys(status).forEach(function (t) { status[t].rounds[r.round] = { measured: false, pe: null, tasters: {} }; });
  });
  meas.forEach(function (m) {
    var s = status[String(m['Team']).toUpperCase()];
    var cell = s && s.rounds[Number(m['Round'])];
    if (cell) { cell.measured = true; cell.pe = m['PE (%)']; cell.tds = m['TDS (%)']; }
  });
  tast.forEach(function (m) {
    var s = status[String(m['Team']).toUpperCase()];
    var cell = s && s.rounds[Number(m['Round'])];
    if (cell) { var k = norm_(m['Taster']); (cell.tasters[k] = cell.tasters[k] || {})[String(m['Group tasted']).toUpperCase()] = true; }
  });
  Object.keys(status).forEach(function (t) {
    Object.keys(status[t].rounds).forEach(function (n) {
      var c = status[t].rounds[n];
      var names = Object.keys(c.tasters);
      c.tasterCount = names.length;
      c.cardsDone = names.reduce(function (s, k) { return s + Object.keys(c.tasters[k]).length; }, 0);
      delete c.tasters;
    });
  });
  var live = {};
  var active = activeGroups_();
  rounds.forEach(function (r) { live[r.round] = computeRanking_(r.round, active, tast); });
  return {
    workshopName: readConfig_().workshopName,
    teamCounts: teamCounts_(groups, teams),
    url: participantUrl_(),
    cardsUrl: cardsUrl_(),
    slidesUrl: SITE_URL ? SITE_URL + 'slides.html' : '',
    rounds: rounds.map(function (r) { return { round: r.round, title: r.title, open: r.open, revealed: r.revealed, inUse: r.inUse }; }),
    groups: groups, activeGroups: Object.keys(active).sort(), teams: status, liveRankings: live,
    resultRows: resultCounts_(), backups: listBackups_()
  };
}

/**
 * The instructor page's "Start a new workshop" button: saves a copy of the old results to a new Google Sheet,
 * then empties the results tabs (setup stays). confirm must be 'NEW WORKSHOP' so a stray request can't wipe.
 */
function instructorStartNewWorkshop(key, confirm) {
  checkKey_(key);
  if (confirm !== 'NEW WORKSHOP') throw new Error('Not confirmed.');
  var backup = backupResults_();
  wipeResults_();
  var state = instructorState(key);
  state.justCleared = { backup: backup, at: Date.now() };
  return state;
}

function instructorSetRound(key, round, field, value) {
  checkKey_(key);
  var col = field === 'open' ? 'Open' : field === 'revealed' ? 'Results revealed' : null;
  if (!col) throw new Error('Unknown setting.');
  return withLock_(function () {
    var sh = sheet_(TAB.ROUNDS);
    var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    var c = head.indexOf(col) + 1;
    var r = readRounds_().filter(function (x) { return x.round === Number(round); })[0];
    if (!r || !c) throw new Error('Round not found.');
    if (field === 'revealed' && value) writeRanking_(r.round, computeRanking_(r.round, activeGroups_(), readTable_(TAB.TASTING)));
    sh.getRange(r._row, c).setValue(!!value);
    forget_(['rounds', 'rankings']);
    return instructorState(key);
  });
}

/**
 * Which rounds this workshop runs, e.g. [1, 2, 4]. Phones show only these (numbered 1, 2, 3… in order);
 * the others are hidden from phones, tasting and rankings. Saved results are kept.
 */
function instructorSetRoundsInUse(key, list) {
  checkKey_(key);
  var want = {};
  (Array.isArray(list) ? list : []).forEach(function (n) { if (Number(n) % 1 === 0) want[Number(n)] = true; });
  return withLock_(function () {
    var all = readRounds_();
    if (!all.some(function (r) { return want[r.round]; })) throw new Error('Choose at least one round.');
    var sh = sheet_(TAB.ROUNDS);
    var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
    var c = head.indexOf('In use') + 1;
    if (!c) { c = head.length + 1; sh.getRange(1, c).setValue('In use'); }
    all.forEach(function (r) { sh.getRange(r._row, c).setValue(!!want[r.round]); });
    forget_(['rounds', 'rankings']);
    return instructorState(key);
  });
}

/** Recomputes a revealed round's ranking, e.g. after late cards come in. */
function instructorRefreshRanking(key, round) {
  checkKey_(key);
  return withLock_(function () {
    writeRanking_(Number(round), computeRanking_(Number(round), activeGroups_(), readTable_(TAB.TASTING)));
    return instructorState(key);
  });
}

/* ---------- Teams per group ---------- */

function teamCounts_(groups, teams) {
  var counts = {};
  Object.keys(groups).forEach(function (g) { counts[g] = 0; });
  Object.keys(teams).forEach(function (t) { if (counts[teams[t]] !== undefined) counts[teams[t]]++; });
  return counts;
}

/** Rewrites the Teams tab so each group has teams 1..n (e.g. {A: 3, B: 4} gives A1-A3, B1-B4). Saved results are kept. */
function instructorSetTeamCounts(key, counts) {
  checkKey_(key);
  var groups = readGroups_();
  var current = teamCounts_(groups, readTeams_());
  var rows = [];
  Object.keys(groups).sort().forEach(function (g) {
    var given = (counts || {})[g];
    // A blank box keeps the group's current teams instead of deleting them.
    var n = given === '' || given === null || given === undefined || (typeof given === 'number' && isNaN(given)) ? current[g] : Number(String(given).trim());
    // A whole number from 0 to 10. 0 takes the group out of the workshop (it can be brought back with a number above 0).
    if (!(Math.floor(n) === n && n >= 0 && n <= 10)) throw new Error('Teams per group must be a whole number from 0 to 10 (group ' + g + ').');
    for (var i = 1; i <= n; i++) rows.push([g + i, g]);
  });
  if (!rows.length) throw new Error('At least one team is needed.');
  return withLock_(function () {
    var sh = sheet_(TAB.TEAMS);
    if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
    sh.getRange(2, 1, rows.length, 2).setValues(rows);
    forget_(['teams']);
    return instructorState(key);
  });
}

/** Everything the printable table cards need. Nothing private. */
function getCardsData() {
  var cfg = readConfig_();
  var groups = readGroups_();
  var teams = readTeams_();
  return {
    url: participantUrl_(),
    cardsUrl: cardsUrl_(),
    workshopName: cfg.workshopName,
    rounds: activeRounds_().map(function (r) { return { round: r.round, variable: r.variable }; }),
    groups: activeGroups_(),
    teams: Object.keys(teams).sort(function (a, b) { return a.charAt(0) === b.charAt(0) ? Number(a.slice(1)) - Number(b.slice(1)) : a < b ? -1 : 1; })
      .map(function (t) { return { team: t, group: teams[t] }; })
  };
}
