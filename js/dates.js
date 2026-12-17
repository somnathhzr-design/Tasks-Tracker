// js/dates.js
// Calendar-date helpers and the schedule rules (brief sections 3 and 5).
// Every date is a local calendar date written as text 'YYYY-MM-DD', like a DATE column
// with no time part. Arithmetic is done in UTC internally ONLY so that daylight-saving
// changes can never shift a day; the text that goes in and comes out has no time zone.
// No function here touches the database: they are pure, and the tests call them directly.

const pad = (n) => String(n).padStart(2, '0');

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];  // 0 = Mon
export const WEEKDAYS_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];                                          // index 0 = Jan
export const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));

// "Today" = the device's local date (brief 7). Pass a Date to test other moments.
export function todayLocal(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function ymd(year, month, day) {          // month 1..12
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function parseYmd(s) {                    // '2027-03-05' -> { y: 2027, m: 3, d: 5 }
  const [y, m, d] = s.split('-').map(Number);
  return { y, m, d };
}

export function isValidYmd(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const { y, m, d } = parseYmd(s);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function isLeapYear(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(year, month) {       // month 1..12
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

const toUtc = (s) => { const { y, m, d } = parseYmd(s); return Date.UTC(y, m - 1, d); };
const fromUtc = (ms) => { const t = new Date(ms); return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); };

export function addDays(s, n) {
  return fromUtc(toUtc(s) + n * 86400000);
}

export function daysBetween(from, to) {          // whole days from 'from' to 'to'
  return Math.round((toUtc(to) - toUtc(from)) / 86400000);
}

// 0 = Monday ... 6 = Sunday
export function weekdayOf(s) {
  return (new Date(toUtc(s)).getUTCDay() + 6) % 7;
}

// The current week runs Monday to Sunday (brief 7, default 1)
export function weekStart(s) { return addDays(s, -weekdayOf(s)); }
export function weekEnd(s) { return addDays(weekStart(s), 6); }

export function monthStart(year, month) { return ymd(year, month, 1); }
export function monthEnd(year, month) { return ymd(year, month, daysInMonth(year, month)); }

// Move a { year, month } by n months (n can be negative): Dec 2026 + 1 = Jan 2027
export function shiftMonth(year, month, n) {
  const i = year * 12 + (month - 1) + n;
  return { year: Math.floor(i / 12), month: (i % 12) + 1 };
}

// A day of month that may not exist in this month lands on the month's last day (brief 3)
export function clampedDate(year, month, day) {
  return ymd(year, month, Math.min(day, daysInMonth(year, month)));
}

// ---------- the schedule rules (brief 5) ----------

// Every date in [from, to] (both included) that the task's rule produces, in order.
// task uses the database column names: kind, weekday, day_of_month, month, due_date.
export function occurrences(task, from, to) {
  if (!from || !to || from > to) return [];
  const out = [];
  switch (task.kind) {
    case 'once':
      if (task.due_date >= from && task.due_date <= to) out.push(task.due_date);
      break;
    case 'weekly': {
      // first date on or after 'from' that falls on the chosen weekday, then every 7 days
      let d = addDays(from, (task.weekday - weekdayOf(from) + 7) % 7);
      while (d <= to) { out.push(d); d = addDays(d, 7); }
      break;
    }
    case 'monthly': {
      const a = parseYmd(from), b = parseYmd(to);
      for (let { year, month } = { year: a.y, month: a.m };
        year < b.y || (year === b.y && month <= b.m);
        ({ year, month } = shiftMonth(year, month, 1))) {
        const d = clampedDate(year, month, task.day_of_month);
        if (d >= from && d <= to) out.push(d);
      }
      break;
    }
    case 'yearly': {
      for (let year = parseYmd(from).y; year <= parseYmd(to).y; year++) {
        const d = clampedDate(year, task.month, task.day_of_month);
        if (d >= from && d <= to) out.push(d);
      }
      break;
    }
    default:
      throw new Error(`Unknown task kind: ${task.kind}`);
  }
  return out;
}

// The full schedule a task should have when it is first saved
export function generateSchedule(task) {
  if (task.kind === 'once') return [task.due_date];
  return occurrences(task, task.start_date, task.horizon_date);
}

// ---------- display text ----------

export function ordinal(n) {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
  return `${n}${s}`;
}

// "Fri 18 Dec"   /  with year: "Fri 18 Dec 2026"
export function shortDate(s, withYear = false) {
  const { y, m, d } = parseYmd(s);
  return `${WEEKDAYS_SHORT[weekdayOf(s)]} ${d} ${MONTHS_SHORT[m - 1]}${withYear ? ` ${y}` : ''}`;
}

// "18 Dec 2026"
export function longDate(s) {
  const { y, m, d } = parseYmd(s);
  return `${d} ${MONTHS_SHORT[m - 1]} ${y}`;
}

// "Every Friday", "Every month on the 31st", "Every year on 29 Feb", "Once, due 15 Mar 2027"
export function ruleText(task) {
  switch (task.kind) {
    case 'once': return `Once, due ${longDate(task.due_date)}`;
    case 'weekly': return `Every ${WEEKDAYS[task.weekday]}`;
    case 'monthly': return `Every month on the ${ordinal(task.day_of_month)}`;
    case 'yearly': return `Every year on ${task.day_of_month} ${MONTHS_SHORT[task.month - 1]}`;
    default: return '';
  }
}
