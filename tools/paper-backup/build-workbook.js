// Builds the paper backup workbooks (one per group) and the instructor tally pack as PDFs.
// Usage: npm install playwright && node tools/paper-backup/build-workbook.js [output folder]
// The round and group data below is copied from src/setup.gs: update both if the rounds change.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const OUT = path.resolve(process.argv[2] || path.join(__dirname, 'out'));
fs.mkdirSync(OUT, { recursive: true });
const logo = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'sjsu-coffee-lab-logo.png')).toString('base64');

const WORKSHOP = 'The Coffee Lab Experience';
const COLORS = { A: '#0055A2', B: '#B07A08', C: '#2F7D5B', D: '#A8432A' };
const GROUPS = ['A', 'B', 'C', 'D'];
const CATS = ['Fragrance', 'Acidity', 'Flavor', 'Body', 'Aftertaste', 'Balance'];

// Same data as src/setup.gs (Rounds + Settings tabs).
const ROUNDS = [
  { n: 1, title: 'Grind size', variable: 'grind size', dose: 16,
    science: 'Finer grinds expose more surface area, increasing extraction rate. Same water, same time: only particle size changes.',
    recipe: ['Clever Dripper', '16 g coffee / 240 g water', '94 °C water', 'Roast level: City+ (medium)', '4 min contact time'],
    set: { A: ['Coarse (Encore 26–28)', 240], B: ['Medium (Encore 14–16)', 240], C: ['Fine (Encore 4–6)', 240], D: ['Medium (Encore 14–16)', 240] },
    pattern: 'The finer grind gave a higher TDS, but…' },
  { n: 2, title: 'Extraction time', variable: 'contact time', dose: 16,
    science: 'Acids extract first (bright and fruity), then sugars (sweetness), then bitter tannins. Under-extract and it tastes sour; over-extract and it tastes bitter.',
    recipe: ['Clever Dripper', '16 g coffee / 240 g water', '94 °C water', 'Medium grind', 'Roast level: City+ (medium)'],
    set: { A: ['1 minute', 60], B: ['4 minutes', 240], C: ['8 minutes', 480], D: ['12 minutes', 720] }, zones: true,
    pattern: 'Longer contact time gave a higher TDS, but…' },
  { n: 3, title: 'Roast level', variable: 'roast level', dose: 16,
    science: 'Darker roasts are more porous and extract faster. Lighter roasts keep more acidity and fruity notes. Same recipe: roast is the only variable.',
    recipe: ['Clever Dripper', '16 g coffee / 240 g water', '94 °C water', 'Medium grind', '4 min contact'],
    set: { A: ['Light (196–210 °C)', 240], B: ['Dark (224–230 °C)', 240], C: ['Light (196–210 °C)', 240], D: ['Dark (224–230 °C)', 240] },
    pattern: 'The dark roast extracted more, but…' },
  { n: 4, title: 'Filter materials', variable: 'filter type', dose: 16,
    science: 'Paper filters trap oils and fine particles for a clean, bright cup. Metal filters let oils pass through for a heavier body and texture.',
    recipe: ['Clever Dripper', '16 g coffee / 240 g water', '94 °C water', 'Medium grind', 'Roast level: City+ (medium)', '4 min contact time'],
    set: { A: ['Paper filter', 240], B: ['Metal filter', 240], C: ['Paper filter', 240], D: ['Metal filter', 240] },
    pattern: 'The metal filter gave more body, but…' },
  { n: 5, title: 'AeroPress filters', variable: 'filter type', dose: 15,
    science: 'Paper filters trap oils and fine particles for a clean, bright cup. Metal filters let oils pass through for a heavier body and texture.',
    recipe: ['AeroPress', '15 g coffee / 200 g water', '90 °C water', 'Roast level: City+ (medium)', '3 min steep + 25 sec press'],
    set: { A: ['Paper filter', 180], B: ['Metal filter', 180], C: ['Paper filter', 180], D: ['Metal filter', 180] },
    pattern: 'The metal filter gave more body, but…' }
];
const SUMMARY_QS = ['Which round produced the highest TDS? Why do you think that is?', 'Which round produced your favorite cup?', 'Was your favorite cup in the ideal TDS/PE range?'];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const mmss = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
const lines = (n, cls = '') => Array.from({ length: n }, () => `<div class="line ${cls}"></div>`).join('');

