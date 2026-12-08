# Coffee Lab Experience workshop app

A phone web app for the SJSU Coffee Lab workshop. Participants scan a QR code, join their team with their name and a team code (for example A2), and work through four rounds: grind size, extraction time, roast level and filter materials. Each round has two parts:

1. **Brew.** The team brews its own group's coffee and enters TDS, brew mass, brew time and water temperature once. The app calculates PE = TDS × brew mass ÷ dose, using 15 g for the Round 4 AeroPress and 16 g for the other rounds.
2. **Taste.** Each person tastes all four groups' coffee at their stations. The app fills in each group's setting, the taster copies that station's TDS, and rates fragrance, acidity, flavor, body, aftertaste and balance from 1 (terrible) to 10 (excellent).

After a round, the instructor presses **Reveal** and the class ranking shows up on every phone within about 20 seconds: each group's average rating per category and its overall average out of 60. Otherwise the app shows a team only its own entries.

It runs entirely on one Google account and costs nothing. Google Apps Script hosts the app, and the data goes into a Google Sheet.

## Setup

**Follow [SETUP.md](SETUP.md).** It takes about 10 minutes: copy one file into a Google Sheet, press Run, press Deploy.

## Files

| Path | What it is |
| --- | --- |
| `apps-script/Code.gs` | **The one file to paste into Apps Script.** It contains the whole app and is generated from `src/` |
| `SETUP.md` | Click-by-click setup guide with pictures |
| `src/server.gs` | Server: reads setup tabs, saves entries, computes rankings, instructor controls |
| `src/setup.gs` | Sheet setup (`setupWorkshop`), the "Coffee Lab" menu, links, clearing results |
| `src/Index.html` | The participant phone app |
| `src/Instructor.html` | The instructor page (opened only with the secret key link) |
| `src/Cards.html` | Printable table cards, one per team (`?view=cards`) |
| `tools/build.js` | Combines `src/` into `apps-script/Code.gs`. Run `node tools/build.js` after editing `src/` |
| `test/` | Tests that run the built file against a fake Sheet and click through the app in a headless browser |

## Before the workshop

- **Teams per group:** set them on the instructor page (Teams per group > Save teams). The setup starts with 4 teams per group (A1–D4). **Open printable table cards** on the same page prints one card per team, each with the QR code, the team code and that group's settings.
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

To reuse the app, use **File > Make a copy** to archive this year's Sheet, then choose **Coffee Lab > Start a new workshop (clear results)** in the original. The link and QR code stay the same.

## Running the tests

```
node tools/build.js               # rebuild apps-script/Code.gs from src/
node test/server.test.js          # server logic with 13 simulated teams
NODE_PATH=$(npm root -g) node test/ui.test.js   # clicks through the phone app and instructor page (needs Playwright)
```
