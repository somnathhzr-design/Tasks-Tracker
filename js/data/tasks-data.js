// js/data/tasks-data.js
// The planner's data API: add, edit, archive tasks, and change a horizon (brief 5, 6.1, 7).
// PL/SQL analogy: a package of procedures over TASKS and SCHEDULES. Each public procedure
// runs in one transaction, so a failure leaves no half-written rows.
// "today" is always passed in (YYYY-MM-DD) so the tests can pick any date.

import { queryAll, queryOne, run, inTransaction } from '../db/db.js';
import { occurrences, generateSchedule, isValidYmd, addDays } from '../dates.js';

export const KINDS = ['once', 'weekly', 'monthly', 'yearly'];
export const REPEATING = ['weekly', 'monthly', 'yearly'];
const RULE_COLUMNS = ['kind', 'weekday', 'day_of_month', 'month', 'due_date', 'start_date'];

// ---------- reading ----------

export function getTask(db, id) {
  return queryOne(db, 'SELECT * FROM tasks WHERE id = ?', [id]);
}

// Active tasks with a few schedule facts for the planner list
export function listActiveTasks(db, today = '0000-00-00') {
  return queryAll(db, `
    SELECT t.*,
           (SELECT min(s.scheduled_date) FROM schedules s WHERE s.task_id = t.id AND s.done_on IS NULL
                                                           AND s.scheduled_date >= ?)          AS next_date,
           (SELECT count(*) FROM schedules s WHERE s.task_id = t.id)                         AS row_count,
           (SELECT count(*) FROM schedules s WHERE s.task_id = t.id AND s.done_on IS NOT NULL) AS done_count
      FROM tasks t
     WHERE t.archived = 0
     ORDER BY CASE t.kind WHEN 'once' THEN 1 WHEN 'weekly' THEN 2 WHEN 'monthly' THEN 3 ELSE 4 END,
              t.name COLLATE NOCASE`, [today]);
}

// ---------- validation ----------

// Turn form input into exactly the columns the kind uses (the others become NULL),
// and check it before the database does, so the user gets a plain message.
export function normalizeTask(input) {
  const kind = input.kind;
  if (!KINDS.includes(kind)) throw new Error('Choose how often the task happens.');
  const name = String(input.name ?? '').trim();
  if (!name) throw new Error('Enter a name for the task.');
  const t = { name, kind, weekday: null, day_of_month: null, month: null, due_date: null, start_date: null, horizon_date: null };
  const int = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));

  if (kind === 'once') {
    if (!isValidYmd(input.due_date)) throw new Error('Choose the due date.');
    t.due_date = input.due_date;
    return t;
  }
  if (kind === 'weekly') {
    t.weekday = int(input.weekday);
    if (!Number.isInteger(t.weekday) || t.weekday < 0 || t.weekday > 6) throw new Error('Choose the weekday.');
  }
  if (kind === 'monthly' || kind === 'yearly') {
    t.day_of_month = int(input.day_of_month);
    if (!Number.isInteger(t.day_of_month) || t.day_of_month < 1 || t.day_of_month > 31) throw new Error('Choose the day of the month.');
  }
  if (kind === 'yearly') {
    t.month = int(input.month);
    if (!Number.isInteger(t.month) || t.month < 1 || t.month > 12) throw new Error('Choose the month.');
    const max = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][t.month - 1];
    if (t.day_of_month > max) throw new Error(`That month has at most ${max} days.`);
  }
  if (!isValidYmd(input.start_date)) throw new Error('Choose the start date.');
  if (!isValidYmd(input.horizon_date)) throw new Error('Choose the horizon (the last date of the schedule).');
  if (input.horizon_date < input.start_date) throw new Error('The horizon cannot be before the start date.');
  t.start_date = input.start_date;
  t.horizon_date = input.horizon_date;
  return t;
}

// Turn database errors into plain messages
function friendly(err) {
  if (/tasks_active_name_ux|UNIQUE constraint failed: tasks\.name/i.test(err.message)) {
    return new Error('You already have an active task with this name.');
  }
  return err;
}

// Insert schedule rows for the given dates; a date that already has a row is skipped
function insertRows(db, taskId, dates) {
  let added = 0;
  for (const d of dates) {
    added += run(db, 'INSERT OR IGNORE INTO schedules (task_id, scheduled_date) VALUES (?, ?)', [taskId, d]);
  }
  return added;
}

// ---------- writing ----------