const CSS = `
@page { size: letter; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: Inter, sans-serif; color: #1C1C1E; font-size: 10.5pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: 8.5in; height: 11in; padding: 0.45in 0.5in 0.4in; display: flex; flex-direction: column; gap: 0.13in; page-break-after: always; overflow: hidden; position: relative; }
.page.land { width: 11in; height: 8.5in; }
.page:last-child { page-break-after: auto; }
h1 { font-family: 'Inter Display', Inter, sans-serif; font-size: 26pt; margin: 0; letter-spacing: -0.5px; }
h2 { font-family: 'Inter Display', Inter, sans-serif; font-size: 13pt; margin: 0 0 4px; }
.band { display: flex; justify-content: space-between; align-items: center; color: #fff; border-radius: 10px; padding: 10px 16px; }
.band .t { font-family: 'Inter Display', Inter, sans-serif; font-size: 19pt; font-weight: 700; letter-spacing: -0.3px; }
.band .t small { font-weight: 500; opacity: .8; font-size: 12pt; margin-left: 6px; }
.band .r { text-align: right; font-size: 10pt; font-weight: 600; }
.fillin { display: inline-block; border-bottom: 1.2px solid currentColor; min-width: 0.8in; height: 14pt; vertical-align: bottom; }
.hero { display: flex; gap: 0.15in; }
.hero .box { border: 2px solid var(--c); border-radius: 10px; padding: 8px 14px; }
.hero .main { flex: 1; }
.k { font-size: 8.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: .6px; color: #6b6b70; }
.v { font-family: 'Inter Display', Inter, sans-serif; font-size: 18pt; font-weight: 700; color: var(--c); }
.cols { display: flex; gap: 0.15in; }
.cols > div { flex: 1; }
.card { background: #F4F2EF; border-radius: 8px; padding: 7px 12px; font-size: 9.5pt; line-height: 1.35; }
.sec { font-size: 10.5pt; font-weight: 700; margin-bottom: 4px; display: flex; justify-content: space-between; align-items: baseline; }
.sec span { font-weight: 500; font-size: 8.5pt; color: #6b6b70; }
.meas { display: flex; gap: 8px; }
.meas .m { flex: 1; border: 1.2px solid #BDB8B2; border-radius: 8px; padding: 5px 9px 4px; height: 0.62in; display: flex; flex-direction: column; justify-content: space-between; }
.meas .m .u { text-align: right; font-weight: 600; color: #6b6b70; }
.meas .m.pe { flex: 2.5; background: #F4F2EF; border-color: #F4F2EF; }
.chk { display: flex; gap: 10px; font-size: 8.5pt; white-space: nowrap; }
.chk i { display: inline-block; width: 9px; height: 9px; border: 1.2px solid #555; border-radius: 2px; margin-right: 3px; vertical-align: -1px; }
table { border-collapse: collapse; width: 100%; }
.taste th { font-size: 8pt; font-weight: 700; color: #3a3a3c; padding: 3px 2px; border-bottom: 1.5px solid #1C1C1E; text-align: center; }
.taste td { border-bottom: 1px solid #BDB8B2; border-right: 1px solid #E2DED9; height: 0.48in; text-align: center; font-size: 9pt; }
.taste td:last-child { border-right: 0; }
.taste td.g { width: 0.42in; }
.taste td.s { text-align: left; font-size: 8.5pt; width: 1.75in; padding-left: 4px; line-height: 1.2; }
.taste td.tot { background: #F4F2EF; width: 0.62in; }
.dot { display: inline-flex; width: 22px; height: 22px; border-radius: 50%; color: #fff; font-weight: 700; align-items: center; justify-content: center; font-size: 10pt; }
.yours { font-size: 7pt; font-weight: 700; color: var(--c); text-transform: uppercase; display: block; }
.line { border-bottom: 1px solid #BDB8B2; height: 0.29in; }
.nl { display: flex; align-items: flex-end; gap: 6px; }
.nl .dot { flex: none; margin-bottom: 3px; width: 18px; height: 18px; font-size: 8.5pt; }
.nl .line { flex: 1; }
.rank { display: flex; gap: 10px; align-items: center; }
.rank .p { flex: 1; border: 1.2px solid #BDB8B2; border-radius: 8px; height: 0.42in; padding: 3px 8px; font-weight: 700; font-size: 9pt; color: #6b6b70; }
.zones { display: flex; margin-top: 6px; border-radius: 6px; overflow: hidden; font-size: 8pt; font-weight: 700; text-align: center; }
.zones div { flex: 1; padding: 3px 0; }
.foot { position: absolute; bottom: 0.2in; left: 0.5in; right: 0.5in; font-size: 7.5pt; color: #9a9a9f; display: flex; justify-content: space-between; }
.scale { display: flex; justify-content: space-between; font-size: 8.5pt; color: #6b6b70; margin-top: 2px; }
.steps { counter-reset: s; display: flex; flex-direction: column; gap: 7px; margin: 0; padding: 0; list-style: none; }
.steps li { counter-increment: s; display: flex; gap: 10px; align-items: flex-start; line-height: 1.35; }
.steps li::before { content: counter(s); flex: none; width: 22px; height: 22px; border-radius: 50%; background: var(--c); color: #fff; font-weight: 700; display: flex; align-items: center; justify-content: center; font-size: 10pt; }
.big { border: 1.5px solid #BDB8B2; border-radius: 8px; height: 0.5in; padding: 4px 10px; font-size: 8.5pt; font-weight: 700; color: #6b6b70; }
.opt { display: inline-flex; align-items: center; gap: 4px; margin-right: 16px; }
.opt i { width: 12px; height: 12px; border: 1.3px solid #444; border-radius: 3px; display: inline-block; }
.ref td { padding: 4px 6px; border-bottom: 1px solid #E2DED9; font-size: 9.5pt; vertical-align: top; }
.ref td:first-child { font-weight: 700; width: 1.5in; }
.tally th, .tally td { border: 1px solid #BDB8B2; text-align: center; font-size: 9pt; padding: 2px 3px; }
.tally th { background: #F4F2EF; font-size: 8.5pt; }
.tally td { height: 0.29in; }
.tally td.team { font-weight: 700; width: 0.55in; }
.tally tr.sum td { background: #F4F2EF; font-weight: 700; height: 0.33in; }
`;

