# Tasks Tracker

A personal tracker for one-off and repeating tasks (weekly, monthly, yearly). It shows what is due this week and this month, and you tick things done. It is not a reminder app: it sends no notifications.

It runs in Safari on iPhone as a Home Screen app. Plain HTML, CSS and JavaScript, the same stack as the Workout Tracker. The data is stored in a SQLite database inside the browser, using sql.js. There is no server, no account, and no build step.

- The approved spec is [TASKS-TRACKER-BRIEF.md](TASKS-TRACKER-BRIEF.md).
- The change history, phase by phase, is in [CHANGES.md](CHANGES.md).

## How it works, in database terms

| Thing | What it is |
|---|---|
| `tasks` table | One row per task you create. Archive is a soft delete (`archived = 1`). |
| `schedules` table | One generated row per task per due date. `done_on` is the date you ticked it; NULL means pending. |
| Saving a repeating task | Inserts one `schedules` row for every date from the start date to the horizon. |
| The horizon | The last date the schedule covers. It never moves by itself. When it passes, the planner shows a warning; edit the task and move the horizon later. |
| Constraints and triggers | In [js/db/schema.js](js/db/schema.js): CHECK constraints on every enumerated value, the kind-specific columns and the dates, a partial unique index on active names, ON DELETE CASCADE, and three triggers (scheduled dates cannot be moved; a new schedule row must match its task's rule; `created_at` is write-once). |
| Done on time / late / early | Worked out by comparing `done_on` with `scheduled_date`. Nothing else is stored. |

The whole database is one SQLite file, kept in the browser's IndexedDB storage and saved after every change.

## Run it on your PC (for testing)

Browsers refuse to load the SQLite engine (the `.wasm` file) from a page opened by double-clicking `index.html`. The page must come from a small local web server. Node.js is already on your PC, so:

1. Open Command Prompt in the `Tasks-Tracker` folder. (In File Explorer, click the address bar, type `cmd` and press Enter.)
2. Run: `node tools/serve.mjs`
3. Open the address it prints: http://127.0.0.1:8080
4. Press Ctrl+C in Command Prompt to stop the server.

`tools/serve.mjs` is a testing tool only. It needs no download, it is not part of the app, and it is not published. (The Workout Tracker's `npx http-server -c-1` works here too, if you prefer it.) If port 8080 is busy, for example because the Workout Tracker server is running, use another port: `set PORT=8081` then `node tools/serve.mjs`.

**Try it on the iPhone before publishing (optional).** Start the server as above. It also prints an address starting with `192.168.` (or `10.`). Open that address in Safari on the iPhone while both are on the same Wi-Fi. Windows may ask once whether Node.js may accept network connections: allow it on private networks. This copy keeps its own data, separate from the GitHub Pages copy, and offline support does not work on it (browsers allow that only on `https://` addresses).

## Tests

The tests cover the schedule rules in section 10 of the brief (weekly Friday, monthly 31st clamp, yearly 29 Feb clamp, horizon shorten and extend, delete this and delete all future, past occurrences protected, late and early ticks, past, current and future month views, midnight and month ends), plus the constraints and triggers in section 4, the rule-change behaviour in section 7, and backup import and undo. Each test uses a fresh in-memory database, so your real data is never touched.

Two ways to run the same tests:
- **In Command Prompt:** `node tests/run-node.mjs`. The last line says, for example, `59 of 59 tests passed.`
- **In a browser:** start the local server, then open http://127.0.0.1:8080/tests/

## Publish on GitHub Pages

GitHub Pages serves the files of a GitHub repository as a website, for free. Only the app's code goes there. Your task data never leaves the phone.

Repository: https://github.com/somnathhzr-design/Tasks-Tracker (public, because free Pages needs a public repository). App address: **https://somnathhzr-design.github.io/Tasks-Tracker/**

One-time setup (done 14 December 2026): `git init`, first commit on `master`, `git remote add origin https://github.com/somnathhzr-design/Tasks-Tracker.git`, `publish.cmd`. GitHub switched Pages on for the `gh-pages` branch by itself (Settings, then Pages: source **Deploy from a branch**, branch **gh-pages**, folder **/ (root)**).

**What is uploaded:** `publish.cmd` builds a `gh-pages` branch from your last commit, with no history, and leaves out the brief, the `tests` and `tools` folders and `publish.cmd` itself. Your local branch, with its full history, is never pushed. (Same approach as the Workout Tracker.)

**To publish later changes:** commit them, change the version text in both `js/version.js` and `version.json` (same text in both, for example `2026-12-20.1`), commit again, then run `publish.cmd`. The app shows "A new version is ready. Reload" when it sees the newer `version.json`.

**Your data is safe when you publish.** The data lives in the phone's browser storage for the app's address, not in these files. As long as the address stays the same, an update only replaces the code.

## Install on iPhone

1. Open the GitHub Pages address in **Safari** (not another browser).
2. Tap **Share**, then **Add to Home Screen**. Keep the name "Tasks" or change it, and tap **Add**.
3. Open the app from the new Home Screen icon. It opens full screen, without Safari's address bar.
4. From then on, always use the Home Screen icon. The Home Screen app and a Safari tab keep **separate data**.

After the first open with a connection, the app also opens with no signal. Its files are kept by `sw.js`, the *service worker*: a small script the browser keeps between the app and the network, like a cache in front of a table. It uses "network first": online it fetches the latest files; offline, or when the network takes more than 3 seconds, it uses the saved copy. It never touches the database.

**Home Screen install check (phase P6), what was and was not verified on 13 December 2026:**
- Verified: the manifest, the three icon sizes, the Apple Home Screen tags in `index.html`, safe-area padding for the notch and home bar, a phone-width layout (375 px) in light and dark mode, and that data survives a page reload.
- Not verified: the actual install on an iPhone, and offline opening. The preview browser used for testing does not run service workers. `sw.js` is the same code as the Workout Tracker's, with this app's file list. Please do the four install steps above once and open the app in flight mode to confirm.

## Your data and backups

Your data is stored only in this browser's storage on the phone. Nothing is sent anywhere. Browser storage can be cleared (removing the app from the Home Screen, or clearing Safari's website data, deletes it), so **export a backup regularly**. The Backup tab shows a red dot when your last export was 7 or more days ago. (Same design as the Workout Tracker.)

- **Export:** Backup tab, **Export backup**. On iPhone the Share sheet opens: choose **Save to Files**. On a PC the file downloads. The file is named `tasks-tracker-YYYY-MM-DD.sqlite`. It is the whole SQLite database, so you can also open it in any SQLite tool (for example DB Browser for SQLite) and query `tasks` and `schedules`.
- **Import:** **Import backup**, then choose a `.sqlite` backup file. The app checks it first: it must be a SQLite file that passes an integrity check, has the `tasks` and `schedules` tables, and is not from a newer app version. It then shows what is in your current data and in the file, and asks you to confirm, because import **replaces all current data**.
- **Undo last import:** before an import replaces your data, one safety copy is kept. **Undo last import** brings it back, once.

**iPhone note:** the Home Screen app and a normal Safari tab keep separate storage. To move data between them, export from one and import into the other.

## Using the app

- **Planner** (second tab): **Add task**, choose Once, Weekly, Monthly or Yearly, and pick the dates. A weekly task has one weekday; for twice a week, create two tasks. A monthly day that a month does not have (for example the 31st) falls on the month's last day; 29 February falls on 28 February in other years. The day of the month is picked from a 7-column grid, the month (yearly) from a drop-down list. The list shows each task's name and how often. Tap a task to open it full screen: its schedule dates, next due date and status are shown there, and you can edit it, change its horizon, or archive it.
- **Month** (first tab): the current month opens first. Use the arrows for past and future months. Three sections: Weekly (this week only in the current month; in past and future months one folded line per task with a red count of unticked occurrences, tap it to open), Monthly (monthly and one-off tasks) and Yearly. Tap a task to tick it done (today's date is recorded); tap it again to untick. The **···** button deletes this occurrence, or this and all future occurrences of that task. Past occurrences cannot be deleted.

## Files

| Path | What it holds |
|---|---|
| `index.html`, `css/style.css` | The page and its look |
| `js/app.js` | Start-up: opens the database, starts the two screens |
| `js/db/` | `schema.js` (tables, constraints, triggers), `db.js` (open, migrate, save), `storage.js` (IndexedDB) |
| `js/dates.js` | Calendar dates and the schedule rules (pure functions) |
| `js/data/` | `tasks-data.js` (planner procedures), `schedule-data.js` (month view, tick, delete) |
| `js/views/` | `month.js`, `planner.js` and `backup.js`, the three screens |
| `js/backup.js` | Export, import checks, undo import |
| `tests/` | The tests (browser page and Command Prompt runner) |
| `tools/` | `serve.mjs` (local test server) and `make-icons.mjs` (draws the icon PNGs) |
| `vendor/` | sql.js and the Lucide icons, unchanged third-party files |
| `sw.js`, `manifest.webmanifest`, `icons/`, `version.json`, `js/version.js`, `js/update-check.js` | Home Screen app, offline support and the "new version" check |
| `publish.cmd` | Publishes to GitHub Pages |

## App icon

`icons/` holds the Home Screen icon in three sizes (180, 192 and 512 pixels): the Lucide "list-checks" drawing in white on an indigo square. `tools/make-icons.mjs` drew them (`node tools/make-icons.mjs` redraws them). Because the drawing is Lucide's, the Lucide licence below covers it.

## Third-party files and licences

| Library | Version | Files in this project | Licence | Licence text |
|---|---|---|---|---|
| sql.js (SQLite for the browser) | 1.17.0 | `vendor/sql.js/sql-wasm.js`, `vendor/sql.js/sql-wasm.wasm` | MIT | [vendor/sql.js/LICENSE](vendor/sql.js/LICENSE) |
| Lucide icons (lucide-static) | 1.90.0 | `vendor/lucide/sprite.svg` (13 of its icons), and the drawing in `icons/` | ISC, plus MIT for icons derived from Feather | [vendor/lucide/LICENSE](vendor/lucide/LICENSE) |

Both files were copied unchanged from the Workout Tracker's `vendor` folder, except that `sprite.svg` keeps only the 13 icons this app uses (calendar-days, check, chevron-down (not used yet), chevron-left, chevron-right, circle-alert, circle-check, database-backup, download, ellipsis, list-checks, plus, share), with Lucide's licence line kept at the top.

**Lucide licence note:** Lucide is published under the **ISC License**. A listed set of its icons, derived from the Feather project, is under the **MIT License** (Copyright (c) 2013-present Cole Bemis). Both are permissive: you may use, copy and change the icons, also in a public repository, as long as the licence text is kept with them. The exact text is in [vendor/lucide/LICENSE](vendor/lucide/LICENSE), copied unchanged (it was checked against https://github.com/lucide-icons/lucide/blob/main/LICENSE for the Workout Tracker on 11 December 2026). Keep that file whenever the icons are published.

**sql.js licence:** MIT. The text is in [vendor/sql.js/LICENSE](vendor/sql.js/LICENSE). Source: https://github.com/sql-js/sql.js
