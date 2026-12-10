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
    ['Round', 'Title', 'Variable', 'Science', 'Recipe', 'Dose (g)', 'Water temp (C)', 'Open', 'Results revealed'],
    [1, 'Grind size', 'Grind size',
      'Finer grinds expose more surface area, increasing extraction rate. Same water, same time: only particle size changes.',
      'Clever Dripper\n16 g coffee / 240 g water\n94 °C water\nRoast level: City+ (medium)\n4 min contact time\nVariable: grind size (see the reference card for Encore settings)',
      16, 94, true, false],
    [2, 'Extraction time', 'Contact time',
      'Acids extract first (bright and fruity), then sugars (sweetness), then bitter tannins. Under-extract and it tastes sour; over-extract and it tastes bitter.',
      'Clever Dripper\n16 g coffee / 240 g water\n94 °C water\nMedium grind\nRoast level: City+ (medium)\nVariable: contact time',
      16, 94, true, false],
    [3, 'Roast level', 'Roast level',
      'Darker roasts are more porous and extract faster. Lighter roasts keep more acidity and fruity notes. Same recipe: roast is the only variable.',
      'Clever Dripper\n16 g coffee / 240 g water\n94 °C water\nMedium grind\n4 min contact\nVariable: roast level',
      16, 94, true, false],
    [4, 'Filter materials', 'Filter type',
      'Paper filters trap oils and fine particles for a clean, bright cup. Metal filters let oils pass through for a heavier body and texture.',
      'AeroPress\n15 g coffee / 200 g water\n90 °C water\nRoast level: City+ (medium)\n1.5 min steep + 25 sec press\nVariable: filter (paper or metal)',
      15, 90, true, false]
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
    ['A', 4, 'Paper filter', 90], ['B', 4, 'Metal filter', 90], ['C', 4, 'Paper filter', 90], ['D', 4, 'Metal filter', 90]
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

function clearResults() {
  var ui = SpreadsheetApp.getUi();
  var ok = ui.alert('Start a new workshop?', 'This deletes every row in Measurements, Tasting, Reflections, BrewOff and Rankings, and hides all results again. Make a copy of the Sheet first if you want to keep them.', ui.ButtonSet.OK_CANCEL);
  if (ok !== ui.Button.OK) return;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ['Measurements', 'Tasting', 'Reflections', 'BrewOff', 'Rankings'].forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (sh && sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
  });
  // Forget each team's recorder and joined names too, so a new class starts fresh.
  var props = PropertiesService.getScriptProperties();
  Object.keys(props.getProperties()).forEach(function (k) { if (k.indexOf('rec:') === 0 || k.indexOf('who:') === 0 || k.indexOf('row:') === 0) props.deleteProperty(k); });
  var rounds = ss.getSheetByName('Rounds');
  if (rounds && rounds.getLastRow() > 1) {
    var head = rounds.getRange(1, 1, 1, rounds.getLastColumn()).getValues()[0].map(String);
    var c = head.indexOf('Results revealed') + 1;
    if (c) rounds.getRange(2, c, rounds.getLastRow() - 1, 1).setValue(false);
  }
  // Forget cached results and teams' last live brew numbers.
  forgetSetup_();
  var cache = CacheService.getScriptCache();
  Object.keys(readTeams_()).forEach(function (t) { [1, 2, 3, 4].forEach(function (n) { cache.remove(liveKey_('saved', t, n)); cache.remove(liveKey_('draft', t, n)); }); });
  ui.alert('Results cleared.');
}