const foot = (left, n) => `<div class="foot"><span>${esc(WORKSHOP)} · SJSU Coffee Lab · paper backup</span><span>${esc(left)}${n ? ' · page ' + n : ''}</span></div>`;

function cover(g) {
  const c = COLORS[g];
  return `<div class="page" style="--c:${c}">
    <div style="display:flex;align-items:center;gap:18px;margin-top:0.1in">
      <img src="${logo}" style="width:1.05in;height:1.05in">
      <div><div class="k">SJSU Coffee Lab · Workbook</div><h1>${esc(WORKSHOP)}</h1></div>
    </div>
    <div class="band" style="background:${c};padding:18px 22px;margin-top:0.08in">
      <div><div style="font-size:11pt;font-weight:600;opacity:.85">Your group</div><div style="font-family:'Inter Display';font-size:44pt;font-weight:800;line-height:1">Group ${g}</div></div>
      <div style="font-size:11pt;line-height:2.1;text-align:left;min-width:3.3in">
        Name <span class="fillin" style="min-width:2.6in"></span><br>
        Team code <span class="fillin" style="min-width:0.9in"></span> <span style="opacity:.85;font-size:9pt">(e.g. ${g}2)</span>
      </div>
    </div>
    <div>
      <div class="sec">Your group's settings, round by round</div>
      <table class="ref">${ROUNDS.map((r) => `<tr><td>Round ${r.n} · ${esc(r.title)}</td><td style="color:${c};font-weight:700">${esc(r.set[g][0])}</td><td style="color:#6b6b70">${esc(r.recipe[0])} · ${esc(r.recipe[1])}</td></tr>`).join('')}</table>
    </div>
    <div>
      <div class="sec">How each round works</div>
      <ol class="steps">
        <li><span><b>Read your setting.</b> Each round changes one thing. Your page shows your group's setting, the recipe for all teams, and why it matters.</span></li>
        <li><span><b>Brew with your team.</b> One person per team measures TDS and weighs the brew. Everyone copies the team's numbers into their own book and works out PE.</span></li>
        <li><span><b>Taste every group's cup.</b> Visit all four stations, including your own. Write that group's TDS, then rate six categories from 1 (terrible) to 10 (excellent) and add them up for a total out of 60.</span></li>
        <li><span><b>Add up your team's scores.</b> One person adds your teammates' totals for each group and writes them on the instructor's class tally sheet.</span></li>
        <li><span><b>Wait for the reveal.</b> Your instructor announces the ranking. Write it down, then answer the question about the pattern you see.</span></li>
      </ol>
    </div>
    <div class="cols" style="margin-top:auto">
      <div class="card"><b>Targets</b><br>TDS about 1.3% (ideal 1.15–1.45%)<br>PE about 20% (ideal 18–22%)</div>
      <div class="card"><b>Percent extraction</b><br>PE = TDS × brew mass ÷ dose<br>Example: 1.3 × 240 ÷ 16 = 19.5%</div>
      <div class="card"><b>Rating scale</b><br>1 = terrible · 5 = okay · 10 = excellent<br>Six categories, total out of 60</div>
    </div>
    ${foot('Group ' + g)}
  </div>`;
}

