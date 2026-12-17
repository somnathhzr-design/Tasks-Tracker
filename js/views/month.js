// js/views/month.js
// The main window: one month at a time (brief 6.2, layout option C).
//   Header with previous / next month, a summary line, then three sections:
//   Weekly, Monthly (monthly tasks and once tasks), Yearly.
//   Tap a row to tick it done (or to untick it). The "..." button opens the row's actions:
//   delete this occurrence, or delete this and all future occurrences.

import { el, openSheet, closeSheet, showError, toast } from '../ui.js';
import { iconSvg } from '../icons.js';
import { MONTHS, shortDate, parseYmd, shiftMonth } from '../dates.js';
import {
  getMonthView, getOccurrence, tick, untick, deleteOccurrence, deleteThisAndFuture,
  doneStatus, canDelete, STATUS_TEXT,
} from '../data/schedule-data.js';

let ctx;
let viewed = null;          // { year, month } being shown
let lastToday = null;       // the "today" used for the last drawing
let sheetRowId = null;      // the occurrence the actions sheet is open for
const expanded = new Set(); // weekly task groups opened in a past or future month (closed again on a month change)

const $ = (id) => document.getElementById(id);

export function init(context) {
  ctx = context;
  $('m-prev').append(iconSvg('chevron-left'));
  $('m-next').append(iconSvg('chevron-right'));
  $('m-prev').addEventListener('click', () => move(-1));
  $('m-next').addEventListener('click', () => move(1));
  $('m-today').addEventListener('click', () => { viewed = null; refresh(); });

  const sheet = $('occ-sheet');
  sheet.querySelector('.sheet-cancel').addEventListener('click', () => closeSheet(sheet));
  sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(sheet); });
  $('occ-toggle').addEventListener('click', () => { const id = sheetRowId; closeSheet(sheet); toggle(id); });
  $('occ-delete-one').addEventListener('click', () => removeRows('one'));
  $('occ-delete-future').addEventListener('click', () => removeRows('future'));
}

function move(n) {
  viewed = shiftMonth(viewed.year, viewed.month, n);
  expanded.clear();
  refresh();
}

export function refresh() {
  const today = ctx.today();
  const t = parseYmd(today);
  // first open, "back to this month", or the day changed while the current month was showing
  if (!viewed || (lastToday && lastToday !== today && viewed.year === parseYmd(lastToday).y && viewed.month === parseYmd(lastToday).m)) {
    viewed = { year: t.y, month: t.m };
  }
  lastToday = today;
  draw(getMonthView(ctx.db, viewed.year, viewed.month, today), today);
}

function draw(v, today) {
  $('m-title').textContent = `${MONTHS[v.month - 1]} ${v.year}`;
  $('m-today').hidden = v.isCurrent;
  $('m-kicker').textContent = v.isCurrent ? 'This month' : (`${v.year}-${String(v.month).padStart(2, '0')}` < today.slice(0, 7) ? 'Past month' : 'Future month');

  const s = v.summary;
  const total = s.done + s.pending;
  $('m-summary').replaceChildren(
    stat(s.done, 'done', 'ok'),
    stat(s.pending, 'pending', 'pend'),
  );
  $('m-bar').style.width = total ? `${Math.round((s.done / total) * 100)}%` : '0';

  // nothing at all in this month: say why, so an empty screen is not a mystery
  const none = $('m-none');
  none.hidden = total > 0;
  none.textContent = 'Nothing is scheduled in this month. A repeating task only has occurrences between its start date and its horizon: check them in the Planner.';

  const box = $('m-sections');
  box.replaceChildren();

  // Weekly
  const weekly = section('Weekly', v.isCurrent ? `This week, ${rangeText(v.week.from, v.week.to)}` : 'Every occurrence this month');
  if (v.isCurrent) {
    fill(weekly, v.weekly, today, 'Nothing due this week.');
  } else if (!v.weeklyGroups.length) {
    weekly.append(el('p', 'empty', 'Nothing due this month.'));
  } else {
    // past and future months: one collapsed line per task, with a red count of unticked occurrences
    for (const g of v.weeklyGroups) {
      const open = expanded.has(g.task_id);
      const unticked = g.items.filter((r) => r.status === 'pending').length;
      const head = el('button', `group-head${open ? ' open' : ''}`);
      head.type = 'button';
      head.setAttribute('aria-expanded', String(open));
      head.append(iconSvg('chevron-right', 'icon chev-i'), el('span', 'g-name', g.name));
      if (g.archived) head.append(el('span', 'tag', 'Archived'));
      head.append(el('span', 'g-count', `${g.items.length - unticked}/${g.items.length} done`));
      const badge = unticked
        ? el('span', 'badge red', String(unticked))
        : el('span', 'badge green', '');
      if (!unticked) badge.append(iconSvg('check', 'icon xs'));
      badge.setAttribute('aria-label', unticked ? `${unticked} not ticked` : 'all ticked');
      head.append(badge);
      head.addEventListener('click', () => {
        if (open) expanded.delete(g.task_id); else expanded.add(g.task_id);
        refresh();
      });
      weekly.append(head);
      if (open) fill(weekly, g.items, today, '', true);
    }
  }
  box.append(weekly);

  // Monthly (monthly tasks and once tasks)
  const monthly = section('Monthly', 'Monthly and one-off tasks');
  fill(monthly, v.monthly, today, 'Nothing due this month.');
  box.append(monthly);

  // Yearly
  const yearly = section('Yearly', 'Yearly tasks due this month');
  fill(yearly, v.yearly, today, 'Nothing due this month.');
  box.append(yearly);
}

