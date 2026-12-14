# Moving the app to a new Google account

Everything the app needs is in this GitHub repository. If the Coffee Lab ever gets a new Google account (or the old one is lost), you can stand the app up there in about 15 minutes. **The QR codes, the printed table cards and the participant link do not change**, because the pages students open live on GitHub, not on Google.

## What lives where

| Part | Where it lives | Moves with the Google account? |
| --- | --- | --- |
| The phone app, instructor page, slides and table cards | GitHub Pages: https://liatrosenfeld.github.io/Coffee-Lab-Workshop/ (the `docs/` folder of this repo) | **No.** It stays the same |
| The server code (saves and reads data) | Google Apps Script, inside the Google Sheet. The code is `apps-script/Code.gs` in this repo | Yes: you paste it in again |
| The data (teams, scores, rankings) and the setup tabs | The Google Sheet | Yes: the setup builds a fresh Sheet. Old results stay in the old Sheet |
| The instructor key | The Config tab of the Sheet. It is made automatically and is **never** stored on GitHub | Yes: the new Sheet makes a new key, so the instructor link changes |
| The paper backup workbooks | `printables/` in this repo, and `tools/paper-backup/` to rebuild them | No |

## Before you start (only if the old account still works)

- **Keep the old results:** open the old Sheet and use **File > Download > Microsoft Excel**, or share it with the new account. The new Sheet starts empty.
- **Changed recipes or settings by hand?** The new Sheet starts with the recipes and group settings written in `src/setup.gs` (5 rounds, groups A–D). If you edited the Rounds or Settings tabs in the old Sheet, copy those rows over after Step 5, or ask Claude to update `src/setup.gs` first.

## Step 1. Sign in to the new account

Open a **Chrome Incognito window** (File > New Incognito Window) and sign in there with the new Google account only. Apps Script often shows "Sorry, unable to open the file" when a browser is signed in to several accounts.

## Step 2. Copy the code

In the same window, open [apps-script/Code.gs](https://github.com/LiatRosenfeld/Coffee-Lab-Workshop/blob/claude/project-thread-i2i81l/apps-script/Code.gs) and click **Copy raw file** (the two overlapping squares above the code, on the right).

## Step 3. Make the Sheet and paste the code

1. Go to [sheets.new](https://sheets.new) and name the Sheet **Coffee Lab Workshop**.
2. Click **Extensions > Apps Script**. A tab opens with a file called `Code.gs`.
3. Click in the code, press **⌘A** (Windows: Ctrl+A), then **⌘V** (Ctrl+V) to paste over everything. Click the **Save** icon.

## Step 4. Run the setup

1. In the drop-down next to **Run**, choose **setupWorkshop**, then click **Run**.
2. Google asks for permission: **Review permissions** > pick the new account > **Advanced** > **Go to Untitled project (unsafe)** > **Allow**. (Google shows this warning for any script it hasn't reviewed, including your own.)
3. The log at the bottom says **Done! Created tabs**. The Sheet now has the Config, Rounds, Groups, Settings, Teams and result tabs.

## Step 5. Publish the server

1. Click the blue **Deploy** button > **New deployment**.
2. Click the gear next to "Select type" and choose **Web app**.
3. **Execute as: Me**. **Who has access: Anyone**.
4. Click **Deploy**, then **Copy** under **Web app URL**. It looks like `https://script.google.com/macros/s/AKfy…/exec`.

## Step 6. Send Claude the new Web app URL

Paste the URL into the project chat and say "this is the new server link". Claude will:

1. Put the link in `APP_URL` in `src/server.gs`, run `node tools/build.js`, and publish the pages on GitHub (the phone app now saves to the new Sheet).
2. Give you an updated `apps-script/Code.gs`, which you paste in once more (Step 3), then **Deploy > Manage deployments >** pencil **> Version: New version > Deploy**. The URL stays the same.

Doing it yourself instead: in `src/server.gs`, replace the link in the line `var APP_URL = '…';`, run `node tools/build.js`, commit and push to the `claude/project-thread-i2i81l` branch, then paste and redeploy as above.

## Step 7. Get the new instructor link and test

1. Reload the Sheet. A **Coffee Lab** menu appears. Click **Coffee Lab > Show app links**. The instructor link ends in a new secret key. Keep it to yourself and bookmark it.
2. On a phone, scan a table card (or open https://liatrosenfeld.github.io/Coffee-Lab-Workshop/), join a team with a test name and save a measurement. It should show up in the Measurements tab and on the instructor page.
3. On the instructor page, set **Teams per group** and **Rounds in this workshop** if they differ from the defaults (4 teams per group, all 5 rounds).
4. Before the real workshop, click **Start a new workshop** on the instructor page (or **Coffee Lab > Start a new workshop (clear results)**) to remove the test rows.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| "Sorry, unable to open the file at this time" | Use an Incognito window signed in only to the new account |
| Test saves don't show up in the new Sheet, or phones can't reach the server | Step 6 isn't finished: the pages still point to the old server link |
| "This instructor link is not valid" | You're using the old instructor link. Get the new one from Coffee Lab > Show app links |
| "Script function not found: doGet" | The paste wasn't saved. Paste again, Save, then make a New version |

## For whoever maintains the code

- `src/` is the source. `node tools/build.js` writes `apps-script/Code.gs` (the one file for Apps Script) and the `docs/` pages, with the server link from `APP_URL` baked in as `window.API_URL`.
- Deploying with [clasp](https://github.com/google/clasp) instead of pasting: `npm i -g @google/clasp`, `clasp login` as the Google account, `clasp clone <scriptId>` (the ID is under Project Settings in the Apps Script editor), copy `apps-script/Code.gs` over `Code.js`, `clasp push -f`, then `clasp deploy -i <deploymentId>` to keep the same link. `apps-script/appsscript.json` is the project manifest. `.clasp.json` holds the script ID for one account, so it is not committed.
- Script Properties (recorder, cache generation, `mig:*` flags, `workshopId`) are made by the code as it runs. A new account needs none set by hand.
- Run `bash test/run-all.sh` before publishing changes.
