// js/views/planner.js
// The planner (brief 6.1): list of active tasks grouped by kind, and the add / edit form.
// The edit form also changes the horizon (extend adds rows, shorten removes pending rows)
// and archives a task.

import { el, openSheet, closeSheet, showError, toast } from '../ui.js';
import { iconSvg } from '../icons.js';
import {
  WEEKDAYS, WEEKDAYS_SHORT, MONTHS, ruleText, longDate, shortDate, parseYmd, clampedDate, addDays,
  weekStart, monthStart,
} from '../dates.js';
import { listActiveTasks, getTask, createTask, updateTask, archiveTask } from '../data/tasks-data.js';

let ctx;
let editingId = null;      // null = adding a new task
let kind = 'once';
let weekday = 0;
let dayOfMonth = 1;        // 1..31  (monthly and yearly)
let monthNo = 1;           // 1..12  (yearly)

const $ = (id) => document.getElementById(id);
const KIND_TITLES = { once: 'One-off', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' };

export function init(context) {
  ctx = context;
  $('p-add').prepend(iconSvg('plus'));
  $('p-add').addEventListener('click', () => openForm(null));

  // kind buttons
  document.querySelectorAll('#tf-kind button').forEach((b) => b.addEventListener('click', () => setKind(b.dataset.kind)));

  // weekday buttons
  const wd = $('tf-weekday');
  WEEKDAYS_SHORT.forEach((w, i) => {
    const b = el('button', '', w.slice(0, 2));
    b.type = 'button';
    b.dataset.day = String(i);
    b.setAttribute('aria-label', WEEKDAYS[i]);
    b.addEventListener('click', () => setWeekday(i));
    wd.append(b);
  });

  // day 1..31 as a 7-column grid (a long list ran off the screen); month as a compact drop-down list
  for (let d = 1; d <= 31; d++) {
    const b = el('button', '', String(d));
    b.type = 'button';
    b.dataset.value = String(d);
    b.addEventListener('click', () => { dayOfMonth = d; dayHint(); });
    $('tf-day').append(b);
  }
  MONTHS.forEach((m, i) => $('tf-month').append(new Option(m, String(i + 1))));
  $('tf-month').addEventListener('change', () => { monthNo = Number($('tf-month').value); dayHint(); });

  const sheet = $('task-sheet');
  sheet.querySelector('.sheet-cancel').addEventListener('click', () => closeSheet(sheet));
  $('tf-form').addEventListener('submit', (e) => { e.preventDefault(); save(); });
  $('tf-archive').addEventListener('click', archive);
  $('tf-horizon').addEventListener('change', horizonHint);
}

export function refresh() {
  const today = ctx.today();
  const tasks = listActiveTasks(ctx.db, today);
  const box = $('p-list');
  box.replaceChildren();
  $('p-empty').hidden = tasks.length > 0;

  for (const k of ['once', 'weekly', 'monthly', 'yearly']) {
    const group = tasks.filter((t) => t.kind === k);
    if (!group.length) continue;
    const card = el('section', 'card');
    const head = el('div', 'card-head');
    head.append(el('h2', '', KIND_TITLES[k]), el('span', 'muted', `${group.length} task${group.length === 1 ? '' : 's'}`));
    card.append(head);
    const ul = el('ul', 'items');
    for (const t of group) ul.append(taskRow(t, today));
    card.append(ul);
    box.append(card);
  }
}

function taskRow(t, today) {
  const li = el('li', 'item task');
  const body = el('div', 'body');
  // the list shows only the name and how often; dates and status are in the edit popup
  body.append(el('div', 'name', t.name), el('div', 'meta', ruleText(t)));
  const go = el('span', 'chev');
  go.append(iconSvg('chevron-right'));
  li.append(body, go);
  li.addEventListener('click', () => openForm(t.id));
  return li;
}

// ---------- the add / edit form ----------

function openForm(id) {
  editingId = id;
  const today = ctx.today();
  const t = id ? getTask(ctx.db, id) : null;
  const td = parseYmd(today);
  const oneYearOn = addDays(clampedDate(td.y + 1, td.m, td.d), -1);   // default horizon: one year of schedule
  // default start: the first day of this month or of this week, whichever is earlier, so a new
  // task already shows up for the whole current week and month (not only from today on)
  const monthFirst = monthStart(td.y, td.m);
  const defaultStart = weekStart(today) < monthFirst ? weekStart(today) : monthFirst;

  $('tf-title').textContent = t ? 'Edit task' : 'New task';
  $('tf-name').value = t ? t.name : '';
  $('tf-due').value = t?.due_date || today;
  $('tf-start').value = t?.start_date || defaultStart;
  $('tf-horizon').value = t?.horizon_date || oneYearOn;
  monthNo = t?.month || td.m;
  dayOfMonth = t?.day_of_month || td.d;
  setWeekday(t?.weekday ?? (new Date().getDay() + 6) % 7);
  setKind(t ? t.kind : 'once');
  dayHint();

  $('tf-archive').hidden = !t;
  drawInfo(t, today);
  $('tf-horizon-hint').textContent = '';
  $('tf-msg').textContent = '';
  $('tf-msg').className = '';
  openSheet($('task-sheet'));
  if (!t) setTimeout(() => $('tf-name').focus(), 50);
}

function setKind(k) {
  kind = k;
  document.querySelectorAll('#tf-kind button').forEach((b) => b.classList.toggle('active', b.dataset.kind === k));
  document.querySelectorAll('#tf-form [data-for]').forEach((f) => { f.hidden = !f.dataset.for.split(' ').includes(k); });
  dayHint();
}

function setWeekday(i) {
  weekday = i;
  document.querySelectorAll('#tf-weekday button').forEach((b) => b.classList.toggle('active', Number(b.dataset.day) === i));
}

const MAX_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];   // 29 for February: leap years

