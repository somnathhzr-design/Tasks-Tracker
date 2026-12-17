// js/app.js
// The app's main program. Runs once when the page opens:
//   1. opens the saved database (or creates it on first run)
//   2. starts the two screens (wires their buttons once)
//   3. shows the month view
// "ctx" (context) is shared by both screens: like package-level globals in PL/SQL.
//
// Catch-up on open (brief 2): there is nothing to generate in the background. The schedule
// never extends by itself, so "catching up" only means working out today's date again,
// which ctx.today() does every time a screen is drawn, and whenever the app comes back
// to the screen (an iPhone app is often resumed the next morning rather than reopened).

import { openAppDatabase, saveDatabase } from './db/db.js';
import { requestPersistentStorage, appStore } from './db/storage.js';
import { todayLocal } from './dates.js';
import * as monthView from './views/month.js';
import * as plannerView from './views/planner.js';
import * as backupView from './views/backup.js';
import { isReminderDue } from './backup.js';
import { iconSvg } from './icons.js';
import { startUpdateCheck } from './update-check.js';

const VIEWS = { month: monthView, planner: plannerView, backup: backupView };
let current = 'month';

const ctx = {
  db: null,
  today: () => todayLocal(),                      // the device's local date, read fresh each time
  async save() { await saveDatabase(this.db); },  // save after every change (like autocommit)
  refreshAll() { VIEWS[current].refresh(); },
  // Swap in a different database (after import / undo) and redraw
  async replaceDb(newDb) {
    this.db.close();
    this.db = newDb;
    this.refreshAll();
  },
  // A red dot on the Backup tab when no backup was made in the last 7 days
  markBackupDue(due) {
    document.querySelector('.tab-bar [data-view=backup]').classList.toggle('due', due);
  },
};

function show(name) {
  current = name;
  for (const key of Object.keys(VIEWS)) document.getElementById(`view-${key}`).hidden = key !== name;
  document.querySelectorAll('.tab-bar button').forEach((b) => {
    const on = b.dataset.view === name;
    b.classList.toggle('active', on);
    b.setAttribute('aria-current', on ? 'page' : 'false');
  });
  VIEWS[name].refresh();
  window.scrollTo(0, 0);
}

async function start() {
  const status = document.getElementById('startup-status');
  try {
    ctx.db = await openAppDatabase();
    requestPersistentStorage();          // ask once; the answer does not block anything
    Object.values(VIEWS).forEach((v) => v.init(ctx));
    document.querySelectorAll('.tab-bar button').forEach((b) => {
      b.prepend(iconSvg(b.dataset.icon));
      b.addEventListener('click', () => show(b.dataset.view));
    });
    // back on screen after a while: today may have changed (midnight), so redraw
    // (also checked once a minute, for an app left open on screen across midnight)
    let lastToday = ctx.today();
    const dayCheck = () => {
      if (document.visibilityState === 'visible' && ctx.today() !== lastToday) {
        lastToday = ctx.today();
        ctx.refreshAll();
      }
    };
    document.addEventListener('visibilitychange', dayCheck);
    setInterval(dayCheck, 60000);
    ctx.markBackupDue(isReminderDue(await appStore.get('meta:lastExportDate')));
    status.hidden = true;
    document.getElementById('app').hidden = false;
    show('month');                       // the app always opens on the month view
    startUpdateCheck();
  } catch (err) {
    status.textContent = `The database could not be opened: ${err.message}`;
    status.className = 'error';
    console.error(err);
  }
}

// Offline support for the Home Screen app (see sw.js). Browsers allow this only on
// https:// pages and on 127.0.0.1/localhost, so elsewhere it is skipped quietly.
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Offline support not available:', err.message));
}

start();
