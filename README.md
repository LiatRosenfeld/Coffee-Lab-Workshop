# Coffee Lab Experience workshop app

A phone web app for the SJSU Coffee Lab workshop. Participants scan a QR code, join their team with their name and a team code (for example A2), and work through four rounds: grind size, extraction time, roast level and filter materials. Each round has two parts:

1. **Brew.** The team brews its own group's coffee and enters TDS, brew mass, brew time and water temperature once. The app calculates PE = TDS × brew mass ÷ dose, using 15 g for the Round 4 AeroPress and 16 g for the other rounds.
2. **Taste.** Each person tastes all four groups' coffee at their stations. The app fills in each group's setting, the taster copies that station's TDS, and rates fragrance, acidity, flavor, body, aftertaste and balance from 1 (terrible) to 10 (excellent).

After a round, the instructor presses **Reveal** and the class ranking shows up on every phone within about 20 seconds: each group's average rating per category and its overall average out of 60. Otherwise the app shows a team only its own entries.

It runs entirely on one Google account and costs nothing. Google Apps Script hosts the app, and the data goes into a Google Sheet.

## Files

| Path | What it is |
| --- | --- |
| `apps-script/Code.gs` | Server: reads setup tabs, saves entries, computes rankings, instructor controls |
| `apps-script/Setup.gs` | The "Coffee Lab" menu in the Sheet: creates and fills the tabs, shows links, clears results |
| `apps-script/Index.html` | The participant phone app |
| `apps-script/Instructor.html` | The instructor page (passcode protected) |
| `apps-script/appsscript.json` | Apps Script settings (web app, time zone) |
| `test/` | Local tests that run the server code against a fake Sheet and click through the app in a headless browser |

## One-time setup (about 15 minutes)

Do this while signed in to the dedicated Google account.

1. Go to [sheets.new](https://sheets.new) to create a Google Sheet, and name it something like "Coffee Lab Workshop".
2. In the Sheet, choose **Extensions > Apps Script**.
3. In the script editor:
   - Replace everything in the default `Code.gs` file with the contents of `apps-script/Code.gs`.
   - Click **+ > Script** and name it `Setup`. Paste in `apps-script/Setup.gs`.
   - Click **+ > HTML** and name it `Index`. Paste in `apps-script/Index.html`.
   - Click **+ > HTML** and name it `Instructor`. Paste in `apps-script/Instructor.html`.
   - Open **Project Settings** (gear icon), tick **Show "appsscript.json" manifest file in editor**, then open `appsscript.json` and replace it with `apps-script/appsscript.json`.
   - Click **Save**.
4. Go back to the Sheet and reload it. A **Coffee Lab** menu appears. Choose **Coffee Lab > Set up workshop tabs**. Google asks you to authorize the script the first time. Choose the dedicated account, then **Advanced > Go to project (unsafe) > Allow**. Google shows this warning for any script that hasn't been through its review, including one you wrote yourself.
5. In the script editor, choose **Deploy > New deployment**. Click the gear next to "Select type" and pick **Web app**. Set **Execute as: Me** and **Who has access: Anyone**, then click **Deploy**.
6. Back in the Sheet, choose **Coffee Lab > Show app links**. You'll see:
   - the participant link, which goes in the QR code,
   - the instructor link (the same link with `?view=instructor` at the end),
   - the instructor passcode.

If you change the code later, use **Deploy > Manage deployments > Edit > Version: New version** to keep the same link.

## Before the workshop

- **Teams tab:** the setup creates A1–A4, B1–B4, C1–C4 and D1–D4. Delete the ones you don't need, or add more. Print one code on each table card, next to the QR code.
- **Rounds, Groups and Settings tabs:** these hold each round's text, recipe and dose, and each group's setting and timer for each round, copied from the workbooks. Edit them to change the experiment. The app picks up changes the next time a page loads.
- **Config tab:** the workshop name, the instructor passcode, and **Saving open** (set it to FALSE after the workshop to stop new entries).
- **Stations:** put each group's TDS reading on a card or whiteboard at its station so tasters can copy it.
- Do a test run on the lab Wi-Fi with two phones.

## During the workshop

Open the instructor link on a laptop or tablet and enter the passcode. For each round you can:

- **Close round / Open round:** a closed round can't be saved to. Every round starts open.
- **Reveal ranking:** shows the ranking on everyone's phones. You see the live ranking before you reveal it.
- **Update with late cards:** recalculates a revealed ranking after more cards come in.

The "Who has saved" table shows each team's PE and how many teammates have rated.

## After the workshop

Everything is in the Sheet: the Measurements, Tasting, Reflections, BrewOff and Rankings tabs. Every save is a new row, and the app uses the latest one, so earlier versions stay on record. Use **File > Download** to get Excel or CSV.

To reuse the app, use **File > Make a copy** to archive this year's Sheet, then choose **Coffee Lab > Start a new workshop (clear results)** in the original. The link and QR code stay the same.

## Running the tests

```
node test/server.test.js          # server logic with 13 simulated teams
NODE_PATH=$(npm root -g) node test/ui.test.js   # clicks through the phone app and instructor page (needs Playwright)
```
