// Page wiring: the form, the URL, the result cache and the share dialog.

import { fetchYear, parseUsername } from './github.js';
import { buildWrapped } from './wrapped.js';
import { demoYear } from './demo.js';
import { renderWrapped } from './render.js';
import { drawShareCard } from './sharecard.js';
import { formatNumber } from './format.js';

const FIRST_YEAR = 2008;
const CACHE_KEY = 'github-wrapped:year:v2';
const CACHE_MS = 15 * 60 * 1000;
const BASE_TITLE = document.title;

const PROGRESS = {
  profile: (login) => `Looking up @${login}`,
  activity: () => 'Counting commits and reading the calendar',
};

const ui = {
  landing: document.getElementById('landing'),
  results: document.getElementById('results'),
  form: document.getElementById('lookup'),
  user: document.getElementById('user'),
  year: document.getElementById('year'),
  go: document.getElementById('go'),
  status: document.getElementById('status'),
  demoLink: document.getElementById('demo-link'),
  share: document.getElementById('share'),
  shareImage: document.getElementById('share-image'),
  shareDownload: document.getElementById('share-download'),
  shareCopy: document.getElementById('share-copy'),
  shareClose: document.getElementById('share-close'),
};

let lookup = null;

// In January people want the year that just ended, not eleven empty months.
function defaultYear(now = new Date()) {
  return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
}

function start() {
  const thisYear = new Date().getFullYear();
  for (let year = thisYear; year >= FIRST_YEAR; year -= 1) {
    ui.year.append(new Option(String(year), String(year)));
  }
  ui.year.value = String(defaultYear());

  ui.form.addEventListener('submit', onSubmit);
  ui.demoLink.addEventListener('click', (event) => {
    event.preventDefault();
    navigate('?demo=1');
  });
  ui.shareClose.addEventListener('click', () => ui.share.close());
  ui.shareCopy.addEventListener('click', copyLink);
  window.addEventListener('popstate', route);
  route();
}

function navigate(search) {
  history.pushState(null, '', search || location.pathname);
  route();
}

function route() {
  // Any lookup still in flight belongs to the page being left.
  lookup?.abort();
  setBusy(false);
  setStatus('', '');

  const params = new URLSearchParams(location.search);
  if (params.has('demo')) {
    showDemo();
    return;
  }
  const login = parseUsername(params.get('user'));
  if (!login) {
    showLanding();
    return;
  }
  const requested = Number(params.get('year'));
  const year = requested >= FIRST_YEAR && requested <= new Date().getFullYear() ? requested : defaultYear();
  ui.user.value = login;
  ui.year.value = String(year);
  load(login, year);
}

function onSubmit(event) {
  event.preventDefault();
  const login = parseUsername(ui.user.value);
  if (!login) {
    setStatus('error', 'That does not look like a GitHub username.');
    ui.user.focus();
    return;
  }
  navigate(`?user=${encodeURIComponent(login)}&year=${ui.year.value}`);
}

async function load(login, year) {
  const controller = new AbortController();
  lookup = controller;

  showLanding();
  setBusy(true);
  setStatus('busy', PROGRESS.profile(login));
  try {
    const data = readCache(login, year) ?? await fetchYear(login, year, {
      signal: controller.signal,
      onProgress: (step) => setStatus('busy', PROGRESS[step](login)),
    });
    if (controller.signal.aborted) return;
    writeCache(login, year, data);
    setStatus('', '');
    showResults(buildWrapped(data), { demo: false });
  } catch (error) {
    if (error?.name === 'AbortError') return;
    setStatus('error', explain(error, login));
  } finally {
    if (lookup === controller) setBusy(false);
  }
}

function showDemo() {
  showResults(buildWrapped(demoYear(defaultYear())), { demo: true });
}

function showResults(model, { demo }) {
  renderWrapped(ui.results, model, {
    demo,
    onBack: () => navigate(''),
    onShare: () => openShare(model),
  });
  ui.landing.hidden = true;
  ui.results.hidden = false;
  document.title = `@${model.user.login} · ${model.year} Wrapped`;
  window.scrollTo(0, 0);
}

function showLanding() {
  ui.results.hidden = true;
  ui.results.replaceChildren();
  ui.landing.hidden = false;
  document.title = BASE_TITLE;
}

async function openShare(model) {
  const canvas = await drawShareCard(model);
  const picture = canvas.toDataURL('image/png');
  ui.shareImage.src = picture;
  ui.shareImage.alt = `${model.year} Wrapped card for @${model.user.login}: ${formatNumber(model.headline.value)} ${model.headline.label}.`;
  ui.shareDownload.href = picture;
  ui.shareDownload.download = `github-wrapped-${model.user.login}-${model.year}.png`;
  ui.shareCopy.textContent = 'Copy link';
  if (!ui.share.open) ui.share.showModal();
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(location.href);
    ui.shareCopy.textContent = 'Link copied';
  } catch {
    ui.shareCopy.textContent = 'Copy failed';
  }
}

function explain(error, login) {
  switch (error?.kind) {
    case 'not-found':
      return `There is no GitHub user called @${login}.`;
    case 'organization':
      return `@${login} is an organization. Wrapped works on personal accounts.`;
    case 'network':
      return 'Could not reach GitHub. Check your connection and try again.';
    case 'rate-limit': {
      const when = error.resetAt
        ? ` It resets at ${new Date(error.resetAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
        : '';
      return `GitHub's rate limit is used up for now.${when}`;
    }
    default:
      return error?.message ? `GitHub said: ${error.message}` : 'Something went wrong. Try again.';
  }
}

function setStatus(kind, message) {
  ui.status.dataset.kind = kind;
  ui.status.textContent = message;
}

function setBusy(busy) {
  ui.go.disabled = busy;
  ui.go.textContent = busy ? 'Wrapping' : 'Wrap it';
}

// A short per-tab cache so going back, reloading or reopening a link does not
// spend the small rate limit twice. Storage can be blocked or full; a miss
// only costs a repeat request.
const cacheKey = (login, year) => `${CACHE_KEY}:${login.toLowerCase()}:${year}`;

function readCache(login, year) {
  try {
    const entry = JSON.parse(sessionStorage.getItem(cacheKey(login, year)) ?? 'null');
    return entry && Date.now() - entry.savedAt < CACHE_MS ? entry.data : null;
  } catch {
    return null;
  }
}

function writeCache(login, year, data) {
  try {
    sessionStorage.setItem(cacheKey(login, year), JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    // See above: nothing to do.
  }
}

start();