function stat(n, label, cls) {
  const s = el('span', `stat ${cls}`);
  s.append(el('b', '', String(n)), ` ${label}`);
  return s;
}

function rangeText(from, to) {
  const a = parseYmd(from), b = parseYmd(to);
  const mon = (m) => MONTHS[m - 1].slice(0, 3);
  return a.m === b.m ? `${a.d} to ${b.d} ${mon(b.m)}` : `${a.d} ${mon(a.m)} to ${b.d} ${mon(b.m)}`;
}

function section(title, subtitle) {
  const s = el('section', 'card');
  const h = el('div', 'card-head');
  h.append(el('h2', '', title), el('span', 'muted', subtitle));
  s.append(h);
  return s;
}

function fill(sectionEl, rows, today, emptyText, inGroup = false) {
  if (!rows.length) {
    if (emptyText) sectionEl.append(el('p', 'empty', emptyText));
    return;
  }
  const ul = el('ul', inGroup ? 'items grouped' : 'items');
  for (const r of rows) ul.append(itemRow(r, today, inGroup));
  sectionEl.append(ul);
}

function itemRow(r, today, inGroup) {
  const li = el('li', `item ${r.status === 'pending' ? '' : 'done'}`);
  if (r.status === 'pending' && r.scheduled_date < today) li.classList.add('overdue');
  if (r.scheduled_date === today) li.classList.add('today');

  const tickBtn = el('button', 'tick');
  tickBtn.type = 'button';
  tickBtn.setAttribute('aria-pressed', String(r.status !== 'pending'));
  tickBtn.setAttribute('aria-label', r.status === 'pending' ? `Mark ${r.name} on ${shortDate(r.scheduled_date)} as done` : `Untick ${r.name} on ${shortDate(r.scheduled_date)}`);
  tickBtn.append(iconSvg('check'));

  const body = el('div', 'body');
  const name = el('div', 'name');
  name.append(el('span', 'text', inGroup ? shortDate(r.scheduled_date) : r.name));
  if (r.archived && !inGroup) name.append(el('span', 'tag', 'Archived'));
  // meta line: "Fri 11 Dec · Done late (ticked 13 Dec)"  /  "Mon 7 Dec · Not done"  /  "Today"
  const meta = el('div', 'meta');
  const when = r.scheduled_date === today ? 'Today' : (inGroup ? '' : shortDate(r.scheduled_date));
  let state = null;
  if (r.status !== 'pending') state = el('span', `status ${r.status}`, STATUS_TEXT[r.status]);
  else if (r.scheduled_date < today) state = el('span', 'status overdue', 'Not done');
  if (when) meta.append(when);
  if (state) meta.append(when ? ' · ' : '', state);
  if (r.status === 'late' || r.status === 'early') {
    const d = parseYmd(r.done_on);
    meta.append(` (ticked ${d.d} ${MONTHS[d.m - 1].slice(0, 3)})`);
  }
  body.append(name, meta);

  const more = el('button', 'more');
  more.type = 'button';
  more.setAttribute('aria-label', `More actions for ${r.name} on ${shortDate(r.scheduled_date)}`);
  more.append(iconSvg('ellipsis'));
  more.addEventListener('click', (e) => { e.stopPropagation(); openActions(r.id); });

  li.append(tickBtn, body, more);
  li.addEventListener('click', () => toggle(r.id));
  return li;
}

// Tap = tick (records today's date) or, on a done row, untick
async function toggle(id) {
  try {
    const row = getOccurrence(ctx.db, id);
    if (!row) throw new Error('This occurrence no longer exists.');
    if (row.done_on) untick(ctx.db, id); else tick(ctx.db, id, ctx.today());
    await ctx.save();
    refresh();
  } catch (err) {
    showError(err);
    refresh();
  }
}

function openActions(id) {
  const row = getOccurrence(ctx.db, id);
  if (!row) { refresh(); return; }
  const today = ctx.today();
  sheetRowId = id;
  $('occ-title').textContent = row.name;
  const status = doneStatus(row);
  $('occ-sub').textContent = `${shortDate(row.scheduled_date, true)}${status === 'pending' ? '' : ` · ${STATUS_TEXT[status]}, ticked ${shortDate(row.done_on, true)}`}`;
  $('occ-toggle').textContent = status === 'pending' ? 'Mark as done' : 'Untick';
  const deletable = canDelete(row, today);
  $('occ-delete-one').hidden = !deletable;
  $('occ-delete-future').hidden = !deletable || row.kind === 'once';
  $('occ-past-note').hidden = deletable;
  openSheet($('occ-sheet'));
}

async function removeRows(which) {
  const sheet = $('occ-sheet');
  const id = sheetRowId;
  const row = getOccurrence(ctx.db, id);
  if (!row) { closeSheet(sheet); refresh(); return; }
  if (which === 'future' && !window.confirm(`Delete "${row.name}" on ${shortDate(row.scheduled_date, true)} and every later occurrence?\n\nThe task stays in the planner. To add occurrences again later, change its horizon.`)) return;
  try {
    const n = which === 'one' ? deleteOccurrence(ctx.db, id, ctx.today()) : deleteThisAndFuture(ctx.db, id, ctx.today());
    await ctx.save();
    closeSheet(sheet);
    toast(n === 1 ? 'Deleted 1 occurrence.' : `Deleted ${n} occurrences.`);
    refresh();
  } catch (err) {
    closeSheet(sheet);
    showError(err);
    refresh();
  }
}