function guide(g, n) {
  const c = COLORS[g];
  return `<div class="page" style="--c:${c}">
    <div class="band" style="background:#2B1A12"><div class="t">Reference card</div><div class="r">Keep this page open while you brew</div></div>
    <div class="cols">
      <div><div class="sec">Percent extraction</div>
        <div class="card" style="font-size:10.5pt"><b style="font-size:13pt">PE = TDS × brew mass ÷ dose</b><br>Brew mass is the liquid in the cup (g). Dose is the dry coffee (g).<br><b>Example:</b> 1.3 × 240 ÷ 16 = 19.5%</div>
        <div class="cols" style="margin-top:8px"><div class="card"><b>Under</b><br>below 18%</div><div class="card"><b>Ideal</b><br>18–22%</div><div class="card"><b>Over</b><br>above 22%</div></div>
      </div>
      <div><div class="sec">Ideal ranges (SCA) · workshop target</div>
        <table class="ref">
          <tr><td>TDS</td><td>1.15–1.45% · target about 1.3%</td></tr>
          <tr><td>Extraction (PE)</td><td>18–22% · target about 20%</td></tr>
          <tr><td>Water temp</td><td>90–96 °C · we use 94 °C</td></tr>
          <tr><td>Brew ratio</td><td>1:14–1:17 · 1:15 (16 g / 240 g)</td></tr>
          <tr><td>Contact time</td><td>Variable · usually 4 min</td></tr>
        </table></div>
    </div>
    <div class="cols">
      <div><div class="sec">What extracts when <span>minutes of contact time</span></div>
        <table class="ref">
          <tr><td><span style="background:#F2C14E;padding:1px 6px;border-radius:4px">0–1 min</span> Acids</td><td>Bright, fruity, citrus notes</td></tr>
          <tr><td><span style="background:#C98A0B;padding:1px 6px;border-radius:4px">1–4 min</span> Sugars</td><td>Sweetness, body, balance</td></tr>
          <tr><td><span style="background:#7A4A2A;color:#fff;padding:1px 6px;border-radius:4px">4+ min</span> Tannins</td><td>Bitterness, dryness, harshness</td></tr>
        </table></div>
      <div><div class="sec">Using the refractometer</div>
        <ol class="steps" style="--c:#2B1A12;gap:5px">
          <li>Zero it with distilled water (reads 0.0%)</li><li>Let the brew cool about 1 min</li><li>Put 2–3 drops on the prism</li><li>Press the button, read TDS (%)</li>
        </ol></div>
    </div>
    <div class="cols">
      <div><div class="sec">Baratza Encore grind settings</div>
        <table class="ref"><tr><td>Coarse</td><td>26–28 · Clever Dripper</td></tr><tr><td>Medium</td><td>14–16 · Pour over, AeroPress</td></tr><tr><td>Fine</td><td>4–6 · AeroPress (fine)</td></tr></table></div>
      <div><div class="sec">Roast level</div>
        <div class="cols"><div class="card"><b>Light</b><br>196–210 °C<br>Dry surface<br>Bright, floral<br>Higher acidity<br>Lower TDS</div>
        <div class="card" style="background:#2B1A12;color:#fff"><b>Dark</b><br>224–230 °C<br>Oily surface<br>Chocolate, smoky<br>Lower acidity<br>Higher TDS</div></div></div>
    </div>
    <div><div class="sec">Key concepts</div>
      <div class="card" style="line-height:1.5">
        <b>Extraction:</b> dissolving soluble compounds from coffee into water. Controlled by grind, temperature, time and agitation.<br>
        <b>Under-extraction:</b> contact time too short or grind too coarse. Sour, weak and hollow; TDS below the ideal range.<br>
        <b>Over-extraction:</b> contact time too long or grind too fine. Bitter, harsh, dry; TDS above the ideal range.<br>
        <b>TDS:</b> concentration of dissolved coffee in the cup, as a percentage, read from a refractometer.<br>
        <b>Maillard reaction:</b> heat-driven reaction between amino acids and sugars during roasting that creates hundreds of flavor compounds.
      </div></div>
    ${foot('Group ' + g, n)}
  </div>`;
}

