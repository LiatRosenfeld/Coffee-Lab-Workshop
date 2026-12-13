/**
 * Coffee Lab Experience: Sheet setup.
 *
 * Adds a "Coffee Lab" menu to the Sheet. "Set up workshop tabs" creates every
 * tab the app needs and fills the setup tabs from the participant workbooks.
 * It never overwrites a tab that already has rows, so it is safe to run again.
 */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Coffee Lab')
    .addItem('Set up workshop tabs', 'setupWorkshop')
    .addItem('Show app links', 'showLinks')
    .addSeparator()
    .addItem('Start a new workshop (clear results)', 'clearResults')
    .addToUi();
}

var SETUP = {
  Config: [
    ['Setting', 'Value', 'Notes'],
    ['Workshop name', 'The Coffee Lab Experience', 'Shown at the top of the app'],
    ['Saving open', true, 'Set to FALSE after the workshop to stop new entries']
  ],
  Rounds: [
    ['Round', 'Title', 'Variable', 'Science', 'Recipe', 'Dose (g)', 'Water temp (C)', 'Open', 'Results revealed', 'In use'],
    [1, 'Grind size', 'Grind size',
      'Finer grinds expose more surface area, increasing extraction rate. Same water, same time: only particle size changes.',
      'Clever Dripper\n16 g coffee / 240 g water\n94 °C water\nRoast level: City+ (medium)\n4 min contact time\nVariable: grind size (see the reference card for Encore settings)',
      16, 94, true, false, true],
    [2, 'Extraction time', 'Contact time',
      'Acids extract first (bright and fruity), then sugars (sweetness), then bitter tannins. Under-extract and it tastes sour; over-extract and it tastes bitter.',
      'Clever Dripper\n16 g coffee / 240 g water\n94 °C water\nMedium grind\nRoast level: City+ (medium)\nVariable: contact time',
      16, 94, true, false, true],
    [3, 'Roast level', 'Roast level',
      'Darker roasts are more porous and extract faster. Lighter roasts keep more acidity and fruity notes. Same recipe: roast is the only variable.',
      'Clever Dripper\n16 g coffee / 240 g water\n94 °C water\nMedium grind\n4 min contact\nVariable: roast level',
      16, 94, true, false, true],
    [4, 'Filter materials', 'Filter type',
      'Paper filters trap oils and fine particles for a clean, bright cup. Metal filters let oils pass through for a heavier body and texture.',
      'Clever Dripper\n16 g coffee / 240 g water\n94 °C water\nMedium grind\nRoast level: City+ (medium)\n4 min contact time\nVariable: filter (paper or metal)',
      16, 94, true, false, true],
    [5, 'AeroPress filters', 'Filter type',
      'Paper filters trap oils and fine particles for a clean, bright cup. Metal filters let oils pass through for a heavier body and texture.',
      'AeroPress\n15 g coffee / 200 g water\n90 °C water\nRoast level: City+ (medium)\n3 min steep + 25 sec press\nVariable: filter (paper or metal)',
      15, 90, true, false, true]
  ],
  Groups: [
    ['Group', 'Color'],
    ['A', '#0055A2'], ['B', '#B07A08'], ['C', '#2F7D5B'], ['D', '#A8432A']
  ],
  Settings: [
    ['Group', 'Round', 'Setting', 'Timer (s)'],
    ['A', 1, 'Coarse (Encore 26–28)', 240], ['B', 1, 'Medium (Encore 14–16)', 240], ['C', 1, 'Fine (Encore 4–6)', 240], ['D', 1, 'Medium (Encore 14–16)', 240],
    ['A', 2, '1 minute', 60], ['B', 2, '4 minutes', 240], ['C', 2, '8 minutes', 480], ['D', 2, '12 minutes', 720],
    ['A', 3, 'Light (196–210 °C)', 240], ['B', 3, 'Dark (224–230 °C)', 240], ['C', 3, 'Light (196–210 °C)', 240], ['D', 3, 'Dark (224–230 °C)', 240],
    ['A', 4, 'Paper filter', 240], ['B', 4, 'Metal filter', 240], ['C', 4, 'Paper filter', 240], ['D', 4, 'Metal filter', 240],
    ['A', 5, 'Paper filter', 180], ['B', 5, 'Metal filter', 180], ['C', 5, 'Paper filter', 180], ['D', 5, 'Metal filter', 180]
  ],
  Teams: [['Team', 'Group']].concat(
    ['A', 'B', 'C', 'D'].reduce(function (rows, g) {
      for (var i = 1; i <= 4; i++) rows.push([g + i, g]);
      return rows;
    }, []))
};

