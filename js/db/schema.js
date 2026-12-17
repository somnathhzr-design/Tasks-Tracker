// js/db/schema.js
// The database structure, as a numbered list of migrations (brief section 4).
// Think of each migration as a patch script with a version number.
// Rule: never edit a migration that has already shipped. To change the
// structure later, ADD a new entry with the next version number.
// db.js runs only the migrations newer than PRAGMA user_version.
//
// Dates are stored as TEXT 'YYYY-MM-DD' (local calendar dates, no time, no UTC).
// A valid date is one that SQLite's date() gives back unchanged:
//   date('2027-02-30') = '2027-03-02'  -> refused;  date('2027-13-01') IS NULL -> refused.

const isDate = (col) => `(${col} IS NULL OR date(${col}) IS ${col})`;

export const MIGRATIONS = [
  {
    version: 1,
    description: 'Initial schema: tasks, schedules, indexes, 3 triggers',
    sql: `
-- ---------- tasks: one row per task the user created ----------
CREATE TABLE tasks (
  id            INTEGER PRIMARY KEY,
  name          TEXT    NOT NULL CHECK (length(trim(name)) > 0),
  kind          TEXT    NOT NULL CHECK (kind IN ('once','weekly','monthly','yearly')),
  weekday       INTEGER CHECK (weekday BETWEEN 0 AND 6),           -- 0 = Mon ... 6 = Sun. Weekly only
  day_of_month  INTEGER CHECK (day_of_month BETWEEN 1 AND 31),     -- Monthly and yearly
  month         INTEGER CHECK (month BETWEEN 1 AND 12),            -- Yearly only
  due_date      TEXT    CHECK ${isDate('due_date')},               -- Once only
  start_date    TEXT    CHECK ${isDate('start_date')},             -- Repeating only: first date the schedule can contain
  horizon_date  TEXT    CHECK ${isDate('horizon_date')},           -- Repeating only: last date the schedule can contain
  archived      INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),   -- soft delete
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  CHECK (horizon_date >= start_date),
  -- kind-specific columns: exactly the ones the kind needs, and no others
  CHECK (
       (kind = 'once'    AND due_date IS NOT NULL AND weekday IS NULL AND day_of_month IS NULL AND month IS NULL
                         AND start_date IS NULL AND horizon_date IS NULL)
    OR (kind = 'weekly'  AND weekday IS NOT NULL AND day_of_month IS NULL AND month IS NULL AND due_date IS NULL
                         AND start_date IS NOT NULL AND horizon_date IS NOT NULL)
    OR (kind = 'monthly' AND day_of_month IS NOT NULL AND weekday IS NULL AND month IS NULL AND due_date IS NULL
                         AND start_date IS NOT NULL AND horizon_date IS NOT NULL)
    OR (kind = 'yearly'  AND day_of_month IS NOT NULL AND month IS NOT NULL AND weekday IS NULL AND due_date IS NULL
                         AND start_date IS NOT NULL AND horizon_date IS NOT NULL)
  ),
  -- yearly: the day must exist in that month in at least some year (29 Feb yes, 31 Apr no)
  CHECK (kind <> 'yearly' OR day_of_month <= CASE month WHEN 2 THEN 29 WHEN 4 THEN 30 WHEN 6 THEN 30
                                                         WHEN 9 THEN 30 WHEN 11 THEN 30 ELSE 31 END)
);
-- unique name among ACTIVE rows only (partial index), so an archived task's name can be reused
CREATE UNIQUE INDEX tasks_active_name_ux ON tasks (name COLLATE NOCASE) WHERE archived = 0;

-- ---------- schedules: one generated row per task per due date ----------
CREATE TABLE schedules (
  id              INTEGER PRIMARY KEY,
  task_id         INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  scheduled_date  TEXT    NOT NULL CHECK ${isDate('scheduled_date')},   -- fixed once created (trigger below)
  done_on         TEXT    CHECK ${isDate('done_on')},                   -- NULL = pending
  UNIQUE (task_id, scheduled_date)                                       -- one row per task per date
);
CREATE INDEX schedules_date_ix ON schedules (scheduled_date);           -- the month view reads by date

-- ---------- triggers ----------
-- 1. Scheduled dates cannot be moved (brief 5): a row can only be ticked, unticked or deleted.
CREATE TRIGGER schedules_date_fixed
BEFORE UPDATE OF scheduled_date, task_id ON schedules
WHEN NEW.scheduled_date IS NOT OLD.scheduled_date OR NEW.task_id IS NOT OLD.task_id
BEGIN
  SELECT RAISE(ABORT, 'Scheduled dates cannot be moved');
END;

-- 2. A new schedule row must belong to an active task and fall on a date the task's rule produces,
--    inside its start and horizon (repeating) or on its due date (once).
CREATE TRIGGER schedules_insert_check
BEFORE INSERT ON schedules
BEGIN
  SELECT RAISE(ABORT, 'Schedule rows can only be added to an active task')
   WHERE NOT EXISTS (SELECT 1 FROM tasks WHERE id = NEW.task_id AND archived = 0);
  SELECT RAISE(ABORT, 'Scheduled date does not match the task''s rule')
    FROM tasks t
   WHERE t.id = NEW.task_id
     AND NOT CASE t.kind
           WHEN 'once'    THEN NEW.scheduled_date = t.due_date
           WHEN 'weekly'  THEN NEW.scheduled_date BETWEEN t.start_date AND t.horizon_date
                           AND (CAST(strftime('%w', NEW.scheduled_date) AS INTEGER) + 6) % 7 = t.weekday
           WHEN 'monthly' THEN NEW.scheduled_date BETWEEN t.start_date AND t.horizon_date
                           AND CAST(strftime('%d', NEW.scheduled_date) AS INTEGER) =
                               MIN(t.day_of_month, CAST(strftime('%d', date(NEW.scheduled_date, 'start of month', '+1 month', '-1 day')) AS INTEGER))
           WHEN 'yearly'  THEN NEW.scheduled_date BETWEEN t.start_date AND t.horizon_date
                           AND CAST(strftime('%m', NEW.scheduled_date) AS INTEGER) = t.month
                           AND CAST(strftime('%d', NEW.scheduled_date) AS INTEGER) =
                               MIN(t.day_of_month, CAST(strftime('%d', date(NEW.scheduled_date, 'start of month', '+1 month', '-1 day')) AS INTEGER))
         END;
END;

-- 3. created_at is written once.
CREATE TRIGGER tasks_created_at_fixed
BEFORE UPDATE OF created_at ON tasks
WHEN NEW.created_at IS NOT OLD.created_at
BEGIN
  SELECT RAISE(ABORT, 'created_at cannot be changed');
END;
`,
  },
];