function roundPage(g, r, n) {
  const c = COLORS[g], [setting, timer] = r.set[g];
  const order = [g].concat(GROUPS.filter((x) => x !== g));
  return `<div class="page" style="--c:${c}">
    <div class="band" style="background:${c}"><div class="t">Round ${r.n}<small>${esc(r.title)}</small></div>
      <div class="r">Group ${g} · Team <span class="fillin" style="min-width:0.55in;border-color:#fff"></span></div></div>
    <div class="hero">
      <div class="box main"><div class="k">Your ${esc(r.variable)}</div><div class="v">${esc(setting)}</div>
        ${r.zones ? `<div class="zones"><div style="background:#F2C14E">Acids</div><div style="background:#C98A0B">Sugars</div><div style="background:#7A4A2A;color:#fff">Tannins</div></div>` : ''}</div>
      <div class="box" style="text-align:center;min-width:1.35in"><div class="k">Brew timer</div><div class="v" style="color:#1C1C1E">${mmss(timer)}</div></div>
    </div>
    <div class="cols">
      <div><div class="sec">Recipe for all teams</div><div class="card">${r.recipe.map(esc).join('<br>')}</div></div>
      <div><div class="sec">Why it matters</div><div class="card">${esc(r.science)}</div></div>
    </div>
    <div>
      <div class="sec">Your team's brew <span>One person measures; everyone copies the numbers</span></div>
      <div class="meas">
        <div class="m"><span class="k">TDS</span><span class="u">%</span></div>
        <div class="m"><span class="k">Brew mass (weighed)</span><span class="u">g</span></div>
        <div class="m"><span class="k">Brew time</span><span class="u">min</span></div>
        <div class="m"><span class="k">Water temp</span><span class="u">°C</span></div>
        <div class="m pe"><span class="k">PE = TDS × brew mass ÷ ${r.dose} g</span>
          <div style="display:flex;justify-content:space-between;align-items:flex-end"><div class="chk"><span><i></i>Under &lt;18</span><span><i></i>Ideal 18–22</span><span><i></i>Over &gt;22</span></div><span class="u">%</span></div></div>
      </div>
    </div>
    <div>
      <div class="sec">Taste every group's cup <span>Rate each category 1 (terrible) to 10 (excellent)</span></div>
      <table class="taste">
        <tr><th>Group</th><th style="text-align:left">Their setting</th><th>Their TDS %</th>${CATS.map((x) => `<th>${x}</th>`).join('')}<th>Total<br>(of 60)</th></tr>
        ${order.map((x) => `<tr><td class="g"><span class="dot" style="background:${COLORS[x]}">${x}</span></td><td class="s">${x === g ? '<span class="yours">Your group</span>' : ''}${esc(r.set[x][0])}</td><td></td>${CATS.map(() => '<td></td>').join('')}<td class="tot"></td></tr>`).join('')}
      </table>
    </div>
    <div>
      <div class="sec">Tasting notes <span>What do you taste? Caramel, bright, a little thin…</span></div>
      ${order.map((x) => `<div class="nl"><span class="dot" style="background:${COLORS[x]}">${x}</span>${lines(1)}</div>`).join('')}
    </div>
    <div>
      <div class="sec">Class ranking <span>Your instructor reveals it after everyone has tasted</span></div>
      <div class="rank">${['1st', '2nd', '3rd', '4th'].map((p) => `<div class="p">${p}</div>`).join('')}</div>
    </div>
    <div>
      <div class="sec">What pattern do you see in the data? <span>e.g. ${esc(r.pattern)}</span></div>
      ${lines(3)}
    </div>
    ${foot('Group ' + g, n)}
  </div>`;
}

