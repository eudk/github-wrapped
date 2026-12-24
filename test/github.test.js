import { test } from 'node:test';
import assert from 'node:assert/strict';

import { GitHubError, fetchYear, parseUsername } from '../src/github.js';

const json = (body, { status = 200, headers = {} } = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

const user = { login: 'ada', name: 'Ada', type: 'User', avatar_url: 'https://avatars.githubusercontent.com/u/1', html_url: 'https://github.com/ada', followers: 7, public_repos: 1 };

const repo = { full_name: 'ada/engine', description: null, fork: false, stargazers_count: 4, language: 'Rust', created_at: '2026-01-01T00:00:00Z', pushed_at: '2026-02-01T00:00:00Z' };

const searchItem = (sha, date = '2026-03-01T10:00:00+01:00') => ({
  sha,
  commit: { author: { date }, message: 'Fix the parser\n\nLonger body that is dropped.' },
  repository: { full_name: 'ada/engine' },
});

/** A fetch stand-in that routes by URL and records every call. */
function fakeFetch(routes) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const path = url.replace('https://api.github.com', '');
    const match = Object.keys(routes).find((prefix) => path.startsWith(prefix));
    if (!match) throw new Error(`unexpected request: ${path}`);
    const route = routes[match];
    return typeof route === 'function' ? route(path, init) : route.clone();
  };
  return { fetchImpl, calls };
}

test('parseUsername accepts names, handles and profile URLs', () => {
  assert.equal(parseUsername('octocat'), 'octocat');
  assert.equal(parseUsername('  @octocat '), 'octocat');
  assert.equal(parseUsername('https://github.com/octocat/hello-world?tab=readme'), 'octocat');
  assert.equal(parseUsername('github.com/octo-cat'), 'octo-cat');
});

test('parseUsername rejects anything GitHub would not allow', () => {
  for (const bad of ['', '   ', '-lead', 'trail-', 'two--dashes', 'has space', 'a'.repeat(40), 'semi;colon', '../etc']) {
    assert.equal(parseUsername(bad), null, bad);
  }
});

test('a lookup makes five anonymous requests and maps them to YearData', async () => {
  const { fetchImpl, calls } = fakeFetch({
    '/users/ada/repos': json([repo]),
    '/users/ada': json(user),
    '/search/commits': json({ total_count: 2, items: [searchItem('a'), searchItem('a'), searchItem('b')] }),
    '/search/issues': (path) => json({ total_count: path.includes('type%3Apr') ? 9 : 4 }),
  });
  const steps = [];
  const data = await fetchYear('ada', 2026, { fetchImpl, onProgress: (step) => steps.push(step) });

  assert.equal(calls.length, 5);
  assert.ok(calls.every((call) => !call.init.headers.Authorization));
  assert.deepEqual(steps, ['profile', 'activity']);
  assert.deepEqual(data.profile, { login: 'ada', name: 'Ada', avatarUrl: user.avatar_url, url: user.html_url, followers: 7 });
  assert.deepEqual(data.repos, [
    { fullName: 'ada/engine', description: '', isFork: false, stars: 4, language: 'Rust', createdAt: repo.created_at, pushedAt: repo.pushed_at },
  ]);
  assert.deepEqual(data.counts, { prs: 9, issues: 4 });
  assert.equal(data.commitSample.total, 2);
  assert.equal(data.commitSample.complete, true);
  assert.deepEqual(data.commitSample.commits, [
    { date: '2026-03-01T10:00:00+01:00', repo: 'ada/engine', subject: 'Fix the parser' },
    { date: '2026-03-01T10:00:00+01:00', repo: 'ada/engine', subject: 'Fix the parser' },
  ]);
});

test('the commit search asks for the given year, newest first', async () => {
  const { fetchImpl, calls } = fakeFetch({
    '/users/ada/repos': json([]),
    '/users/ada': json(user),
    '/search/commits': json({ total_count: 0, items: [] }),
    '/search/issues': json({ total_count: 0 }),
  });
  await fetchYear('ada', 2024, { fetchImpl });
  const search = calls.find((call) => call.url.includes('/search/commits')).url;
  assert.ok(search.includes(encodeURIComponent('author:ada author-date:2024-01-01..2024-12-31')));
  assert.ok(search.includes('sort=author-date&order=desc'));
});

test('a large year fetches three pages and survives a page that fails', async () => {
  const { fetchImpl, calls } = fakeFetch({
    '/users/ada/repos': json([]),
    '/users/ada': json(user),
    '/search/issues': json({ total_count: 0 }),
    '/search/commits': (path) => {
      const page = Number(new URLSearchParams(path.split('?')[1]).get('page'));
      if (page === 3) return json({ message: 'API rate limit exceeded' }, { status: 403, headers: { 'x-ratelimit-remaining': '0' } });
      return json({ total_count: 950, items: Array.from({ length: 100 }, (_, index) => searchItem(`${page}-${index}`)) });
    },
  });
  const data = await fetchYear('ada', 2026, { fetchImpl });
  assert.equal(calls.filter((call) => call.url.includes('/search/commits')).length, 3);
  assert.equal(data.commitSample.commits.length, 200);
  assert.equal(data.commitSample.total, 950);
  assert.equal(data.commitSample.complete, false);
});

test('errors are sorted into kinds the page can explain', async () => {
  const lookup = (routes) => fetchYear('ada', 2026, fakeFetch(routes));
  const kindOf = async (promise) => {
    const error = await promise.then(() => null, (reason) => reason);
    assert.ok(error instanceof GitHubError, String(error));
    return error;
  };

  assert.equal((await kindOf(lookup({ '/users/ada': json({ message: 'Not Found' }, { status: 404 }) }))).kind, 'not-found');
  assert.equal((await kindOf(lookup({ '/users/ada': json({ ...user, type: 'Organization' }) }))).kind, 'organization');

  const limited = await kindOf(
    lookup({ '/users/ada': json({ message: 'API rate limit exceeded' }, { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1798000000' } }) }),
  );
  assert.equal(limited.kind, 'rate-limit');
  assert.equal(limited.resetAt, 1798000000000);

  const offline = await kindOf(fetchYear('ada', 2026, { fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }));
  assert.equal(offline.kind, 'network');
});

test('a user GitHub refuses to search still gets a result', async () => {
  const unsearchable = () => json({ message: 'Validation Failed' }, { status: 422 });
  const { fetchImpl } = fakeFetch({
    '/users/ada/repos': json([repo]),
    '/users/ada': json(user),
    '/search/commits': unsearchable,
    '/search/issues': unsearchable,
  });
  const data = await fetchYear('ada', 2026, { fetchImpl });
  assert.deepEqual(data.commitSample, { total: 0, complete: true, commits: [] });
  assert.deepEqual(data.counts, { prs: 0, issues: 0 });
});

test('an aborted lookup rejects with the abort, not a network error', async () => {
  const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
  await assert.rejects(fetchYear('ada', 2026, { fetchImpl: async () => { throw abort; } }), { name: 'AbortError' });
});
