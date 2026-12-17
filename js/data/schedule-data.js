// js/data/schedule-data.js
// The month view's data API: read a month, tick, untick, delete occurrences (brief 6.2, 7).
// "today" is always passed in (YYYY-MM-DD) so the tests can pick any date.

import { queryAll, queryOne, run } from '../db/db.js';
import { weekStart, weekEnd, monthStart, monthEnd, parseYmd } from '../dates.js';

// Which rows of an ARCHIVED task still show in the month view:
// its history (done rows, and rows dated before today). Its pending rows from today on are
// to-dos for a task the user has stopped, so they are hidden. Active tasks show every row.
const VISIBLE = '(t.archived = 0 OR s.done_on IS NOT NULL OR s.scheduled_date < :today)';

// Done status (brief 4): only done_on compared with scheduled_date, nothing else is stored.
export function doneStatus(row) {
  if (!row.done_on) return 'pending';
  if (row.done_on === row.scheduled_date) return 'on-time';
  return row.done_on > row.scheduled_date ? 'late' : 'early';
}

export const STATUS_TEXT = { pending: '', 'on-time': 'Done on time', late: 'Done late', early: 'Done early' };

// Past occurrences cannot be deleted (brief 6.2): only today and later.
export function canDelete(row, today) {
  return row.scheduled_date >= today;
}

function decorate(row, today) {
  return { ...row, archived: !!row.archived, status: doneStatus(row), canDelete: canDelete(row, today) };
}

function rowsBetween(db, from, to, kinds, today) {
  return queryAll(db, `
    SELECT s.id, s.task_id, s.scheduled_date, s.done_on, t.name, t.kind, t.archived
      FROM schedules s JOIN tasks t ON t.id = s.task_id
     WHERE s.scheduled_date BETWEEN :from AND :to
       AND t.kind IN (${kinds.map((k) => `'${k}'`).join(',')})
       AND ${VISIBLE}
     ORDER BY s.scheduled_date, t.name COLLATE NOCASE`,
  { ':from': from, ':to': to, ':today': today }).map((r) => decorate(r, today));
}

// Everything the month screen shows for one month (layout option C: three sections).
//   weekly:  current month -> this week's occurrences only (Mon to Sun), as a flat list
//            other months  -> every weekly occurrence in the month, grouped by task name
//   monthly: monthly tasks and once tasks due in the month
//   yearly:  yearly tasks due in the month
//   summary: done and pending counts for every row dated in the month
export function getMonthView(db, year, month, today) {
  const from = monthStart(year, month);
  const to = monthEnd(year, month);
  const t = parseYmd(today);
  const isCurrent = t.y === year && t.m === month;

  const counts = queryOne(db, `
    SELECT count(s.done_on) AS done, count(*) - count(s.done_on) AS pending
      FROM schedules s JOIN tasks t ON t.id = s.task_id
     WHERE s.scheduled_date BETWEEN :from AND :to AND ${VISIBLE}`,
  { ':from': from, ':to': to, ':today': today });

  const view = {
    year, month, isCurrent,
    summary: { done: counts.done, pending: counts.pending },
    week: null,
    weekly: [],          // flat list (current month)
    weeklyGroups: [],    // [{ name, task_id, items }] (other months)
    monthly: rowsBetween(db, from, to, ['monthly', 'once'], today),
    yearly: rowsBetween(db, from, to, ['yearly'], today),
  };

  if (isCurrent) {
    view.week = { from: weekStart(today), to: weekEnd(today) };
    view.weekly = rowsBetween(db, view.week.from, view.week.to, ['weekly'], today);
  } else {
    const groups = new Map();
    for (const r of rowsBetween(db, from, to, ['weekly'], today)) {   // already ordered by date
      if (!groups.has(r.task_id)) groups.set(r.task_id, { task_id: r.task_id, name: r.name, archived: r.archived, items: [] });
      groups.get(r.task_id).items.push(r);
    }
    // groups in order of their first due date, then name
    view.weeklyGroups = [...groups.values()];
  }
  return view;
}

export function getOccurrence(db, id) {
  return queryOne(db, `SELECT s.*, t.name, t.kind, t.archived FROM schedules s JOIN tasks t ON t.id = s.task_id WHERE s.id = ?`, [id]);
}

// Tick: records today's date as done_on (brief 6.2). Works on any scheduled date, past or future.
export function tick(db, id, today) {
  if (!run(db, 'UPDATE schedules SET done_on = ? WHERE id = ? AND done_on IS NULL', [today, id])) {
    throw new Error('This occurrence no longer exists or is already done.');
  }
}

// Untick: clears done_on (brief 7, default 2)
export function untick(db, id) {
  if (!run(db, 'UPDATE schedules SET done_on = NULL WHERE id = ? AND done_on IS NOT NULL', [id])) {
    throw new Error('This occurrence no longer exists or is not done.');
  }
}

function deletableRow(db, id, today) {
  const row = getOccurrence(db, id);
  if (!row) throw new Error('This occurrence no longer exists.');
  if (!canDelete(row, today)) throw new Error('Past occurrences cannot be deleted.');
  return row;
}

// Delete this occurrence: exactly one row. Returns the number removed.
export function deleteOccurrence(db, id, today) {
  deletableRow(db, id, today);
  return run(db, 'DELETE FROM schedules WHERE id = ?', [id]);
}

// Delete this and all future occurrences of the same task: rows with
// scheduled_date >= this row's date (brief 7). The task stays active.
export function deleteThisAndFuture(db, id, today) {
  const row = deletableRow(db, id, today);
  return run(db, 'DELETE FROM schedules WHERE task_id = ? AND scheduled_date >= ?', [row.task_id, row.scheduled_date]);
}