function myData(g, n) {
  const c = COLORS[g];
  return `<div class="page" style="--c:${c}">
    <div class="band" style="background:${c}"><div class="t">My Data</div><div class="r">Group ${g} · Target: TDS about 1.3%, PE about 20%</div></div>
    <div>
      <div class="sec">Your team's brew each round <span>Copy from each round's page. Star your favorite cup.</span></div>
      <table class="taste">
        <tr><th>Round</th><th style="text-align:left">Your setting</th><th>TDS %</th><th>Brew mass g</th><th>PE %</th><th>Favorite ☆</th></tr>
        ${ROUNDS.map((r) => `<tr><td class="g"><span class="dot" style="background:${c}">${r.n}</span></td><td class="s" style="width:2.6in"><b>${esc(r.title)}</b><br>${esc(r.set[g][0])}</td><td></td><td></td><td></td><td style="font-size:16pt;color:#BDB8B2">☆</td></tr>`).join('')}
      </table>
    </div>
    ${SUMMARY_QS.map((q, i) => `<div><div class="sec">Question ${i + 1}. ${esc(q)}</div>${lines(i === 0 ? 5 : 4)}</div>`).join('')}
    ${foot('Group ' + g, n)}
  </div>`;
}

function brewOff(g, n) {
  const c = COLORS[g];
  const opt = (k, os) => `<div style="margin-bottom:7px"><b style="display:inline-block;width:1.05in">${k}</b>${os.map((o) => `<span class="opt"><i></i>${o}</span>`).join('')}</div>`;
  return `<div class="page" style="--c:${c}">
    <div class="band" style="background:#2B1A12"><div class="t">The Brew-Off</div><div class="r">Target: TDS 1.3% · PE 20%</div></div>
    <div><div class="sec">My brew plan <span>Tick one in each row</span></div>
      <div class="card" style="font-size:10.5pt;padding:10px 14px">
        ${opt('Equipment', ['Clever Dripper', 'AeroPress'])}${opt('Grind', ['Coarse', 'Medium', 'Fine'])}${opt('Filter', ['Paper', 'Metal'])}${opt('Roast', ['Light', 'Medium', 'Dark'])}
      </div></div>
    <div><div class="sec">Recipe</div>
      <div class="meas"><div class="m"><span class="k">Dose</span><span class="u">g</span></div><div class="m"><span class="k">Water</span><span class="u">g</span></div><div class="m"><span class="k">Water temp</span><span class="u">°C</span></div><div class="m"><span class="k">Time</span><span class="u">min</span></div></div></div>
    <div><div class="sec">Why I chose these variables <span>e.g. Finer grind for more sweetness…</span></div>${lines(4)}</div>
    <div><div class="sec">Results</div>
      <div class="meas"><div class="m"><span class="k">TDS</span><span class="u">%</span></div><div class="m"><span class="k">Brew mass</span><span class="u">g</span></div>
        <div class="m pe"><span class="k">PE = TDS × brew mass ÷ dose</span><div style="display:flex;justify-content:space-between;align-items:flex-end"><div class="chk"><span><i></i>Under</span><span><i></i>Ideal</span><span><i></i>Over</span></div><span class="u">%</span></div></div></div>
      <div class="meas" style="margin-top:8px"><div class="m"><span class="k">Blind votes</span></div><div class="m"><span class="k">Final ranking</span></div></div></div>
    <div><div class="sec">What I'd do differently next time</div>${lines(5)}</div>
    ${foot('Group ' + g, n)}
  </div>`;
}