/** Shows a message in the Sheet, or in the execution log when run from the script editor. */
function notify_(msg) {
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { /* run from the editor: the log shows it */ }
}

function setupWorkshop() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var made = [];
  Object.keys(SETUP).forEach(function (name) {
    if (ensureTab_(ss, name, SETUP[name])) made.push(name);
  });
  ['Measurements', 'Tasting', 'Reflections', 'BrewOff', 'Rankings'].forEach(function (name) {
    if (ensureTab_(ss, name, [HEADERS[name]])) made.push(name);
  });
  forgetSetup_();
  instructorKey_();
  var def = ss.getSheetByName('Sheet1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);
  notify_((made.length
    ? 'Done! Created tabs: ' + made.join(', ') + '.'
    : 'All tabs were already there. Nothing was changed.') +
    '\n\nNext: Deploy > New deployment > Web app (see the setup guide).');
}

/** Creates a tab with rows if it is missing or empty. Returns true if it wrote anything. */
function ensureTab_(ss, name, rows) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getLastRow() > 0) return false;
  var width = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
  var padded = rows.map(function (r) { while (r.length < width) r.push(''); return r; });
  sh.getRange(1, 1, padded.length, width).setValues(padded);
  sh.getRange(1, 1, 1, width).setFontWeight('bold').setBackground('#2B1A12').setFontColor('#FBF7F1');
  sh.setFrozenRows(1);
  if (name === 'Rounds') sh.getRange(2, 4, padded.length - 1, 2).setWrap(true);
  return true;
}

function showLinks() {
  var url = participantUrl_();
  var html = url
    ? '<p style="font-family:sans-serif">Participant app (put this in the QR code):<br><a target="_blank" href="' + url + '">' + url + '</a></p>' +
      '<p style="font-family:sans-serif">Instructor page (keep this link to yourself):<br><a target="_blank" href="' + instructorUrl_() + '">' + instructorUrl_() + '</a></p>'
    : '<p style="font-family:sans-serif">The app is not deployed yet. In the script editor choose Deploy &gt; New deployment &gt; Web app.</p>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(520).setHeight(240), 'Coffee Lab links');
}

/** Any edit in the Sheet (a setting, a team, a round) reaches the phones right away instead of within a minute. */
function onEdit() {
  try { forgetSetup_(); } catch (e) { /* ignore */ }
}

var RESULT_TABS = ['Measurements', 'Tasting', 'Reflections', 'BrewOff', 'Rankings'];
var BACKUPS_TAB = 'Backups';
var BACKUP_HEADERS = ['Saved at', 'Backup', 'Rows', 'Link'];

/** How many saved rows each results tab holds (header row not counted). */
function resultCounts_() {
  var ss = ss_();
  var out = { total: 0 };
  RESULT_TABS.forEach(function (name) {
    var sh = ss.getSheetByName(name);
    var n = sh ? Math.max(sh.getLastRow() - 1, 0) : 0;
    out[name] = n;
    out.total += n;
  });
  return out;
}

/**
 * Copies every results tab into a new Google Sheet in the app account's Drive, and notes it in the Backups tab.
 * Returns { name, url, rows }, or null when there is nothing to keep.
 */
function backupResults_() {
  var ss = ss_();
  var counts = resultCounts_();
  if (!counts.total) return null;
  var tz = ss.getSpreadsheetTimeZone ? ss.getSpreadsheetTimeZone() : 'America/Los_Angeles';
  var name = 'Coffee Lab results ' + Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd h.mm a');
  var copy = SpreadsheetApp.create(name);
  var blank = copy.getSheets()[0];
  RESULT_TABS.forEach(function (tab) {
    var sh = ss.getSheetByName(tab);
    if (sh) sh.copyTo(copy).setName(tab);
  });
  if (copy.getSheets().length > 1) copy.deleteSheet(blank);
  var log = ss.getSheetByName(BACKUPS_TAB);
  if (!log) { ensureTab_(ss, BACKUPS_TAB, [BACKUP_HEADERS.slice()]); log = ss.getSheetByName(BACKUPS_TAB); }
  log.appendRow([new Date(), name, counts.total, copy.getUrl()]);
  return { name: name, url: copy.getUrl(), rows: counts.total };
}