// Day grid: yearly tasks only offer days that exist in the chosen month (up to 29 for February).
function dayHint() {
  const limit = kind === 'yearly' ? MAX_DAYS[monthNo - 1] : 31;
  if (dayOfMonth > limit) dayOfMonth = limit;
  $('tf-day').querySelectorAll('button').forEach((b) => {
    const v = Number(b.dataset.value);
    b.disabled = v > limit;
    b.classList.toggle('active', v === dayOfMonth);
    b.setAttribute('aria-pressed', String(v === dayOfMonth));
  });
  $('tf-month').value = String(monthNo);
}

// Edit popup only: the schedule facts that used to be in the list (next due, ended, done)
function drawInfo(t, today) {
  const box = $('tf-info');
  box.replaceChildren();
  box.hidden = !t;
  if (!t) return;
  const row = listActiveTasks(ctx.db, today).find((x) => x.id === t.id) || {};
  const line = (text, cls = '') => box.append(el('div', `meta ${cls}`, text));
  if (t.kind === 'once') {
    if (row.done_count > 0) line('Done', 'okc');
    else if (row.row_count === 0) line('Occurrence deleted');
    else line(`Due ${t.due_date === today ? 'today' : shortDate(t.due_date, true)}`);
    return;
  }
  line(`Schedule: ${longDate(t.start_date)} to ${longDate(t.horizon_date)}`);
  if (row.next_date) line(`Next due: ${row.next_date === today ? 'today' : shortDate(row.next_date, true)}`);
  if (t.horizon_date < today) {
    const w = el('div', 'meta warn');
    w.append(iconSvg('circle-alert', 'icon sm'), el('span', '', `Schedule ended on ${longDate(t.horizon_date)}. Move the horizon later to continue.`));
    box.append(w);
  }
}

function horizonHint() {
  if (!editingId) return;
  const t = getTask(ctx.db, editingId);
  const v = $('tf-horizon').value;
  let text = '';
  if (t && t.kind !== 'once' && v && v !== t.horizon_date) {
    text = v > t.horizon_date
      ? `Extending: occurrences after ${longDate(t.horizon_date)} up to ${longDate(v)} will be added.`
      : `Shortening: pending occurrences after ${longDate(v)} will be removed. Ticked ones are kept.`;
  }
  $('tf-horizon-hint').textContent = text;
}

function formInput() {
  return {
    name: $('tf-name').value,
    kind,
    weekday,
    day_of_month: dayOfMonth,
    month: monthNo,
    due_date: $('tf-due').value,
    start_date: $('tf-start').value,
    horizon_date: $('tf-horizon').value,
  };
}

async function save() {
  const msg = $('tf-msg');
  try {
    let text;
    if (editingId) {
      const r = updateTask(ctx.db, editingId, formInput(), ctx.today());
      text = changesText(r) || 'Saved.';
    } else {
      createTask(ctx.db, formInput());
      text = 'Task added.';
    }
    await ctx.save();
    closeSheet($('task-sheet'));
    toast(text);
    ctx.refreshAll();
  } catch (err) {
    showError(err, msg);
  }
}

function changesText({ added, removed }) {
  const n = (x) => `${x} occurrence${x === 1 ? '' : 's'}`;
  if (added && removed) return `Saved: ${n(removed)} removed, ${n(added)} added.`;
  if (added) return `Saved: ${n(added)} added.`;
  if (removed) return `Saved: ${n(removed)} removed.`;
  return '';
}

async function archive() {
  const t = getTask(ctx.db, editingId);
  if (!t) return;
  if (!window.confirm(`Archive "${t.name}"?\n\nIt leaves the planner and gets no new occurrences. Its past and ticked occurrences stay visible in the month view.`)) return;
  try {
    archiveTask(ctx.db, editingId);
    await ctx.save();
    closeSheet($('task-sheet'));
    toast('Task archived.');
    ctx.refreshAll();
  } catch (err) {
    showError(err, $('tf-msg'));
  }
}
