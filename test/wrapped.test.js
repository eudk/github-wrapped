import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildWrapped, commitWords, longestStreak, monthTotals, wallClock, yearDates } from '../src/wrapped.js';
import { demoYear } from '../src/demo.js';

const NOW = new Date(2026, 11, 24, 12);

const profile = { login: 'ada', name: 'Ada', avatarUrl: 'https://avatars.githubusercontent.com/u/1', url: 'https://github.com/ada', followers: 12 };

const repos = [
  { fullName: 'ada/engine', description: 'An engine', isFork: false, stars: 40, language: 'Rust', createdAt: '2026-02-01T00:00:00Z', pushedAt: '2026-12-01T00:00:00Z' },
  { fullName: 'ada/site', description: '', isFork: false, stars: 2, language: 'CSS', createdAt: '2024-05-01T00:00:00Z', pushedAt: '2026-06-01T00:00:00Z' },
  { fullName: 'ada/linux', description: '', isFork: true, stars: 900, language: 'C', createdAt: '2026-03-01T00:00:00Z', pushedAt: '2026-03-02T00:00:00Z' },
];

const commit = (date, repo = 'ada/engine', subject = 'Fix the parser') => ({ date, repo, subject });

function publicData(overrides = {}) {
  return {
    year: 2026,
    profile,
    repos,
    commitSample: {
      total: 5,
      complete: true,
      commits: [
        commit('2026-03-11T23:10:00+01:00'),
        commit('2026-03-10T23:40:00+01:00'),
        commit('2026-03-10T09:00:00+01:00', 'ada/site', 'Fix the footer'),
        commit('2026-03-09T22:05:00+01:00', 'someone/else', 'Add a flag'),
        commit('2026-01-02T08:00:00+01:00', 'ada/engine', 'Merge branch main'),
      ],
    },
    counts: { prs: 3, issues: 1 },
    ...overrides,
  };
}

test('wallClock reads the hour the author saw, whatever the offset', () => {
  assert.deepEqual(wallClock('2026-12-24T04:35:28.000+03:00'), { date: '2026-12-24', hour: 4 });
  assert.deepEqual(wallClock('2026-01-01T23:59:59-08:00'), { date: '2026-01-01', hour: 23 });
  assert.equal(wallClock('not a date'), null);
});

test('wallClock falls back to the local zone for UTC timestamps', () => {
  const local = new Date('2026-06-15T12:00:00Z');
  assert.equal(wallClock('2026-06-15T12:00:00Z').hour, local.getHours());
});

test('yearDates covers a whole past year and stops at today for the current one', () => {
  assert.equal(yearDates(2025, NOW).length, 365);
  assert.equal(yearDates(2024, NOW).length, 366);
  const current = yearDates(2026, NOW);
  assert.equal(current[0], '2026-01-01');
  assert.equal(current.at(-1), '2026-12-24');
  assert.deepEqual(yearDates(2027, NOW), []);
});

test('longestStreak finds the longest run and unknown days break it', () => {
  const days = [1, 1, 0, 2, 3, 1, null, 4].map((count, index) => ({ date: `2026-01-0${index + 1}`, count }));
  assert.deepEqual(longestStreak(days), { length: 3, start: '2026-01-04', end: '2026-01-06' });
  assert.deepEqual(longestStreak([]), { length: 0, start: null, end: null });
});

test('monthTotals leaves months without known days as null', () => {
  const totals = monthTotals([
    { date: '2026-01-31', count: null },
    { date: '2026-02-01', count: 2 },
    { date: '2026-02-02', count: 0 },
  ]);
  assert.equal(totals[0], null);
  assert.equal(totals[1], 2);
  assert.equal(totals[2], null);
});

test('commitWords counts a word once per commit and skips merges and filler', () => {
  const words = commitWords([
    { subject: 'Fix fix FIX the parser' },
    { subject: 'Fix the lexer and the parser' },
    { subject: 'Merge branch fix' },
    { subject: 'Add tests' },
  ]);
  assert.deepEqual(words, [
    { word: 'fix', count: 2 },
    { word: 'parser', count: 2 },
  ]);
});

test('the calendar and its statistics are built from the sampled commits', () => {
  const model = buildWrapped(publicData(), NOW);
  assert.deepEqual(model.headline, { value: 5, label: 'public commits in 2026' });
  assert.equal(model.calendar.coverageStart, null);
  assert.equal(model.calendar.total, 5);
  assert.equal(model.activeDays, 4);
  assert.deepEqual(model.streak, { length: 3, start: '2026-03-09', end: '2026-03-11' });
  assert.deepEqual(model.busiestDay, { date: '2026-03-10', count: 2 });
  assert.equal(model.months[2], 4);
  assert.equal(model.peakMonth, 2);
  assert.equal(model.hours[23], 2);
  assert.equal(model.peakHour, 23);
  assert.deepEqual(model.totals, {
    commits: 5,
    prs: 3,
    issues: 1,
    newRepos: 1,
    stars: 42,
    followers: 12,
  });
  assert.deepEqual(model.mostStarred, { name: 'engine', stars: 40 });
});