// Add a task and write its whole schedule (brief 5). Returns the new task id.
export function createTask(db, input) {
  const t = normalizeTask(input);
  try {
    return inTransaction(db, () => {
      run(db, `INSERT INTO tasks (name, kind, weekday, day_of_month, month, due_date, start_date, horizon_date)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [t.name, t.kind, t.weekday, t.day_of_month, t.month, t.due_date, t.start_date, t.horizon_date]);
      const id = queryOne(db, 'SELECT last_insert_rowid() AS id').id;
      insertRows(db, id, generateSchedule(t));
      return id;
    });
  } catch (err) {
    throw friendly(err);
  }
}

// Change the horizon of a repeating task (brief 5, 6.1, 7).
//   Extend:  adds rows after the old horizon, up to the new one.
//   Shorten: removes PENDING rows after the new horizon. Done rows are kept.
// Returns { added, removed }.
export function changeHorizon(db, id, newHorizon) {
  return inTransaction(db, () => applyHorizon(db, id, newHorizon));
}

function applyHorizon(db, id, newHorizon) {
  const task = getTask(db, id);
  if (!task || task.archived) throw new Error('This task no longer exists or is archived.');
  if (!REPEATING.includes(task.kind)) throw new Error('Only repeating tasks have a horizon.');
  if (!isValidYmd(newHorizon)) throw new Error('Choose the new horizon date.');
  if (newHorizon < task.start_date) throw new Error('The horizon cannot be before the start date.');
  const old = task.horizon_date;
  let added = 0, removed = 0;
  run(db, 'UPDATE tasks SET horizon_date = ? WHERE id = ?', [newHorizon, id]);
  if (newHorizon > old) {
    added = insertRows(db, id, occurrences(task, addDays(old, 1), newHorizon));
  } else if (newHorizon < old) {
    removed = run(db, 'DELETE FROM schedules WHERE task_id = ? AND scheduled_date > ? AND done_on IS NULL', [id, newHorizon]);
  }
  return { added, removed };
}

// Edit a task from the planner form.
//   Name only changed       -> just the name.
//   Horizon only changed    -> changeHorizon rules above.
//   Start moved EARLIER only (same kind and day)
//                           -> adds the rows from the new start up to the old start (like extending the
//                              horizon, but backwards). Nothing is removed.
//   Rule changed (kind, weekday, day, month, start, or a once task's due date)
//                           -> keep done rows, delete pending rows from today on, and write
//                              the new rule's rows from today (or the start, if later) to the horizon (brief 7).
// Returns { added, removed }.
export function updateTask(db, id, input, today) {
  const old = getTask(db, id);
  if (!old || old.archived) throw new Error('This task no longer exists or is archived.');
  const t = normalizeTask(input);
  const ruleChanged = RULE_COLUMNS.some((c) => old[c] !== t[c]);
  const horizonChanged = old.horizon_date !== t.horizon_date;
  const onlyStartEarlier = REPEATING.includes(t.kind) && t.start_date < old.start_date
    && RULE_COLUMNS.every((c) => c === 'start_date' || old[c] === t[c]);

  if (ruleChanged && old.kind === 'once' && t.kind === 'once') {
    const done = queryOne(db, 'SELECT 1 AS x FROM schedules WHERE task_id = ? AND done_on IS NOT NULL', [id]);
    if (done) throw new Error('This task is already done, so its due date cannot be changed. Untick it first.');
  }

  try {
    return inTransaction(db, () => {
      if (onlyStartEarlier) {
        run(db, 'UPDATE tasks SET name = ?, start_date = ? WHERE id = ?', [t.name, t.start_date, id]);
        const back = insertRows(db, id, occurrences(t, t.start_date, addDays(old.start_date, -1)));
        const h = horizonChanged ? applyHorizon(db, id, t.horizon_date) : { added: 0, removed: 0 };
        return { added: back + h.added, removed: h.removed };
      }
      if (!ruleChanged) {
        run(db, 'UPDATE tasks SET name = ? WHERE id = ?', [t.name, id]);
        return horizonChanged ? applyHorizon(db, id, t.horizon_date) : { added: 0, removed: 0 };
      }
      run(db, `UPDATE tasks SET name = ?, kind = ?, weekday = ?, day_of_month = ?, month = ?,
                                due_date = ?, start_date = ?, horizon_date = ? WHERE id = ?`,
      [t.name, t.kind, t.weekday, t.day_of_month, t.month, t.due_date, t.start_date, t.horizon_date, id]);
      let removed, dates;
      if (t.kind === 'once') {
        // a once task has a single occurrence: its old pending row goes, whatever its date
        removed = run(db, `DELETE FROM schedules WHERE task_id = ? AND done_on IS NULL
                            AND (? = 'once' OR scheduled_date >= ?)`, [id, old.kind, today]);
        dates = [t.due_date];
      } else {
        removed = run(db, `DELETE FROM schedules WHERE task_id = ? AND done_on IS NULL
                            AND (scheduled_date >= ? OR scheduled_date > ?)`, [id, today, t.horizon_date]);
        dates = occurrences(t, t.start_date > today ? t.start_date : today, t.horizon_date);
      }
      return { added: insertRows(db, id, dates), removed };
    });
  } catch (err) {
    throw friendly(err);
  }
}

// Archive = soft delete. Its schedule rows are kept so history stays visible (brief 6.1).
export function archiveTask(db, id) {
  const changed = run(db, 'UPDATE tasks SET archived = 1 WHERE id = ? AND archived = 0', [id]);
  if (!changed) throw new Error('This task no longer exists or is already archived.');
}
