// Made-up data for the demo page. It has the same shape as a real lookup and
// goes through the same buildWrapped() call, so the demo shows every card
// without spending any API requests. The account does not exist.

import { yearDates } from './wrapped.js';

const AVATAR =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">' +
      '<rect width="96" height="96" fill="#ff4f9b"/>' +
      '<circle cx="34" cy="40" r="26" fill="#c9f73a"/>' +
      '<rect x="46" y="46" width="38" height="38" rx="8" fill="#0a0a0c"/>' +
      '<circle cx="70" cy="26" r="10" fill="#f4efe4"/>' +
      '</svg>',
  );

const SEASON = [0.7, 0.8, 1, 0.9, 0.8, 0.6, 0.4, 0.7, 1.2, 1.5, 1.1, 0.8];

// `share` is each repository's part of the year's commits; the shares add up to 1.
const REPOS = [
  { name: 'pixel-garden', language: 'TypeScript', share: 0.38, stars: 1284, created: -2, description: 'A small game engine for pixel art gardens.' },
  { name: 'quiet-cli', language: 'Rust', share: 0.22, stars: 412, created: 0, description: 'Command line tools that print less.' },
  { name: 'notes-sync', language: 'Go', share: 0.14, stars: 97, created: -1, description: 'Sync plain text notes between machines.' },
  { name: 'tide-charts', language: 'Python', share: 0.11, stars: 58, created: 0, description: 'Tide tables as charts you can print.' },
  { name: 'dotfiles', language: 'Shell', share: 0.09, stars: 23, created: -4, description: 'Shell, editor and git configuration.' },
  { name: 'site', language: 'Astro', share: 0.06, stars: 4, created: 0, description: 'Personal site and blog.' },
];

const SUBJECTS = [
  'Fix off-by-one in sprite pagination',
  'Fix flaky tile loader test',
  'Fix crash when the save file is empty',
  'Fix typo in README',
  'Fix colour banding on export',
  'Add dark mode toggle',
  'Add keyboard shortcuts for the editor',
  'Add export to PNG',
  'Update dependencies',
  'Update the changelog',
  'Refactor input handling',
  'Remove unused palette code',
  'Speed up chunk rendering',
  'Merge pull request #212 from octo-demo/faster-tiles',
];

const HOURS = [23, 22, 23, 0, 21, 22, 1, 23, 20, 14, 22, 16, 0, 23, 10, 21];

/**
 * @param {number} year
 * @param {Date} [now]
 * @returns {import('./wrapped.js').YearData}
 */
export function demoYear(year, now = new Date()) {
  const random = seeded(year);
  const commits = [];
  for (const date of yearDates(year, now)) {
    const count = commitsOn(date, random);
    for (let n = 0; n < count; n += 1) commits.push(demoCommit(date, random));
  }
  commits.reverse();

  return {
    year,
    profile: { login: 'octo-demo', name: 'Demo Account', avatarUrl: AVATAR, url: '', followers: 1832 },
    repos: REPOS.map((repo) => ({
      fullName: `octo-demo/${repo.name}`,
      description: repo.description,
      isFork: false,
      stars: repo.stars,
      language: repo.language,
      createdAt: `${year + repo.created}-03-14T09:00:00Z`,
      pushedAt: `${year}-11-30T21:00:00Z`,
    })),
    commitSample: { total: commits.length, complete: true, commits },
    counts: { prs: 96, issues: 41 },
  };
}

// A believable year: quieter weekends, two weeks off in July, a long unbroken
// run in the autumn and a random scatter of days off everywhere else.
function commitsOn(date, random) {
  const [year, month, day] = date.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const weekend = weekday === 0 || weekday === 6;
  const key = month * 100 + day;
  const onHoliday = key >= 712 && key <= 726;
  const onStreak = key >= 904 && key <= 1016;
  const roll = random();
  const size = random() * random();
  if (onHoliday) return 0;
  if (!onStreak && roll < (weekend ? 0.55 : 0.2)) return 0;
  return Math.max(1, Math.round((1 + size * 18) * SEASON[month - 1] * (weekend ? 0.5 : 1)));
}

function demoCommit(date, random) {
  const hour = HOURS[Math.floor(random() * HOURS.length)];
  const minute = Math.floor(random() * 60);
  return {
    date: `${date}T${pad(hour)}:${pad(minute)}:00+01:00`,
    repo: `octo-demo/${pickRepo(random).name}`,
    subject: SUBJECTS[Math.floor(random() * SUBJECTS.length)],
  };
}

function pickRepo(random) {
  let roll = random();
  for (const repo of REPOS) {
    roll -= repo.share;
    if (roll < 0) return repo;
  }
  return REPOS[0];
}

// mulberry32: a tiny seeded generator, so the demo looks the same on every load.
function seeded(seed) {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (value) => String(value).padStart(2, '0');
