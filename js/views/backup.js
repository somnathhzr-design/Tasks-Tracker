// js/views/backup.js
// Backup screen (as in the Workout Tracker): when the last backup was made,
// Export, Import, Undo last import, and a short summary of the data on this phone.

import { getSchemaVersion } from '../db/db.js';
import { appStore } from '../db/storage.js';
import { exportDatabase, importDatabase, undoLastImport, hasUndoImport, isReminderDue, REMINDER_DAYS } from '../backup.js';
import { todayLocal, daysBetween } from '../dates.js';
import { iconSvg } from '../icons.js';
import { el } from '../ui.js';

const $ = (id) => document.getElementById(id);
let ctx;

function showMessage(text, kind = 'ok') {
  $('b-msg').textContent = text;
  $('b-msg').className = kind;
}

export function init(context) {
  ctx = context;
  $('b-export').append(iconSvg('share'), el('span', '', 'Export backup'));
  $('b-import').append(iconSvg('download'), el('span', '', 'Import backup'));
  $('b-export').addEventListener('click', onExport);
  $('b-import').addEventListener('click', () => $('b-file').click());
  $('b-file').addEventListener('change', onImportFileChosen);
  $('b-undo').addEventListener('click', onUndo);
}

// "just now", "5 minutes ago", "3 hours ago", or a date
function ago(iso) {
  const ms = Date.parse(iso);
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} minute${min === 1 ? '' : 's'} ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  return new Date(ms).toLocaleDateString();
}

export async function refresh() {
  const db = ctx.db;
  const lastExport = await appStore.get('meta:lastExportDate');
  const days = lastExport ? daysBetween(lastExport, todayLocal()) : null;
  const due = isReminderDue(lastExport);
  let title, text;
  if (!lastExport) {
    title = 'No backup yet';
    text = 'Browser storage can be cleared. Export a copy to Files.';
  } else if (due) {
    title = `Last backup ${days} days ago`;
    text = 'Export a copy to Files to keep your data safe.';
  } else {
    title = days === 0 ? 'Backed up today' : `Backed up ${days} day${days === 1 ? '' : 's'} ago`;
    text = `The next reminder comes after ${REMINDER_DAYS} days.`;
  }
  $('b-status').classList.toggle('warn', due);
  $('b-status-icon').replaceChildren(iconSvg(due ? 'circle-alert' : 'circle-check'));
  $('b-status-title').textContent = title;
  $('b-status-text').textContent = text;
  ctx.markBackupDue(due);

  $('b-undo').hidden = !(await hasUndoImport());

  const count = (sql) => db.exec(sql)[0].values[0][0];
  const savedAt = await appStore.get('meta:lastSavedAt');
  const rows = [
    ['Active tasks', count('SELECT count(*) FROM tasks WHERE archived = 0')],
    ['Archived tasks', count('SELECT count(*) FROM tasks WHERE archived = 1')],
    ['Occurrences', count('SELECT count(*) FROM schedules')],
    ['Ticked done', count('SELECT count(*) FROM schedules WHERE done_on IS NOT NULL')],
    ['Saved on this phone', savedAt ? ago(savedAt) : 'not yet'],
    ['Database version', getSchemaVersion(db)],
  ];
  $('b-summary').replaceChildren(...rows.map(([k, v]) => {
    const li = el('li', 'kv');
    li.append(el('span', '', k), el('b', '', String(v)));
    return li;
  }));
}

async function onExport() {
  try {
    const done = await exportDatabase(ctx.db);
    showMessage(done ? 'Backup exported.' : 'Export cancelled.');
    await refresh();
  } catch (err) {
    showMessage(`Export failed: ${err.message}`, 'error');
    console.error(err);
  }
}

async function onImportFileChosen() {
  const file = $('b-file').files[0];
  $('b-file').value = '';            // allow choosing the same file again later
  if (!file) return;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const newDb = await importDatabase(ctx.db, bytes, (msg) => window.confirm(msg));
    if (!newDb) { showMessage('Import cancelled. Nothing was changed.'); return; }
    await ctx.replaceDb(newDb);
    showMessage(`Imported ${file.name}.`);
  } catch (err) {
    showMessage(`Import refused: ${err.message} Nothing was changed.`, 'error');
    console.error(err);
  }
}

async function onUndo() {
  if (!window.confirm('Go back to the data you had before the last import?')) return;
  try {
    await ctx.replaceDb(await undoLastImport());
    showMessage('Last import undone.');
  } catch (err) {
    showMessage(`Undo failed: ${err.message}`, 'error');
    console.error(err);
  }
}