test('languages are weighted by commits to owned repositories', () => {
  const { languages, topRepos } = buildWrapped(publicData(), NOW);
  assert.equal(languages.basis, 'commits');
  assert.deepEqual(languages.items.map((item) => [item.name, item.weight, item.color]), [
    ['Rust', 3, '#dea584'],
    ['CSS', 1, '#663399'],
  ]);
  assert.equal(languages.items[0].share, 0.75);
  assert.equal(languages.matched, 4);
  assert.deepEqual(topRepos.map((repo) => [repo.fullName, repo.commits, repo.stars]), [
    ['ada/engine', 3, 40],
    ['ada/site', 1, 2],
    ['someone/else', 1, null],
  ]);
  assert.equal(topRepos[0].url, 'https://github.com/ada/engine');
});

test('languages fall back to repositories pushed this year when no commit maps to one', () => {
  const data = publicData({ commitSample: { total: 0, complete: true, commits: [] } });
  const { languages } = buildWrapped(data, NOW);
  assert.equal(languages.basis, 'repos');
  assert.deepEqual(languages.items.map((item) => item.name), ['CSS', 'Rust']);
});

test('an incomplete sample marks older days as unknown instead of empty', () => {
  const data = publicData();
  data.commitSample = { ...data.commitSample, total: 900, complete: false };
  data.commitSample.commits = data.commitSample.commits.slice(0, 4);
  const model = buildWrapped(data, NOW);
  assert.equal(model.calendar.coverageStart, '2026-03-09');
  assert.equal(model.calendar.days.find((day) => day.date === '2026-03-08').count, null);
  assert.equal(model.calendar.days.find((day) => day.date === '2026-03-12').count, 0);
  assert.equal(model.months[0], null);
  assert.equal(model.months[2], 4);
  assert.equal(model.totals.commits, 900);
});

test('commits dated outside the year are ignored', () => {
  const data = publicData();
  data.commitSample.commits.push(commit('2025-12-31T23:30:00-05:00'));
  assert.equal(buildWrapped(data, NOW).calendar.total, 5);
});

test('unsafe URLs from the API never reach the model', () => {
  const data = publicData({ profile: { ...profile, avatarUrl: 'javascript:alert(1)', url: 'http://evil.example' } });
  data.commitSample.commits[0].repo = 'ada/engine"onclick="x';
  const model = buildWrapped(data, NOW);
  assert.equal(model.user.avatarUrl, '');
  assert.equal(model.user.url, '');
  assert.equal(model.topRepos.find((repo) => repo.fullName.includes('onclick')).url, '');
});

test('personas follow the data', () => {
  const quiet = buildWrapped(publicData({ commitSample: { total: 0, complete: true, commits: [] } }), NOW);
  assert.equal(quiet.persona.title, 'The Quiet One');

  const tinkerer = buildWrapped(publicData(), NOW);
  assert.equal(tinkerer.persona.title, 'The Tinkerer');

  const lateNights = Array.from({ length: 24 }, (_, index) =>
    commit(`2026-0${1 + (index % 9)}-${String(1 + index).padStart(2, '0')}T23:15:00+02:00`),
  );
  const owl = buildWrapped(publicData({ commitSample: { total: 24, complete: true, commits: lateNights } }), NOW);
  assert.equal(owl.persona.title, 'The Night Owl');
  assert.match(owl.persona.blurb, /^100% of your commits/);
});

test('a language only earns the Loyalist title when most commits went into it', () => {
  // Five afternoon commits a month: no streak, no night shift, no peak month.
  const spread = (repoFor) => Array.from({ length: 60 }, (_, index) => {
    const month = String(1 + (index % 12)).padStart(2, '0');
    const day = String(1 + 5 * Math.floor(index / 12)).padStart(2, '0');
    return commit(`2026-${month}-${day}T14:00:00+01:00`, repoFor(index), 'Tidy up');
  });
  const build = (commits) => buildWrapped(publicData({ commitSample: { total: 60, complete: true, commits } }), NOW);

  const loyal = build(spread(() => 'ada/engine'));
  assert.equal(loyal.persona.title, 'The Rust Loyalist');
  assert.match(loyal.persona.blurb, /^100% of your commits/);

  // Six CSS commits beside 54 in a repository with no known language: CSS is
  // all of the language split, but a tenth of the work.
  const mostlyUntyped = build(spread((index) => (index < 6 ? 'ada/site' : 'someone/notes')));
  assert.equal(mostlyUntyped.languages.items[0].share, 1);
  assert.equal(mostlyUntyped.languages.matched, 6);
  assert.equal(mostlyUntyped.persona.title, 'The Tinkerer');
});

test('the demo year is stable and internally consistent', () => {
  const first = buildWrapped(demoYear(2026, NOW), NOW);
  const second = buildWrapped(demoYear(2026, NOW), NOW);
  assert.deepEqual(first, second);
  assert.equal(first.calendar.days.length, 358);
  assert.equal(first.calendar.coverageStart, null);
  assert.equal(first.sample.size, first.calendar.total);
  assert.equal(first.totals.commits, first.calendar.total);
  assert.equal(first.months.reduce((total, value) => total + (value ?? 0), 0), first.calendar.total);
  assert.equal(first.weekdays.reduce((total, value) => total + value, 0), first.calendar.total);
  assert.ok(first.streak.length >= 43, `streak was ${first.streak.length}`);
  assert.equal(first.persona.title, 'The Streak Machine');
  assert.equal(first.topRepos.length, 5);
  assert.equal(first.languages.items[0].name, 'TypeScript');
  assert.equal(first.words[0].word, 'fix');
});