function notesPage(g, n) {
  return `<div class="page" style="--c:${COLORS[g]}">
    <div class="band" style="background:#2B1A12"><div class="t">Notes</div><div class="r">Group ${g}</div></div>
    <div style="flex:1;display:flex;flex-direction:column;justify-content:space-between">${lines(28)}</div>
    ${foot('Group ' + g, n)}
  </div>`;
}

function workbook(g) {
  let n = 1;
  const pages = [cover(g), guide(g, ++n)];
  ROUNDS.forEach((r) => pages.push(roundPage(g, r, ++n)));
  pages.push(myData(g, ++n), brewOff(g, ++n), notesPage(g, ++n));
  return pages;
}

/* ---------- Instructor pack (landscape) ---------- */
function instrCover() {
  return `<div class="page land" style="--c:#2B1A12">
    <div style="display:flex;align-items:center;gap:16px"><img src="${logo}" style="width:0.85in;height:0.85in">
      <div><div class="k">Instructor pack · paper backup</div><h1>Running the workshop on paper</h1></div></div>
    <div class="cols" style="gap:0.3in">
      <div><div class="sec">Before you start</div>
        <ol class="steps">
          <li><span>Print one workbook per student from the file for their group (Group A, B, C or D). Double-sided works well: 10 pages, 5 sheets.</span></li>
          <li><span>Print one class tally sheet per round (pages 2 to 6 of this pack). Tape it up or put it on the front table.</span></li>
          <li><span>Students write their name and team code on the cover. Team codes are the same as on the table cards (A1, A2, … D4).</span></li>
          <li><span>If you skip a round, students skip that page. The rounds keep their numbers on paper.</span></li>
        </ol></div>
      <div><div class="sec">Each round</div>
        <ol class="steps">
          <li><span>Teams brew their own group's setting. One person measures TDS and weighs the brew; teammates copy the numbers.</span></li>
          <li><span>Everyone tastes all four groups' cups and rates six categories from 1 to 10 (total out of 60).</span></li>
          <li><span>One person per team adds the teammates' totals for each group, and writes those sums, how many teammates tasted, and the team's TDS, brew mass and PE in their team's row.</span></li>
          <li><span>You add each column, divide by the number of tasters to get each group's average (out of 60), and rank the groups. Then announce the ranking: that is the Reveal.</span></li>
        </ol></div>
    </div>
    <div class="card" style="margin-top:auto;font-size:10pt"><b>Same as the app:</b> the ranking uses each group's average total score (sum of all tasters' totals ÷ number of tasters). Highest average ranks 1st. PE = TDS × brew mass ÷ dose (16 g in rounds 1–4, 15 g in round 5). Ideal: TDS 1.15–1.45%, PE 18–22%.</div>
    <div class="foot"><span>${esc(WORKSHOP)} · SJSU Coffee Lab · paper backup</span><span>Instructor pack</span></div>
  </div>`;
}

