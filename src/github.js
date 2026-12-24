// Everything that talks to api.github.com lives here. The rest of the app only
// sees the compact YearData shape documented in wrapped.js. Every request is
// anonymous, so only public data is ever read.

const API = 'https://api.github.com';
const USERNAME = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
const PER_PAGE = 100;
const MAX_REPO_PAGES = 3;
const SUBJECT_LIMIT = 120;

// GitHub allows 10 anonymous searches a minute. Three pages of commits plus
// the two counts below leave room for a second lookup in the same minute.
const SAMPLE_PAGES = 3;

export class GitHubError extends Error {
  /**
   * @param {'not-found'|'organization'|'rate-limit'|'network'|'unsearchable'|'unknown'} kind
   * @param {string} message
   * @param {{ resetAt?: number|null, status?: number|null }} [details]
   */
  constructor(kind, message, details = {}) {
    super(message);
    this.name = 'GitHubError';
    this.kind = kind;
    this.resetAt = details.resetAt ?? null;
    this.status = details.status ?? null;
  }
}

/**
 * Accepts `name`, `@name` or a github.com profile URL.
 * @param {unknown} input
 * @returns {string|null} the username, or null when it cannot be one
 */
export function parseUsername(input) {
  const value = String(input ?? '')
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '')
    .replace(/^@/, '')
    .split(/[/?#]/)[0];
  return USERNAME.test(value) ? value : null;
}

/**
 * Fetches everything one Wrapped needs: the profile, the user's public
 * repositories, a sample of the year's commits and two search counts.
 *
 * @param {string} login
 * @param {number} year
 * @param {{ signal?: AbortSignal, fetchImpl?: typeof fetch, onProgress?: (step: 'profile'|'activity') => void }} [options]
 * @returns {Promise<import('./wrapped.js').YearData>}
 */
export async function fetchYear(login, year, options = {}) {
  const { signal, fetchImpl = globalThis.fetch, onProgress = () => {} } = options;
  const context = { signal, fetchImpl };

  onProgress('profile');
  const user = await request(`/users/${login}`, context);
  if (user.type === 'Organization') {
    throw new GitHubError('organization', `${user.login} is an organization.`);
  }

  onProgress('activity');
  const [repos, commitSample, counts] = await Promise.all([
    fetchRepos(user.login, user.public_repos, context),
    fetchCommitSample(user.login, year, context),
    fetchCounts(user.login, year, context),
  ]);

  return {
    year,
    profile: {
      login: user.login,
      name: user.name || user.login,
      avatarUrl: user.avatar_url,
      url: user.html_url,
      followers: user.followers ?? 0,
    },
    repos,
    commitSample,
    counts,
  };
}

async function fetchRepos(login, publicRepos, context) {
  const pages = Math.max(1, Math.min(MAX_REPO_PAGES, Math.ceil(publicRepos / PER_PAGE)));
  const results = await Promise.all(
    range(pages).map((index) =>
      request(`/users/${login}/repos?type=owner&sort=pushed&per_page=${PER_PAGE}&page=${index + 1}`, context),
    ),
  );
  return results.flat().map((repo) => ({
    fullName: repo.full_name,
    description: repo.description ?? '',
    isFork: Boolean(repo.fork),
    stars: repo.stargazers_count ?? 0,
    language: repo.language ?? null,
    createdAt: repo.created_at ?? '',
    pushedAt: repo.pushed_at ?? '',
  }));
}

async function fetchCommitSample(login, year, context) {
  const query = encodeURIComponent(`author:${login} author-date:${year}-01-01..${year}-12-31`);
  const page = (number) =>
    request(`/search/commits?q=${query}&sort=author-date&order=desc&per_page=${PER_PAGE}&page=${number}`, context);

  let first;
  try {
    first = await page(1);
  } catch (error) {
    if (error.kind === 'unsearchable') return { total: 0, complete: true, commits: [] };
    throw error;
  }

  const total = first.total_count;
  const pages = Math.max(1, Math.min(SAMPLE_PAGES, Math.ceil(total / PER_PAGE)));
  // Later pages are a bonus. If one fails (usually the search rate limit) the
  // sample is smaller but still valid, so the lookup carries on.
  const later = await Promise.allSettled(range(pages - 1).map((index) => page(index + 2)));
  const items = [first, ...later.filter((result) => result.status === 'fulfilled').map((result) => result.value)]
    .flatMap((result) => result.items);

  const seen = new Set();
  const commits = [];
  for (const item of items) {
    if (seen.has(item.sha)) continue;
    seen.add(item.sha);
    commits.push({
      date: item.commit.author.date,
      repo: item.repository.full_name,
      subject: item.commit.message.split('\n', 1)[0].slice(0, SUBJECT_LIMIT),
    });
  }
  return { total, complete: items.length >= total, commits };
}

async function fetchCounts(login, year, context) {
  const created = `created:${year}-01-01..${year}-12-31`;
  const [prs, issues] = await Promise.all([
    searchCount(`type:pr author:${login} ${created}`, context),
    searchCount(`type:issue author:${login} ${created}`, context),
  ]);
  return { prs, issues };
}

async function searchCount(query, context) {
  try {
    const result = await request(`/search/issues?q=${encodeURIComponent(query)}&per_page=1`, context);
    return result.total_count;
  } catch (error) {
    if (error.kind === 'unsearchable') return 0;
    throw error;
  }
}

async function request(path, { signal, fetchImpl }) {
  let response;
  try {
    response = await fetchImpl(`${API}${path}`, { headers: { Accept: 'application/vnd.github+json' }, signal });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new GitHubError('network', 'Could not reach GitHub.');
  }
  if (response.ok) return response.json();
  throw await errorFrom(response);
}

async function errorFrom(response) {
  const { status } = response;
  const body = await response.json().catch(() => ({}));
  const message = typeof body.message === 'string' ? body.message : '';

  if (status === 404) return new GitHubError('not-found', 'No such user.', { status });
  if (status === 422) return new GitHubError('unsearchable', message || 'GitHub could not run the search.', { status });

  const retryAfter = Number(response.headers.get('retry-after'));
  const reset = Number(response.headers.get('x-ratelimit-reset'));
  const exhausted = response.headers.get('x-ratelimit-remaining') === '0';
  if (status === 429 || (status === 403 && (exhausted || retryAfter > 0 || /rate limit/i.test(message)))) {
    const resetAt = retryAfter > 0 ? Date.now() + retryAfter * 1000 : reset > 0 ? reset * 1000 : null;
    return new GitHubError('rate-limit', 'GitHub rate limit reached.', { resetAt, status });
  }
  return new GitHubError('unknown', message || `GitHub answered with status ${status}.`, { status });
}

const range = (length) => Array.from({ length: Math.max(0, length) }, (_, index) => index);
