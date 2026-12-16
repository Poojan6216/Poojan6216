// Turns fetched GitHub data into what the cards show, and makes clearly-labelled sample data when
// nothing has been fetched yet.
import { seeded } from './core.mjs';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = 86400000;

const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const parse = (d) => Date.parse(`${d}T00:00:00Z`);

export const monthName = (d) => MONTHS[new Date(parse(d)).getUTCMonth()];

// The calendar date (YYYY-MM-DD) of a timestamp in the given time zone. GitHub reports times in UTC,
// so an evening push in the US would otherwise land on the next day.
export function localDate(timestamp, timeZone = 'UTC') {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(timestamp));
}

export function formatDay(d, withYear = false) {
  const t = new Date(parse(d));
  return `${MONTHS[t.getUTCMonth()]} ${t.getUTCDate()}${withYear ? `, ${t.getUTCFullYear()}` : ''}`;
}

export function formatRange(a, b) {
  if (a === b) return formatDay(a, true);
  const sameYear = a.slice(0, 4) === b.slice(0, 4);
  return `${formatDay(a, !sameYear)} to ${formatDay(b, true)}`;
}

export function streaks(calendar) {
  const days = [...calendar].sort((a, b) => (a.date < b.date ? -1 : 1));
  let longest = null;
  let run = 0;
  let start = 0;
  days.forEach((d, i) => {
    if (d.count > 0) {
      if (run === 0) start = i;
      run++;
      if (!longest || run > longest.len) longest = { len: run, startIdx: start, endIdx: i };
    } else run = 0;
  });
  // The current streak counts back from the last day. Today may simply not have a contribution yet.
  let i = days.length - 1;
  if (i >= 0 && days[i].count === 0) i--;
  const end = i;
  while (i >= 0 && days[i].count > 0) i--;
  const current = end > i ? { len: end - i, startIdx: i + 1, endIdx: end } : { len: 0 };
  const dated = (s) => (s?.len ? { ...s, from: days[s.startIdx].date, to: days[s.endIdx].date } : { len: 0 });
  return {
    days,
    total: days.reduce((s, d) => s + d.count, 0),
    longest: dated(longest),
    current: dated(current),
  };
}

// Top languages as whole squares out of 100 (largest-remainder rounding, so they always sum to 100).
export function languageShares(langs, { max = 5, exclude = [] } = {}) {
  const list = langs.filter((l) => !exclude.includes(l.name) && l.size > 0).sort((a, b) => b.size - a.size);
  const total = list.reduce((s, l) => s + l.size, 0);
  if (!total) return [];
  const top = list.slice(0, max).filter((l) => l.size / total >= 0.005);
  const rest = total - top.reduce((s, l) => s + l.size, 0);
  const entries = top.map((l) => ({ name: l.name, size: l.size }));
  if (rest > 0) entries.push({ name: 'Other', size: rest });
  const raw = entries.map((e) => (e.size / total) * 100);
  const squares = raw.map(Math.floor);
  let left = 100 - squares.reduce((s, v) => s + v, 0);
  [...raw.keys()]
    .sort((a, b) => raw[b] - squares[b] - (raw[a] - squares[a]))
    .forEach((i) => left-- > 0 && squares[i]++);
  return entries.map((e, i) => ({ ...e, pct: raw[i], squares: squares[i] })).filter((e) => e.squares > 0);
}

export function levelFor(count) {
  if (count <= 0) return 0;
  if (count <= 3) return 1;
  if (count <= 6) return 2;
  if (count <= 9) return 3;
  return 4;
}

// Sample data for before the first fetch. Every card that uses it says "Sample data".
export function sampleData(login) {
  const r = seeded(`${login}:sample`);
  const today = Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  let start = today - 364 * DAY;
  start -= new Date(start).getUTCDay() * DAY; // the graph starts on a Sunday
  const calendar = [];
  for (let t = start, i = 0; t <= today; t += DAY, i++) {
    const planted = i > 200 && i < 224; // a visible streak
    const count = planted || r() > 0.4 ? 1 + Math.floor(r() ** 2 * 12) : 0;
    calendar.push({ date: iso(t), count, level: levelFor(count) });
  }
  return {
    sample: true,
    login,
    fetchedAt: iso(today),
    totals: { commits: 1234, prs: 56, issues: 23, stars: 42, repos: 18, followers: 10 },
    languages: [
      { name: 'Python', size: 70 },
      { name: 'TypeScript', size: 18 },
      { name: 'JavaScript', size: 5 },
      { name: 'Shell', size: 3 },
      { name: 'HTML', size: 2 },
      { name: 'CSS', size: 2 },
    ],
    calendar,
  };
}
