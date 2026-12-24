// Pure functions that turn fetched data into the model the cards render.
// Nothing here touches the network or the DOM, so it runs under `node --test`.

import { MONTHS_LONG, formatNumber, plural } from './format.js';
import { languageColor } from './languages.js';

/**
 * @typedef {object} Profile
 * @property {string} login
 * @property {string} name
 * @property {string} avatarUrl
 * @property {string} url
 * @property {number} followers
 *
 * @typedef {object} Repo            A public repository the user owns.
 * @property {string} fullName
 * @property {string} description
 * @property {boolean} isFork
 * @property {number} stars
 * @property {string|null} language
 * @property {string} createdAt      ISO timestamp
 * @property {string} pushedAt       ISO timestamp
 *
 * @typedef {object} CommitSample    The newest commits of the year, newest first.
 * @property {number} total          How many commits the search matched in total.
 * @property {boolean} complete      True when `commits` holds all of them.
 * @property {{ date: string, repo: string, subject: string }[]} commits
 *
 * @typedef {object} YearData
 * @property {number} year
 * @property {Profile} profile
 * @property {Repo[]} repos
 * @property {CommitSample} commitSample
 * @property {{ prs: number, issues: number }} counts
 */

const DAY_MS = 86_400_000;
const TOP_REPOS = 5;
const TOP_LANGUAGES = 5;
const TOP_WORDS = 4;
const NIGHT_HOURS = [22, 23, 0, 1, 2, 3, 4];
const MORNING_HOURS = [5, 6, 7, 8];
const REPO_NAME = /^[\w.-]+\/[\w.-]+$/;

const STOP_WORDS = new Set(
  ('the and for with from into onto this that these those when then than not but are was were has have had ' +
    'will can via out off all any its per our your you more some now too about after before over under between ' +
    'also only just should would could does did').split(' '),
);

/**
 * @param {YearData} data
 * @param {Date} [now] Days after this date are left out of the calendar.
 */
export function buildWrapped(data, now = new Date()) {
  const { year, profile, repos, commitSample, counts } = data;
  const commits = commitsInYear(commitSample.commits, year);
  const calendar = buildCalendar(year, commits, commitSample.complete, now);
  const months = monthTotals(calendar.days);
  const weekdays = weekdayTotals(calendar.days);
  const hours = hourTotals(commits);
  const ownRepos = repos.filter((repo) => !repo.isFork);

  const totals = {
    commits: commitSample.total,
    prs: counts.prs,
    issues: counts.issues,
    newRepos: ownRepos.filter((repo) => repo.createdAt.startsWith(`${year}-`)).length,
    stars: sum(ownRepos.map((repo) => repo.stars)),
    followers: profile.followers,
  };

  const model = {
    year,
    user: {
      login: profile.login,
      name: profile.name,
      avatarUrl: safeImageUrl(profile.avatarUrl),
      url: safeUrl(profile.url),
    },
    totals,
    headline: { value: totals.commits, label: `public ${plural(totals.commits, 'commit')} in ${year}` },
    calendar,
    streak: longestStreak(calendar.days),
    busiestDay: busiestDay(calendar.days),
    activeDays: calendar.days.filter((day) => day.count > 0).length,
    months,
    peakMonth: peakIndex(months),
    weekdays,
    peakWeekday: peakIndex(weekdays),
    hours,
    peakHour: peakIndex(hours),
    sample: { size: commits.length, total: commitSample.total, complete: commitSample.complete },
    languages: languageBreakdown(repos, commits, year),
    topRepos: topRepositories(repos, commits),
    mostStarred: mostStarred(ownRepos),
    words: commitWords(commits),
  };
  return { ...model, persona: pickPersona(model) };
}

/**
 * The date and hour a commit was made, as the author saw them on the clock.
 * GitHub's commit search keeps the author's UTC offset, so the hour is read
 * straight from the string. A UTC timestamp falls back to this device's zone.
 * @param {string} iso
 * @returns {{ date: string, hour: number }|null}
 */
export function wallClock(iso) {
  const withOffset = /^(\d{4}-\d{2}-\d{2})T(\d{2}):\d{2}(?::\d{2}(?:\.\d+)?)?[+-]\d{2}:?\d{2}$/.exec(iso);
  if (withOffset) return { date: withOffset[1], hour: Number(withOffset[2]) };
  const local = new Date(iso);
  if (Number.isNaN(local.getTime())) return null;
  return { date: localDate(local), hour: local.getHours() };
}

/**
 * Every date of the year as `YYYY-MM-DD`, stopping at `now` for the current year.
 * @param {number} year
 * @param {Date} now
 */
export function yearDates(year, now) {
  const today = localDate(now);
  const dates = [];
  for (let time = Date.UTC(year, 0, 1); time < Date.UTC(year + 1, 0, 1); time += DAY_MS) {
    const date = new Date(time).toISOString().slice(0, 10);
    if (date > today) break;
    dates.push(date);
  }
  return dates;
}

