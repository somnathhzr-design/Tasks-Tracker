// js/backup.js
// Export the database to a backup file, import one back, and undo an import.
// Same approach as the Workout Tracker: the backup file IS the SQLite database,
// so it can also be opened in any SQLite tool (for example DB Browser for SQLite).
//
// Extra keys used in browser storage (outside the database, so an import does not reset them):
//   'db:before-import'     safety copy taken just before an import (one slot)
//   'meta:lastExportDate'  the date of the last export (YYYY-MM-DD)

import { openRawDatabase, migrate, getSchemaVersion, latestSchemaVersion, saveDatabase } from './db/db.js';
import { appStore } from './db/storage.js';
import { todayLocal, daysBetween } from './dates.js';

export const REMINDER_DAYS = 7;

// Tables every backup must contain (schema version 1)
const REQUIRED_TABLES = ['tasks', 'schedules'];

export function backupFileName(d = new Date()) {
  return `tasks-tracker-${todayLocal(d)}.sqlite`;
}

// Is an export reminder due? (never exported, or 7+ days ago)
export function isReminderDue(lastExportDate, today = todayLocal()) {
  if (!lastExportDate) return true;
  return daysBetween(lastExportDate, today) >= REMINDER_DAYS;
}

// ---------- Export ----------
// On iPhone: opens the Share sheet ("Save to Files"). On a PC: downloads the file.
// Returns true when the file was handed over, false if the user cancelled.
export async function exportDatabase(db, store = appStore) {
  const bytes = db.export();
  const name = backupFileName();
  const file = new File([bytes], name, { type: 'application/x-sqlite3' });

  const isTouchDevice = window.matchMedia('(pointer: coarse)').matches;
  if (isTouchDevice && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
    } catch (err) {
      if (err.name === 'AbortError') return false;   // user closed the Share sheet
      throw err;
    }
  } else {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  await store.set('meta:lastExportDate', todayLocal());
  return true;
}

// ---------- Import: validation ----------
// Checks a backup file's bytes WITHOUT touching current data.
// Returns an opened, up-to-date database, or throws an Error with a plain message.
export async function validateBackup(bytes) {
  const header = new TextDecoder().decode(bytes.slice(0, 15));
  if (bytes.length < 100 || header !== 'SQLite format 3') {
    throw new Error('This file is not a SQLite database.');
  }
  let db;
  try {
    db = await openRawDatabase(bytes);
    const integrity = db.exec('PRAGMA integrity_check')[0].values[0][0];
    if (integrity !== 'ok') throw new Error(`The file is damaged (integrity check: ${integrity}).`);

    const version = getSchemaVersion(db);
    if (version < 1) throw new Error('This file is not a Tasks Tracker backup (no schema version).');
    if (version > latestSchemaVersion()) {
      throw new Error(`This backup is from a newer version of the app (schema ${version}). This app knows up to ${latestSchemaVersion()}.`);
    }
    const found = db.exec(`SELECT name FROM sqlite_master WHERE type = 'table'`);
    const names = found.length ? found[0].values.map((r) => r[0]) : [];
    const missing = REQUIRED_TABLES.filter((t) => !names.includes(t));
    if (missing.length) throw new Error(`This file is not a Tasks Tracker backup (missing tables: ${missing.join(', ')}).`);
    const fk = db.exec('PRAGMA foreign_key_check');
    if (fk.length && fk[0].values.length) throw new Error('The file has schedule rows that point to missing tasks.');

    migrate(db);   // an older backup is upgraded to the current structure
    return db;
  } catch (err) {
    if (db) db.close();
    throw err;
  }
}

// A short description of what a database holds, for the confirmation message
export function describeDatabase(db) {
  const count = (sql) => db.exec(sql)[0].values[0][0];
  return `${count('SELECT count(*) FROM tasks WHERE archived = 0')} active tasks, ` +
         `${count('SELECT count(*) FROM schedules')} occurrences (${count('SELECT count(*) FROM schedules WHERE done_on IS NOT NULL')} done)`;
}

// ---------- Import: replace ----------
// confirmFn(message) must return true to go ahead.
// Returns the new database, or null if the user cancelled.
export async function importDatabase(currentDb, bytes, confirmFn, store = appStore) {
  const newDb = await validateBackup(bytes);
  const ok = await confirmFn(
    `This replaces ALL current data.\n\n` +
    `Current data: ${describeDatabase(currentDb)}\n` +
    `Backup file:  ${describeDatabase(newDb)}\n\n` +
    `A safety copy of the current data is kept, so you can undo this once. Continue?`);
  if (!ok) { newDb.close(); return null; }

  await store.set('db:before-import', currentDb.export());   // safety copy (one slot)
  await saveDatabase(newDb, store);
  return newDb;
}

// ---------- Undo the last import ----------
export async function hasUndoImport(store = appStore) {
  return (await store.get('db:before-import')) !== undefined;
}

export async function undoLastImport(store = appStore) {
  const bytes = await store.get('db:before-import');
  if (!bytes) throw new Error('There is no import to undo.');
  const db = await openRawDatabase(bytes);
  migrate(db);
  await saveDatabase(db, store);
  await store.remove('db:before-import');
  return db;
}
