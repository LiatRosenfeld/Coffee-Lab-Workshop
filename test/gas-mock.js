// Minimal in-memory stand-ins for the Apps Script services the app uses,
// so Code.gs and Setup.gs can run under Node for testing.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function makeSheet(name) {
  const rows = [];
  const width = () => rows.reduce((m, r) => Math.max(m, r.length), 0);
  const pad = () => { const w = width(); rows.forEach((r) => { while (r.length < w) r.push(''); }); };
  const sheet = {
    _rows: rows,
    getName: () => name,
    getLastRow: () => { let n = rows.length; while (n > 0 && (!rows[n - 1] || rows[n - 1].join('') === '')) n--; return n; },
    getMaxRows: () => Math.max(1000, rows.length),
    insertRowsAfter: () => {},
    getLastColumn: () => width(),
    appendRow: (r) => { rows.push(r.slice()); pad(); },
    deleteRow: (i) => rows.splice(i - 1, 1),
    deleteRows: (i, n) => rows.splice(i - 1, n),
    setFrozenRows: () => {},
    setName: (n) => { name = n; return sheet; },
    copyTo: (other) => { const c = other.insertSheet('Copy of ' + name); rows.forEach((r) => c._rows.push(r.slice())); return c; },
    getDataRange: () => sheet.getRange(1, 1, Math.max(rows.length, 1), Math.max(width(), 1)),
    getRange: (r, c, nr = 1, nc = 1) => ({
      getValues: () => { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push(rows[r - 1 + i] && rows[r - 1 + i][c - 1 + j] !== undefined ? rows[r - 1 + i][c - 1 + j] : ''); out.push(row); } return out; },
      setValues: (vals) => { vals.forEach((row, i) => { rows[r - 1 + i] = rows[r - 1 + i] || []; row.forEach((v, j) => { rows[r - 1 + i][c - 1 + j] = v; }); }); pad(); },
      setValue: (v) => { for (let i = 0; i < nr; i++) { rows[r - 1 + i] = rows[r - 1 + i] || []; rows[r - 1 + i][c - 1] = v; } pad(); },
      setFontWeight() { return this; }, setBackground() { return this; }, setFontColor() { return this; }, setWrap() { return this; }
    })
  };
  return sheet;
}

function load() {
  const sheets = { Sheet1: makeSheet('Sheet1') };
  const alerts = [];
  const props = {};
  const cache = {};
  const created = [];
  function makeSpreadsheet(title) {
    const tabs = { Sheet1: makeSheet('Sheet1') };
    const o = {
      title, getUrl: () => 'https://docs.google.com/spreadsheets/d/backup' + created.length,
      insertSheet: (n) => (tabs[n] = makeSheet(n)),
      getSheets: () => Object.values(tabs),
      getSheetByName: (n) => Object.values(tabs).find((t) => t.getName() === n) || null,
      deleteSheet: (s) => { Object.keys(tabs).forEach((k) => { if (tabs[k] === s) delete tabs[k]; }); }
    };
    created.push(o);
    return o;
  }
  const ss = {
    getSpreadsheetTimeZone: () => 'America/Los_Angeles',
    getSheetByName: (n) => sheets[n] || null,
    insertSheet: (n) => (sheets[n] = makeSheet(n)),
    getSheets: () => Object.values(sheets),
    deleteSheet: (s) => { delete sheets[s.getName()]; }
  };
  const ctx = {
    console,
    SpreadsheetApp: { create: makeSpreadsheet, flush() {}, getActiveSpreadsheet: () => ss, getUi: () => ({ alert: (m) => alerts.push(m), createMenu: () => ({ addItem() { return this; }, addSeparator() { return this; }, addToUi() {} }) }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => { const o = { text: t, setMimeType() { return o; } }; return o; } },
    Utilities: { getUuid: () => require('crypto').randomUUID(), sleep: () => {}, formatDate: (d) => '2026-12-11 3.35 PM' },
    LockService: { getScriptLock: () => ({ waitLock() {}, tryLock() { return true; }, releaseLock() {} }) },
    Logger: { log: () => {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: (k) => { delete props[k]; }, getProperties: () => Object.assign({}, props) }) },
    CacheService: { getScriptCache: () => ({ get: (k) => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = String(v); }, remove: (k) => { delete cache[k]; } }) },
    HtmlService: {
      XFrameOptionsMode: { DEFAULT: 'DEFAULT' },
      createHtmlOutput: (html) => { const o = { html, title: '', setTitle(t) { o.title = t; return o; }, addMetaTag() { return o; }, setXFrameOptionsMode() { return o; } }; return o; }
    },
    ScriptApp: { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/TEST/exec' }) }
  };
  vm.createContext(ctx);
  // Test the exact single file people paste into Apps Script.
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8'), ctx, { filename: 'Code.gs' });
  return { ctx, sheets, alerts, created };
}

module.exports = { load };
