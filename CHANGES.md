# Changes

Log of changes, one entry per phase (brief section 9). Newest at the bottom.
The user chose to build phases P0 to P6 in one pass on 13 December 2026, without a stop for approval between phases.
Nothing has been committed or pushed to Git.

---

## P0: folder, app shell, storage, sql.js (13 Dec 2026)

- Copied the SQLite engine unchanged from the Workout Tracker: `vendor/sql.js/sql-wasm.js`, `sql-wasm.wasm`, `LICENSE` (sql.js 1.17.0, MIT).
- Storage as decided for the Workout Tracker: the whole SQLite database is kept as bytes in IndexedDB and saved after every change. `js/db/storage.js` and `js/db/db.js` are the Workout Tracker's files, with this app's own store name (`tasks-tracker`) so the two apps never share data. `db.js` also gained four small query helpers (`queryAll`, `queryOne`, `run`, `inTransaction`).
- Migration runner as in the Workout Tracker: numbered migrations, `PRAGMA user_version`, each migration in its own transaction. Foreign keys are switched on for every connection (needed for ON DELETE CASCADE).
- App shell: `index.html` with two screens (Month and Planner) and a bottom tab bar, `css/style.css` (phone first, light and dark follow the phone's setting), `js/app.js` (start-up), `js/ui.js`, `js/icons.js`.
- "Catch-up runs on open" (brief 2): nothing is generated in the background, so catch-up here means reading today's date again. The app does that on every redraw, when it comes back to the screen, and once a minute while it is open (so it is right after midnight).

Files: `index.html`, `css/style.css`, `js/app.js`, `js/ui.js`, `js/icons.js`, `js/db/db.js`, `js/db/storage.js`, `vendor/sql.js/*`, `.gitignore`.

## P1: data layer, schedule generation, tests (13 Dec 2026)

- `js/db/schema.js`, migration 1, exactly the data model of brief section 4:
  - `tasks`: CHECK on `kind`, `weekday` 0 to 6, `day_of_month` 1 to 31, `month` 1 to 12, `archived` 0 or 1, non-blank name, valid `YYYY-MM-DD` dates (a date SQLite's `date()` gives back unchanged, so 30 February is refused), `horizon_date >= start_date`, and one CHECK that each kind has exactly its own columns (for example `due_date` only when kind = 'once'). Yearly days must exist in that month in some year (29 Feb yes, 31 Apr no).
  - Unique active names: partial unique index on `name COLLATE NOCASE WHERE archived = 0`.
  - `schedules`: FK to `tasks` with ON DELETE CASCADE, UNIQUE (`task_id`, `scheduled_date`), date checks, index on `scheduled_date`.
  - Triggers (the brief lists none by name; these enforce its rules inside the database):
    1. `schedules_date_fixed`: scheduled dates cannot be moved (brief 5).
    2. `schedules_insert_check`: a new schedule row must belong to an active task and fall on a date the task's rule gives, inside its start and horizon (or on the due date of a once task), with the month-end clamp.
    3. `tasks_created_at_fixed`: `created_at` is written once.
- `js/dates.js`: local calendar dates as text, never converted to UTC (UTC is used only inside the arithmetic so daylight-saving changes cannot shift a day). The schedule rules: weekly, monthly with the last-day clamp, yearly with the 29 Feb clamp, once.
- `js/data/tasks-data.js`: create (writes every row from start to horizon), edit, change horizon (extend adds rows after the old horizon; shorten removes pending rows after the new one and keeps done rows), archive.
- `js/data/schedule-data.js`: the month view query, tick, untick, delete this occurrence, delete this and all future.
- Tests: `tests/tests.js` (51 tests), run in a browser at `tests/index.html` or in Command Prompt with `node tests/run-node.mjs`. Result on 13 Dec 2026: **51 of 51 passed**, in both.

## P2: planner screen (13 Dec 2026)

- `js/views/planner.js`: active tasks grouped by kind (One-off, Weekly, Monthly, Yearly), each with its rule ("Every Friday", "Every month on the 31st", "Every year on 29 Feb") and its start and horizon.
- Add or edit in a bottom sheet: name, kind, then the kind's fields: a calendar date picker (once), a Mon to Sun picker (weekly), a day picker (monthly), month and day pickers (yearly, only days that exist in that month). Start and horizon use the phone's calendar picker. Defaults for a new task: start today, horizon one year later.
- Hints under the day picker for the 29th to 31st and for 29 February.
- A repeating task whose horizon has passed shows "Schedule ended on ... Change the horizon to continue."
- Archive with a confirmation. A duplicate active name gets a plain message.

## P3: main window, month view (13 Dec 2026)

- `js/views/month.js`: month and year header with previous and next buttons, "Back to this month", and a label saying this, past or future month.
- Summary line: done and pending counts for the viewed month, with a progress bar.
- Layout option C for every month: Weekly, Monthly, Yearly sections, each ordered by due date.
  - Weekly, current month: this week's occurrences only, Monday to Sunday.
  - Weekly, past and future months: every occurrence in the month, grouped by task name, each with its own date.
  - Monthly: monthly tasks and once tasks due in the month. Yearly: yearly tasks due in the month.

## P4: tick and untick, late and early labels (13 Dec 2026)

- Tap a row to tick it: today's date is stored in `done_on`. Tap a done row to untick it (clears `done_on`). Works on any date, past or future.
- Labels: Done on time, Done late, Done early (with the tick date for late and early). A past occurrence that is still pending shows "Not done".

## P5: delete occurrences, horizon change (13 Dec 2026)

- The ··· button on a row opens its actions: tick or untick, Delete this occurrence, Delete this and all future occurrences (with a confirmation). For a past occurrence the delete buttons are replaced by "Past occurrences cannot be deleted." The data layer refuses it too.
- Horizon change in the planner's edit form: before saving it says what will happen ("Extending: occurrences after ... will be added" / "Shortening: pending occurrences after ... will be removed. Ticked ones are kept."), and after saving how many rows were added or removed.
- Changing a repeating task's rule (kind, weekday, day, month or start) keeps done rows and rebuilds the pending rows from today.

## P6: polish, icons, Home Screen install check, README (13 Dec 2026)

- Home Screen app: `manifest.webmanifest`, Apple Home Screen tags, safe-area padding, icons in 180, 192 and 512 px (the Lucide "list-checks" drawing on indigo, drawn by `tools/make-icons.mjs`).
- `vendor/lucide/sprite.svg`: only the 8 Lucide icons the app uses, from the same Lucide 1.90.0 sprite as the Workout Tracker, with `vendor/lucide/LICENSE` unchanged.
- Offline support `sw.js` and the "new version is ready" check (`version.json`, `js/version.js`, `js/update-check.js`), the same code as the Workout Tracker.
- `publish.cmd` (as in the Workout Tracker; leaves the brief, `tests`, `tools` and itself out of the published copy). Not run.
- `tools/serve.mjs`: a local test server that needs no download.
- `README.md`: setup, tests, publishing, iPhone install, licences.
- Install check: layout checked at iPhone width (375 px) in light and dark mode, data survives a reload, and the planner and month view were driven end to end in the browser. **Not checked:** a real install on an iPhone and offline opening (the test browser does not run service workers). See README.

## Decisions taken where the brief was not explicit (13 Dec 2026)

These are built in and easy to change. They are listed so they can be confirmed.

1. **Archived tasks in the month view.** Their rows are kept (brief 6.1). The month view shows their history (done rows, and rows dated before today) with an "Archived" tag, and hides their pending rows from today on, so a stopped task does not keep showing up as a to-do. The summary counts what is shown.
2. **Summary line in the current month** counts every row dated in that month, including weekly occurrences outside this week, which the Weekly section does not list.
3. **A current week that crosses a month end** (for example Mon 28 Dec to Sun 3 Jan) is shown whole in the current month's Weekly section, even the days in the next month.
4. **"Tasks grouped by date" (6.2)** is read as superseded by layout option C (confirmed in section 11): sections, each ordered by due date.
5. **Extending a horizon after "delete all future"** adds rows only after the old horizon (brief 5), so the deleted stretch stays empty.
6. **"Delete this and all future"** removes every row on or after the date (brief 7 wording), done ones included.
7. **Rule change (brief 7):** "future" means from today. Past pending rows stay as history.
8. **A once task** has one row: changing its due date moves a pending row; a done one cannot be moved until it is unticked. "Delete this and all future" is not offered for a once task (it has one row; "Delete this occurrence" does the same).
9. **Archive is one-way** in v1 (no restore screen). An archived task's name can be reused.
10. **No backup export or import**: the brief does not include it. The Workout Tracker's version could be added later.

---

## Fix: new tasks did not show in the current week or month (13 Dec 2026, evening)

Reported by Som: tasks added in the planner did not show up for this month or week.

- **Cause:** a new task's start date defaulted to *today*, and the schedule starts on the start date. Today was Sunday 13 Dec, the last day of the week, so a weekly task on any other weekday had no occurrence this week, and a monthly task on a day before the 13th had none this month. Not a time-zone problem: dates are read in the phone's local time.
- **New default start:** the first day of the current month, or the Monday of the current week if that is earlier. A new task now shows up for the whole current week and month. Earlier dates in the period show as "Not done" until ticked.
- **Moving a start date earlier** (same kind and day) now adds the missing occurrences from the new start, and removes nothing (like extending the horizon, but backwards). This is how existing tasks are fixed. Other rule changes work as before (brief 7).
- **Planner:** repeating tasks show their next due date.
- **Month view:** when the viewed month has nothing at all, a line explains that occurrences only exist between a task's start date and horizon.
- 3 new tests. **54 of 54 pass.** Version 2026-12-13.2.

---

## Compact screens, grid pickers, folded weekly tasks, backup (13 Dec 2026, evening)

Requested by Som.

- **More compact screens:** smaller base text (14 px), tighter cards, rows (44 px high, still a comfortable tap size), header, summary, tab bar and popups. The add/edit form now fits on an iPhone screen without scrolling for a monthly task.
- **Day of month picker:** was a long drop-down list that ran off the screen. Now a 7-column grid of 1 to 31, like a calendar page. The yearly **month** picker (also a long list) is now a 4 x 3 grid (Jan to Dec); days that do not exist in the chosen month are greyed out (29 is the last one for February). The other choosers already fitted: the Once/Weekly/Monthly/Yearly switch, the Mon to Sun row, and the date fields, which open the phone's own calendar. Form grid cells can no longer grow wider than the screen.
- **Weekly section in past and future months:** one folded line per task, showing "x/y done" and a red badge with the number of unticked occurrences (a green tick when all are done). Tap to open or fold it. Folds again when you change month. The current month is unchanged (this week's occurrences, always open).
- **Backup** (the Workout Tracker's design): new Backup tab with Export backup (Share sheet on iPhone, download on PC; file `tasks-tracker-YYYY-MM-DD.sqlite`), Import backup (checks the file first, shows both data summaries, asks to confirm), Undo last import (one safety copy), a "last backup" status, a red dot on the tab after 7 days without an export, and a summary of the data. New files `js/backup.js`, `js/views/backup.js`. The app version line moved to this tab.
- Icons: 5 more Lucide icons in the sprite (chevron-down, circle-check, database-backup, download, share). `sw.js` caches the two new files (cache `tasks-tracker-v2`).
- 5 new backup tests. **59 of 59 pass.** Version 2026-12-13.3.

---

## Yearly month list, fewer form hints, app banner (14 Dec 2026)

Requested by Som.

- **Yearly month chooser:** back to a drop-down list (January to December), which takes less space. The day of month stays a 7-column grid (its old list ran off the screen), made a little smaller (30 px rows).
- **Explanation texts removed from the task form:** "To repeat twice a week...", the month-end notes under the day, the start/horizon explanation, and the note about rule changes. The rules themselves are unchanged and described in the README. The only text left is the warning that appears while you change the horizon of an existing task, because shortening removes occurrences.
- **App banner** at the top of every screen: the Lucide "list-checks" icon on an indigo tile (same as the Home Screen icon) and the name "Tasks Tracker".
- Version 2026-12-13.4. 59 of 59 tests pass.

---

## Ticked tasks: no strikethrough (14 Dec 2026)

Requested by Som: a cleaner look. A ticked task's name is no longer struck through or greyed; the green tick circle and the "Done on time / late / early" label show that it is done. Version 2026-12-13.5.

---

## Planner list shows only the frequency; full-screen edit popup (14 Dec 2026)

Requested by Som.

- **Planner list:** each task shows only its name and how often ("Every Friday", "Every month on the 31st", "Every year on 29 Feb", "Once, due 20 Dec 2026"). The start and end dates, next due date, "schedule ended" warning and done status are no longer in the list.
- **Edit popup:** those details now appear at the top of the popup when you open a task (schedule dates, next due, and the warning when the horizon has passed; for a one-off task, its due date or "Done"). The add/edit popup now fills the whole screen.
- Version 2026-12-13.6. 59 of 59 tests pass.

---

## First commit and publish (14 Dec 2026)

Som approved committing and publishing. Created the local Git repository (branch `master`, first commit), added the remote https://github.com/somnathhzr-design/Tasks-Tracker.git, and ran `publish.cmd`, which pushed only the `gh-pages` branch (no history, without the brief, `tests`, `tools` and `publish.cmd`). `master` stays on this PC, as with the Workout Tracker. GitHub Pages serves `gh-pages` at https://somnathhzr-design.github.io/Tasks-Tracker/.

---

## App banner removed (14 Dec 2026)

Requested by Som: the "Tasks Tracker" banner at the top of every screen is removed to free up space. Version 2026-12-14.1.

---

## Month page: header and summary stay fixed (17 Dec 2026)

Requested by Som: on the Month page, the month name with its arrows and the done / pending counts with the progress bar now stay fixed at the top while the tasks scroll underneath (CSS `position: sticky`, also covering the notch area in the Home Screen app). Version 2026-12-17.1.