/** The last few backups, newest first, for the instructor page. */
function listBackups_() {
  var sh = ss_().getSheetByName(BACKUPS_TAB);
  if (!sh || sh.getLastRow() < 2) return [];
  return readTable_(BACKUPS_TAB).map(function (r) {
    return { name: String(r['Backup']), url: String(r['Link']), rows: Number(r['Rows']) || 0,
      at: r['Saved at'] instanceof Date ? r['Saved at'].getTime() : null };
  }).filter(function (b) { return b.url; }).reverse().slice(0, 5);
}

/**
 * Empties the results tabs and resets the rounds for a new class. Groups, teams, recipes, settings and the
 * instructor link stay as they are. Round 1 is open and the other rounds closed, every ranking is hidden, and saving is on.
 */
function wipeResults_() {
  var ss = ss_();
  withLock_(function () {
    RESULT_TABS.forEach(function (name) {
      var sh = ss.getSheetByName(name);
      if (sh && sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
    });
    // Forget each team's recorder, joined names and row counters too, so a new class starts fresh.
    var props = PropertiesService.getScriptProperties();
    Object.keys(props.getProperties()).forEach(function (k) { if (k.indexOf('rec:') === 0 || k.indexOf('who:') === 0 || k.indexOf('row:') === 0) props.deleteProperty(k); });
    // A new workshop id sends phones that joined the old workshop back to the welcome screen.
    props.setProperty('workshopId', String(Date.now()));
    var rounds = ss.getSheetByName('Rounds');
    if (rounds && rounds.getLastRow() > 1) {
      var head = rounds.getRange(1, 1, 1, rounds.getLastColumn()).getValues()[0].map(String);
      var rev = head.indexOf('Results revealed') + 1;
      var open = head.indexOf('Open') + 1;
      if (rev) rounds.getRange(2, rev, rounds.getLastRow() - 1, 1).setValue(false);
      // Only round 1 is open: the phones' "Now" card follows the newest open round, and rounds are opened one at a time.
      if (open) {
        var nums = rounds.getRange(2, 1, rounds.getLastRow() - 1, 1).getValues();
        var use = head.indexOf('In use') + 1;
        var used = use ? rounds.getRange(2, use, nums.length, 1).getValues() : null;
        var inUse = function (i) { return !used || String(used[i][0]).trim() === '' || bool_(used[i][0]); };
        var first = nums.reduce(function (m, r, i) { var n = Number(r[0]); return n && n < m && inUse(i) ? n : m; }, Infinity);
        if (first === Infinity) first = nums.reduce(function (m, r) { var n = Number(r[0]); return n && n < m ? n : m; }, Infinity);
        rounds.getRange(2, open, nums.length, 1).setValues(nums.map(function (r) { return [Number(r[0]) === first]; }));
      }
    }
    var cfg = ss.getSheetByName('Config');
    if (cfg && cfg.getLastRow() > 1) {
      var vals = cfg.getRange(1, 1, cfg.getLastRow(), 1).getValues();
      for (var i = 1; i < vals.length; i++) if (norm_(vals[i][0]) === 'saving open') cfg.getRange(i + 1, 2).setValue(true);
    }
  });
  // Forget cached results and teams' last live brew numbers.
  forgetSetup_();
  var cache = CacheService.getScriptCache();
  var roundNums = readRounds_().map(function (r) { return r.round; });
  Object.keys(readTeams_()).forEach(function (t) { roundNums.forEach(function (n) { cache.remove(liveKey_('saved', t, n)); cache.remove(liveKey_('draft', t, n)); }); });
}

/** Sheet menu: Coffee Lab > Start a new workshop. Same as the button on the instructor page. */
function clearResults() {
  var ui = SpreadsheetApp.getUi();
  var ok = ui.alert('Start a new workshop?', 'This saves a copy of all results to a new Google Sheet in your Drive, then empties Measurements, Tasting, Reflections, BrewOff and Rankings, opens only round 1, and hides all results again. Groups, teams and recipes stay.', ui.ButtonSet.OK_CANCEL);
  if (ok !== ui.Button.OK) return;
  var backup = backupResults_();
  wipeResults_();
  ui.alert(backup ? 'Done. The old results (' + backup.rows + ' rows) are saved in "' + backup.name + '" in your Google Drive, and the app is empty and ready.' : 'Done. There were no results to save, and the app is ready.');
}
