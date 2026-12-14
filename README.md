# Coffee Lab Experience workshop app

A phone web app for the SJSU Coffee Lab workshop. Participants scan a QR code, join their team with their name (each table card's QR code carries the team code, for example A2; typing it in still works), and work through four rounds: grind size, extraction time, roast level and filter materials. Each round has two parts:

1. **Brew.** The team brews its own group's coffee. One person per team taps **I'll record** and enters TDS, brew mass, brew time and water temperature; teammates' phones show those numbers live (read-only) as they are typed, and anyone can tap **Take over recording** if the recorder's phone dies. The app calculates PE = TDS × brew mass ÷ dose, using 15 g for the Round 4 AeroPress and 16 g for the other rounds.
2. **Taste.** Each person tastes all four groups' coffee at their stations. The app fills in each group's setting, the taster copies that station's TDS, and rates fragrance, acidity, flavor, body, aftertaste and balance from 1 (terrible) to 10 (excellent).

After a round, the instructor presses **Reveal** and the class ranking shows up on every phone within about 20 seconds: each group's average rating per category and its overall average out of 60. Otherwise the app shows a team only its own entries.

It costs nothing. The pages are hosted free on GitHub Pages, and they save to a Google Sheet through a Google Apps Script web app.

The phone app is laid out like an iOS app: every screen fits on the phone without scrolling. Long screens are split into pages (swipe, or tap Next), each round has Brew / Taste / Results tabs, and a tab bar holds Rounds, My Data, Brew-Off and Guide.

### Number checks

The app checks every number as it is typed. An impossible number (a typo) shows a red message and cannot be saved: TDS below 0.3% or above 4% (13 suggests "Did you mean 1.3%?"), brew mass under 50 g or more than 25 g over the recipe's water (usually the cup was not tared), water temperature outside 50–100 °C. An unusual but possible number shows an amber warning, and the Save button turns into **Save anyway**: TDS outside 0.8–2.0%, brew mass above the water or below 70% of it, water more than 5 °C from the recipe, brew time 1.5 min or more away from the group's own time, and PE below 10% or above 28%. The taster's copy of a station's TDS and the Brew-Off plan (dose, water, temperature, time, TDS, brew mass, votes) get the same kind of checks. Taste scores are picked from 1–10 buttons, so they can't be out of range. The limits are in `LIMITS` near the top of the script in `src/Index.html`; the server refuses the impossible ones too.

## Where things live

| What | Where |
| --- | --- |
| Participant app (in the QR codes) | https://liatrosenfeld.github.io/Coffee-Lab-Workshop/ |
| Instructor page | `https://liatrosenfeld.github.io/Coffee-Lab-Workshop/instructor.html?k=<key>`: the key is in the Config tab of the Sheet, and Coffee Lab > Show app links gives the full link. It is never stored in this repo |
| Intro slides | https://liatrosenfeld.github.io/Coffee-Lab-Workshop/slides.html (also a button on the instructor page) |
| Table cards | https://liatrosenfeld.github.io/Coffee-Lab-Workshop/cards.html |
| Data | The workshop Google Sheet in the sjsucoffeelab@gmail.com account |
| Server (JSON API) | The Apps Script project bound to that Sheet, deployed as a web app at `APP_URL` in `src/server.gs`. Its code is `apps-script/Code.gs` |
| Source code | This repo. GitHub Pages serves the `docs/` folder of this branch |

The pages used to be served from script.google.com, but Google shows "Sorry, unable to open the file" there for anyone signed in to more than one Google account. The GitHub Pages copies call the Apps Script web app without cookies, which avoids that.

**After changing anything in `src/`:** run `node tools/build.js`, commit and push (GitHub Pages updates in a minute or two), then paste or `clasp push` `apps-script/Code.gs` into Apps Script and redeploy the existing deployment (Deploy > Manage deployments > Edit > New version) so the link stays the same.

## Setup

**Follow [SETUP.md](SETUP.md).** It takes about 10 minutes: copy one file into a Google Sheet, press Run, press Deploy.

**Moving to a new Google account?** Follow [MOVING-TO-A-NEW-GOOGLE-ACCOUNT.md](MOVING-TO-A-NEW-GOOGLE-ACCOUNT.md). The QR codes and table cards keep working; only the server link and the instructor key change.

## Files

| Path | What it is |
| --- | --- |
| `apps-script/Code.gs` | **The one file to paste into Apps Script.** It contains the whole app and is generated from `src/` |
| `SETUP.md` | Click-by-click setup guide with pictures |
| `MOVING-TO-A-NEW-GOOGLE-ACCOUNT.md` | Step-by-step guide to stand the app up on a new Google account |
| `printables/` | Paper backup workbooks (one per group) and instructor tally sheets, as PDFs |
| `tools/paper-backup/build-workbook.js` | Rebuilds the paper backup PDFs (needs Playwright) |
| `src/server.gs` | Server: reads setup tabs, saves entries, computes rankings, instructor controls |
| `src/setup.gs` | Sheet setup (`setupWorkshop`), the "Coffee Lab" menu, links, clearing results |
| `src/Index.html` | The participant phone app |
| `src/Instructor.html` | The instructor page (opened only with the secret key link) |
| `src/Cards.html` | Printable table cards, one per team |
| `src/Slides.html` | The intro slides (copied from the Claude Slides deck) |
| `docs/*.html` | The GitHub Pages copies of the pages, generated by `tools/build.js` |
| `tools/build.js` | Combines `src/` into `apps-script/Code.gs` and writes the `docs/` pages. Run `node tools/build.js` after editing `src/` |
| `test/` | Tests that run the built file against a fake Sheet and click through the app in a headless browser |

## Before the workshop

- **Teams per group:** set them on the instructor page (Teams per group > Save teams). The setup starts with 4 teams per group (A1–D4). **Open printable table cards** on the same page prints one card per team, each with its own QR code (the link ends in `?team=A2`, so students only type their name), the team code and that group's settings.
- **Rounds, Groups and Settings tabs:** these hold each round's text, recipe and dose, and each group's setting and timer for each round, copied from the workbooks. Edit them to change the experiment. The app picks up changes the next time a page loads.
- **Config tab:** the workshop name and **Saving open** (set it to FALSE after the workshop to stop new entries).
- **Stations:** put each group's TDS reading on a card or whiteboard at its station so tasters can copy it.
- Do a test run on the lab Wi-Fi with two phones.

## During the workshop

Open the instructor link (Coffee Lab > Show app links in the Sheet) on a laptop or tablet. It ends in a secret key from the **Instructor key** row of the Config tab; change that key to stop an old link from working. For each round you can:

- **Close round / Open round:** a closed round can't be saved to. Every round starts open.
- **Reveal ranking:** shows the ranking on everyone's phones. You see the live ranking before you reveal it.
- **Update with late cards:** recalculates a revealed ranking after more cards come in.

The "Who has saved" table shows each team's PE and how many teammates have rated.

## After the workshop

Everything is in the Sheet: the Measurements, Tasting, Reflections, BrewOff and Rankings tabs. Every save is a new row, and the app uses the latest one, so earlier versions stay on record. Use **File > Download** to get Excel or CSV.

To reuse the app, use **File > Make a copy** to archive this year's Sheet, then choose **Coffee Lab > Start a new workshop (clear results)** in the original. The links and QR codes stay the same.

## Running the tests

```
node tools/build.js               # rebuild apps-script/Code.gs from src/
node test/server.test.js          # server logic with 13 simulated teams
NODE_PATH=$(npm root -g) node test/ui.test.js   # clicks through the phone app and instructor page (needs Playwright)
```
node test/qa.test.js              # QA checks: real student and instructor actions, edge inputs, no scrolling in Safari
node test/busy.test.js            # setup changes reach phones at once; saves survive a busy or flaky connection
node test/load-test.js <key>      # mock workshop on the LIVE app: 48 phones, 4 rounds (writes Mock rows; clear results afterwards)
node test/live-check.js           # after publishing: the live site matches this code and the backend was redeployed (read-only)
bash test/run-all.sh              # everything except the live check; add --live after publishing
```

### QA checks before every publish

`test/qa.test.js` prints one PASS or FAIL line per check, in plain words, for example "An impossible water temperature (930 °C) is refused". It uses two or more phones on the same team (one recorder, teammates watching), an instructor page, and phone screens the size Safari leaves with its address bar showing (iPhone 15: 390×664, iPhone SE: 375×548). Screenshots of failed checks go to `test/shots/qa-*.png`.

Publish only when `bash test/run-all.sh` ends with "All tests passed", then run `node test/live-check.js` (it needs internet access to github.io and script.google.com, so run it from a computer, not the cloud container).