function tally(r, n) {
  const teams = [];
  GROUPS.forEach((g) => { for (let i = 1; i <= 4; i++) teams.push(g + i); });
  return `<div class="page land" style="--c:#2B1A12;gap:0.1in;padding-top:0.38in">
    <div class="band" style="background:#2B1A12;padding:8px 16px"><div class="t">Round ${r.n}<small>${esc(r.title)} · class tally</small></div>
      <div class="r" style="font-weight:500">${GROUPS.map((g) => `<b>${g}</b> ${esc(r.set[g][0])}`).join(' &nbsp;·&nbsp; ')}</div></div>
    <div style="font-size:9pt;color:#3a3a3c">One person per team fills their row: the team's brew numbers, how many teammates tasted, and the <b>sum of the teammates' totals (of 60)</b> for each group's cup.</div>
    <table class="tally">
      <tr><th rowspan="2">Team</th><th colspan="3">Team brew</th><th rowspan="2" style="width:0.75in">Teammates<br>who tasted</th><th colspan="4">Sum of teammates' totals for each group's cup</th></tr>
      <tr><th>TDS %</th><th>Brew mass g</th><th>PE %</th>${GROUPS.map((g) => `<th style="color:${COLORS[g]}">Group ${g}</th>`).join('')}</tr>
      ${teams.map((t) => `<tr><td class="team" style="color:${COLORS[t[0]]}">${t}</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`).join('')}
      <tr><td class="team"></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
      <tr class="sum"><td colspan="4" style="text-align:right">Column total</td><td></td><td></td><td></td><td></td><td></td></tr>
      <tr class="sum"><td colspan="5" style="text-align:right">Average = column total ÷ total tasters (of 60)</td><td></td><td></td><td></td><td></td></tr>
      <tr class="sum"><td colspan="5" style="text-align:right">Rank (1 = highest average)</td><td></td><td></td><td></td><td></td></tr>
    </table>
    <div class="foot"><span>${esc(WORKSHOP)} · SJSU Coffee Lab · paper backup</span><span>Instructor pack · page ${n}</span></div>
  </div>`;
}

function instructorPack() {
  let n = 1;
  return [instrCover()].concat(ROUNDS.map((r) => tally(r, ++n)));
}

const html = (pages, land) => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${land ? CSS.replace('size: letter;', 'size: letter landscape;') : CSS}</style></head><body>${pages.join('')}</body></html>`;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const jobs = GROUPS.map((g) => [`coffee-lab-workbook-group-${g}.pdf`, html(workbook(g)), false])
    .concat([['coffee-lab-instructor-tally-sheets.pdf', html(instructorPack(), true), true]]);
  for (const [name, doc, land] of jobs) {
    fs.writeFileSync(path.join(OUT, name.replace('.pdf', '.html')), doc);
    await page.setContent(doc, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    if (land) await page.emulateMedia({ media: 'print' });
    await page.pdf({ path: path.join(OUT, name), width: land ? '11in' : '8.5in', height: land ? '8.5in' : '11in', printBackground: true, preferCSSPageSize: false });
    console.log('wrote', name);
  }
  await browser.close();
})();