/**
 * @param {{ date: string, count: number|null }[]} days Consecutive days.
 * @returns {{ length: number, start: string|null, end: string|null }}
 */
export function longestStreak(days) {
  let best = { length: 0, start: null, end: null };
  let length = 0;
  let start = null;
  for (const day of days) {
    if (!(day.count > 0)) {
      length = 0;
      continue;
    }
    if (length === 0) start = day.date;
    length += 1;
    if (length > best.length) best = { length, start, end: day.date };
  }
  return best;
}

/**
 * Totals per month. A month with no known days is null, which the chart
 * draws as "no data" instead of an empty bar.
 * @param {{ date: string, count: number|null }[]} days
 * @returns {(number|null)[]}
 */
export function monthTotals(days) {
  const totals = Array(12).fill(null);
  for (const day of days) {
    if (day.count == null) continue;
    const month = Number(day.date.slice(5, 7)) - 1;
    totals[month] = (totals[month] ?? 0) + day.count;
  }
  return totals;
}

/**
 * The words that show up in the most commit subjects, merges excluded.
 * A word counts once per commit.
 * @param {{ subject: string }[]} commits
 * @param {number} [limit]
 * @returns {{ word: string, count: number }[]}
 */
export function commitWords(commits, limit = TOP_WORDS) {
  const counts = new Map();
  for (const { subject } of commits) {
    const text = subject.toLowerCase();
    if (text.startsWith('merge ')) continue;
    for (const word of new Set(text.match(/\p{L}[\p{L}'-]{2,}/gu) ?? [])) {
      if (!STOP_WORDS.has(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }
  return [...counts]
    .filter(([, count]) => count > 1)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([word, count]) => ({ word, count }));
}

function commitsInYear(commits, year) {
  const prefix = `${year}-`;
  return commits
    .map((commit) => ({ ...commit, at: wallClock(commit.date) }))
    .filter((commit) => commit.at?.date.startsWith(prefix));
}

// The calendar is rebuilt from the sampled commits. When the sample does not
// hold the whole year, days older than it reaches are marked unknown (null)
// so they never read as "nothing happened".
function buildCalendar(year, commits, complete, now) {
  const counts = new Map();
  let oldest = null;
  for (const { at } of commits) {
    counts.set(at.date, (counts.get(at.date) ?? 0) + 1);
    if (!oldest || at.date < oldest) oldest = at.date;
  }
  const coverageStart = complete ? null : oldest;
  const days = yearDates(year, now).map((date) => ({
    date,
    count: coverageStart && date < coverageStart ? null : counts.get(date) ?? 0,
  }));
  return { coverageStart, days, total: sum(days.map((day) => day.count ?? 0)) };
}

function busiestDay(days) {
  let best = null;
  for (const day of days) {
    if (day.count > 0 && (!best || day.count > best.count)) best = day;
  }
  return best;
}

function weekdayTotals(days) {
  const totals = Array(7).fill(0);
  for (const day of days) {
    const [year, month, date] = day.date.split('-').map(Number);
    const mondayFirst = (new Date(Date.UTC(year, month - 1, date)).getUTCDay() + 6) % 7;
    totals[mondayFirst] += day.count ?? 0;
  }
  return totals;
}

function hourTotals(commits) {
  const totals = Array(24).fill(0);
  for (const { at } of commits) totals[at.hour] += 1;
  return totals;
}

function peakIndex(values) {
  let best = null;
  values.forEach((value, index) => {
    if (value > 0 && (best === null || value > values[best])) best = index;
  });
  return best;
}

// Each sampled commit counts for the primary language of the repository it
// landed in, when that repository is one the user owns. If no commit can be
// matched, each repository pushed during the year counts once instead.
function languageBreakdown(repos, commits, year) {
  const weights = new Map();
  const add = (name) => {
    const entry = weights.get(name) ?? { name, weight: 0, color: languageColor(name) };
    entry.weight += 1;
    weights.set(name, entry);
  };

  let basis = 'commits';
  const owned = new Map(repos.map((repo) => [repo.fullName.toLowerCase(), repo]));
  for (const commit of commits) {
    const language = owned.get(commit.repo.toLowerCase())?.language;
    if (language) add(language);
  }
  if (weights.size === 0) {
    basis = 'repos';
    for (const repo of repos) {
      if (!repo.isFork && repo.language && repo.pushedAt.startsWith(`${year}-`)) add(repo.language);
    }
  }

  const ranked = [...weights.values()].sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));
  const total = sum(ranked.map((entry) => entry.weight));
  const top = ranked.slice(0, TOP_LANGUAGES);
  const rest = sum(ranked.slice(TOP_LANGUAGES).map((entry) => entry.weight));
  if (rest > 0) top.push({ name: 'Other', weight: rest, color: '#8a8794' });
  return {
    basis,
    // How many commits could be given a language at all.
    matched: basis === 'commits' ? total : 0,
    count: ranked.length,
    items: top.map((entry) => ({ ...entry, share: entry.weight / total })),
  };
}

function topRepositories(repos, commits) {
  const counts = new Map();
  for (const commit of commits) counts.set(commit.repo, (counts.get(commit.repo) ?? 0) + 1);
  const owned = new Map(repos.map((repo) => [repo.fullName.toLowerCase(), repo]));
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, TOP_REPOS)
    .map(([fullName, count]) => {
      const repo = owned.get(fullName.toLowerCase());
      return {
        fullName,
        url: repoUrl(fullName),
        description: repo?.description ?? '',
        stars: repo?.stars ?? null,
        language: repo?.language ?? null,
        commits: count,
      };
    });
}

function mostStarred(repos) {
  let best = null;
  for (const repo of repos) {
    if (repo.stars > (best?.stars ?? 0)) best = repo;
  }
  return best ? { name: best.fullName.split('/')[1], stars: best.stars } : null;
}

// The first rule that matches wins, so the order is the ranking: rare habits
// first, plain volume last.
function pickPersona(model) {
  const { totals, calendar, streak, activeDays, months, weekdays, hours, languages, peakMonth, sample } = model;
  const activity = calendar.total;
  const sampled = sum(hours);
  const shareOfHours = (list) => (sampled >= 20 ? sum(list.map((hour) => hours[hour])) / sampled : 0);
  const night = shareOfHours(NIGHT_HOURS);
  const morning = shareOfHours(MORNING_HOURS);
  // A calendar that only covers the last stretch of the year cannot say how
  // the whole year was spread over weekdays or months.
  const wholeYear = calendar.coverageStart === null;
  const weekend = wholeYear && activity >= 20 ? (weekdays[5] + weekdays[6]) / activity : 0;
  const peakShare = wholeYear && activity >= 30 && peakMonth !== null ? months[peakMonth] / activity : 0;
  const top = languages.items[0];
  // Measured against every fetched commit, not only those with a known
  // language, so a few CSS commits beside many untyped ones are not "loyal".
  const loyal = top && languages.basis === 'commits' ? top.weight / sample.size : 0;
  const spread = languages.items.filter((item) => item.name !== 'Other' && item.share >= 0.08).length;
  const percent = (share) => `${Math.round(share * 100)}%`;

  if (activity === 0 && totals.commits === 0) {
    return persona('The Quiet One', 'Nothing public this year. Either a break, or the good stuff is private.');
  }
  if (streak.length >= 30) {
    return persona('The Streak Machine', `${streak.length} days in a row without a miss. Weekends were optional, apparently.`);
  }
  if (activeDays >= 200) {
    return persona('The Marathoner', `Active on ${activeDays} days this year. You showed up, then showed up again.`);
  }
  if (night >= 0.35) {
    return persona('The Night Owl', `${percent(night)} of your commits landed between 22:00 and 05:00. Sleep is on the roadmap.`);
  }
  if (morning >= 0.35) {
    return persona('The Early Bird', `${percent(morning)} of your commits landed before 09:00. Coffee did the rest.`);
  }
  if (weekend >= 0.4) {
    return persona('The Weekend Warrior', `${percent(weekend)} of your commits happened on Saturdays and Sundays.`);
  }
  if (peakShare >= 0.45) {
    return persona('The Sprinter', `${percent(peakShare)} of your year happened in ${MONTHS_LONG[peakMonth]}. Short, loud and done.`);
  }
  if (loyal >= 0.8 && totals.commits >= 50) {
    return persona(`The ${top.name} Loyalist`, `${percent(loyal)} of your commits went into ${top.name}. You know what you like.`);
  }
  if (spread >= 5) {
    return persona('The Polyglot', `${spread} languages with real mileage this year. Syntax errors in all of them.`);
  }
  if (totals.newRepos >= 10) {
    return persona('The Serial Starter', `${totals.newRepos} new repositories this year. Finishing them is next year's problem.`);
  }
  if (totals.prs >= 100) {
    return persona('The PR Machine', `${formatNumber(totals.prs)} pull requests opened. Somebody's review queue remembers you.`);
  }
  if (totals.commits >= 1000) {
    return persona('The Machine', `${formatNumber(totals.commits)} commits this year. Your keyboard filed a complaint.`);
  }
  if (totals.commits >= 150) {
    return persona('The Steady Hand', `${formatNumber(totals.commits)} commits at a pace you could keep up all year.`);
  }
  return persona('The Tinkerer', 'A commit here, a fix there. Small moves count too.');
}

const persona = (title, blurb) => ({ title, blurb });

const sum = (values) => values.reduce((total, value) => total + value, 0);

const pad = (value) => String(value).padStart(2, '0');

const localDate = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const repoUrl = (fullName) => (REPO_NAME.test(fullName) ? `https://github.com/${fullName}` : '');

const safeUrl = (url) => (typeof url === 'string' && url.startsWith('https://') ? url : '');

// The demo avatar is an inline SVG; everything else must be an https image.
const safeImageUrl = (url) =>
  typeof url === 'string' && url.startsWith('data:image/svg+xml,') ? url : safeUrl(url);
