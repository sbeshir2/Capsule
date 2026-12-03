// dates.js - small helpers for days. Days are passed around as plain
// "YYYY-MM-DD" strings in the user's own time zone (what the server stores).

const pad2 = n => String(n).padStart(2, '0');

export const dayStr = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const today = () => dayStr(new Date());

// "2026-11-05" -> a Date at local midnight
export function parseDay(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s, n) {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return dayStr(d);
}

// 1 -> "1st", 22 -> "22nd", 13 -> "13th"
export function ordinal(n) {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return n + (teen ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'));
}

const fmt = (s, opts) => parseDay(s).toLocaleDateString('en-US', opts);

// "Thursday, November 5th"
export const longDay = s =>
  `${fmt(s, { weekday: 'long' })}, ${fmt(s, { month: 'long' })} ${ordinal(parseDay(s).getDate())}`;
// "Thursday, November 5"
export const plainDay = s => fmt(s, { weekday: 'long', month: 'long', day: 'numeric' });
// "Fri 30th"
export const shortDay = s => `${fmt(s, { weekday: 'short' })} ${ordinal(parseDay(s).getDate())}`;
// "Nov 5"
export const tinyDay = s => fmt(s, { month: 'short', day: 'numeric' });
// "November 2026"
export const monthLabel = (year, month) => new Date(year, month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

// "19:30" -> "7:30 PM"
export function timeLabel(hhmm) {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${pad2(m)} ${h < 12 ? 'AM' : 'PM'}`;
}

export function greeting(date = new Date()) {
  const h = date.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

// Spring/summer March-August, fall/winter the rest (matches the closet's seasons)
export const seasonFor = s => {
  const m = parseDay(s).getMonth() + 1;
  return m >= 3 && m <= 8 ? 'ss' : 'fw';
};

// First/last day of a month, as day strings
export const monthStart = (year, month) => dayStr(new Date(year, month, 1));
export const monthEnd = (year, month) => dayStr(new Date(year, month + 1, 0));

// The weeks of a month for a calendar: rows of 7 (Sunday first), with
// null for the blank squares before the 1st and after the last day.
export function monthGrid(year, month) {
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const cells = [...Array(first).fill(null)];
  for (let d = 1; d <= days; d++) cells.push(dayStr(new Date(year, month, d)));
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}
