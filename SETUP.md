# Setting up the Coffee Lab app (about 10 minutes)

You'll copy one file into a Google Sheet, press Run once, and press Deploy once. You don't need to know any code. The pictures are illustrations, so Google's screens may look a little different.

## Before you start

Open a **Chrome Incognito window** (File > New Incognito Window) and sign in there as **sjsucoffeelab@gmail.com**. Apps Script often fails with "Sorry, unable to open the file" when a browser is signed in to several Google accounts. Incognito avoids that.

## Step 1. Copy the code

1. In the same window, open [apps-script/Code.gs](https://github.com/LiatRosenfeld/Coffee-Lab-Workshop/blob/claude/project-thread-i2i81l/apps-script/Code.gs) on GitHub. If GitHub asks, sign in with your own GitHub account.
2. Above the code on the right there's a **Copy raw file** button (two overlapping squares). Click it. The whole app is now on your clipboard.

## Step 2. Make the Sheet

1. Go to [sheets.new](https://sheets.new). A blank Google Sheet opens.
2. Click **Untitled spreadsheet** at the top left and name it **Coffee Lab Workshop**.

## Step 3. Open the script editor

![Extensions menu, then Apps Script](docs/setup/1-extensions.svg)

Click **Extensions > Apps Script**. A new tab opens with a file called `Code.gs` that has a few lines in it.

## Step 4. Paste and run the setup

![Paste, save, choose setupWorkshop, Run](docs/setup/2-editor.svg)

1. Click inside the code area, press **Ctrl+A** (Mac: **⌘A**) to select everything, then **Ctrl+V** (Mac: **⌘V**) to paste over it.
2. Click the **Save** icon (the floppy disk).
3. In the drop-down next to **Run**, choose **setupWorkshop**.
4. Click **Run**.

## Step 5. Give permission (first time only)

![Review permissions, choose the account, Advanced, Allow](docs/setup/3-permission.svg)

1. Click **Review permissions**.
2. Choose **sjsucoffeelab@gmail.com**.
3. Google says it hasn't verified the app. Click **Advanced**, then **Go to Untitled project (unsafe)**. This warning appears for any script Google hasn't reviewed, including your own.
4. Click **Allow**.

The script finishes running. The **Execution log** at the bottom says **Done! Created tabs**. Go back to the Sheet tab: it now has tabs for Config, Rounds, Groups, Settings, Teams and the results.

## Step 6. Publish the app

![Deploy, New deployment, Web app, Anyone, Copy the URL](docs/setup/4-deploy.svg)

1. Back in the script editor, click the blue **Deploy** button (top right) > **New deployment**.
2. Click the **gear** next to "Select type" and choose **Web app**.
3. Set **Execute as** to **Me (sjsucoffeelab@gmail.com)**.
4. Set **Who has access** to **Anyone**.
5. Click **Deploy**. If Google asks for permission again, repeat Step 5.
6. Click **Copy** under **Web app URL**.

That URL is the server link. The pages students open are on GitHub (https://liatrosenfeld.github.io/Coffee-Lab-Workshop/), and they need to know this link: if it is new, send it to Claude, who puts it in `APP_URL` in `src/server.gs` and republishes (see Step 6 of [MOVING-TO-A-NEW-GOOGLE-ACCOUNT.md](MOVING-TO-A-NEW-GOOGLE-ACCOUNT.md)). The QR codes stay the same. For the instructor page link, go back to the Sheet and click **Coffee Lab > Show app links**. It has a long secret key at the end (from the **Instructor key** row of the Config tab), so students can't guess it. Keep it to yourself.

## Step 7. Try it

- Open https://liatrosenfeld.github.io/Coffee-Lab-Workshop/ on your phone. Join as team **A1** with any name, then save a measurement.
- Open the instructor link on your computer. Team A1 should show up.
- In the Sheet, the Measurements tab should have a new row. Delete your test rows before the workshop.

Print the table cards from the instructor page (**Open printable table cards**).

## Changing things later

- **Teams per group:** on the instructor page, set the number for each group under **Teams per group** and click **Save teams**. Then click **Open printable table cards** to print cards that match.
- **Settings, recipes or the workshop name:** edit the Settings, Rounds or Config tab in the Sheet. The app picks up the change the next time someone loads the page. No redeploy is needed.
- **A new version of the code:** paste the new `Code.gs` over the old one and click Save. Then go to **Deploy > Manage deployments**, click the **pencil**, set **Version** to **New version**, and click **Deploy**. The URL and QR code stay the same.
- **Next year's workshop:** use **File > Make a copy** to keep this year's results. Then in the original Sheet choose **Coffee Lab > Start a new workshop (clear results)**. The Coffee Lab menu shows up once you reload the Sheet.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| "Sorry, unable to open the file at this time" | Use an Incognito window signed in only as sjsucoffeelab@gmail.com |
| "Script function not found: doGet" | The paste wasn't saved. Paste again, click Save, then make a new version (see above) |
| The phone shows an old version | Make a new version in Manage deployments, then reload the page on the phone |
| "Team code is not on the list" | Add the code to the Teams tab, or check the table card |
| "Round is not open yet" | Open the round on the instructor page |
