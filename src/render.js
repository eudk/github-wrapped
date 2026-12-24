// Turns the model from wrapped.js into cards. All text goes in as text nodes
// and all dynamic styling through CSS custom properties, so nothing that came
// from the API is ever parsed as HTML.

import {
  MONTHS, MONTHS_LONG, WEEKDAYS, WEEKDAYS_LONG,
  formatCompact, formatDay, formatHour, formatNumber, formatPercent, plural,
} from './format.js';

const SVG = 'http://www.w3.org/2000/svg';
const COUNT_MS = 900;

/** Target value and formatter for every number that counts up on reveal. */
const counters = new WeakMap();

/**
 * @param {HTMLElement} root
 * @param {ReturnType<typeof import('./wrapped.js').buildWrapped>} model
 * @param {{ demo?: boolean, onBack: () => void, onShare: () => void }} options
 */
export function renderWrapped(root, model, { demo = false, onBack, onShare }) {
  const parts = [
    toolbar(demo, onBack, onShare),
    row('row--lead', heroCard(model), personaCard(model)),
    row('row--tiles', ...tileCards(model)),
    row('', calendarCard(model)),
    row('', monthsCard(model), languagesCard(model)),
    row('', rhythmCard(model), reposCard(model)),
    row('', wordsCard(model), starsCard(model), shareCard(onShare)),
    footnote(model),
  ];
  root.replaceChildren(...parts.filter(Boolean));
  reveal(root);
}

function toolbar(demo, onBack, onShare) {
  return h('div', { class: 'toolbar' },
    h('button', { class: 'button button--ghost', type: 'button', onclick: onBack }, 'New search'),
    h('span', { class: 'badge' }, demo ? 'Demo data' : 'Public data'),
    h('button', { class: 'button', type: 'button', onclick: onShare }, 'Share card'),
  );
}

function heroCard(model) {
  const { user, year, headline } = model;
  return card('violet', 'hero',
    h('div', { class: 'hero__who' },
      user.avatarUrl && h('img', { class: 'hero__avatar', src: user.avatarUrl, alt: '', width: 88, height: 88 }),
      h('div', { class: 'hero__names' },
        h('p', { class: 'eyebrow' }, `${year} Wrapped`),
        h('h1', { class: 'hero__name' }, user.name),
        h('p', { class: 'hero__login' }, `@${user.login}`),
      ),
    ),
    h('p', { class: 'hero__number', style: fit(formatNumber(headline.value)) }, counter(headline.value, formatNumber)),
    h('p', { class: 'hero__label' }, headline.label),
    h('p', { class: 'hero__note' }, 'Counted on the default branch of public repositories.'),
  );
}

function personaCard({ persona }) {
  return card('lime', 'persona',
    h('p', { class: 'eyebrow' }, 'Your coding persona'),
    h('h2', { class: 'persona__title' }, persona.title),
    h('p', { class: 'persona__blurb' }, persona.blurb),
  );
}

function tileCards({ totals }) {
  const tiles = [
    ['Pull requests', totals.prs],
    ['Issues', totals.issues],
    ['New repos', totals.newRepos],
    ['Followers', totals.followers],
  ];
  const tones = ['pink', 'cyan', 'yellow', 'lime'];
  return tiles.map(([label, value], index) =>
    card('dark', `tile tile--${tones[index]}`,
      h('p', { class: 'tile__value', style: fit(formatCompact(value)) }, counter(value, formatCompact)),
      h('p', { class: 'tile__label' }, label),
    ),
  );
}

function calendarCard(model) {
  const { calendar, streak, busiestDay, activeDays, year, sample } = model;
  if (calendar.days.length === 0) return null;
  const known = calendar.days.filter((day) => day.count != null).length;

  let sub = `${formatNumber(calendar.total)} ${plural(calendar.total, 'commit')}, one square per day.`;
  if (calendar.coverageStart) {
    sub = `A lookup reads your latest ${formatNumber(sample.size)} commits, and those reach back to ${formatDay(calendar.coverageStart)}. Earlier days are drawn as dashed squares.`;
  }

  let streakDetail = '';
  if (streak.length > 1) streakDetail = `${formatDay(streak.start)} to ${formatDay(streak.end)}`;
  else if (streak.length === 1) streakDetail = formatDay(streak.start);

  return card('dark', 'calendar',
    h('p', { class: 'eyebrow' }, calendar.coverageStart ? `Since ${formatDay(calendar.coverageStart)}` : 'The whole year'),
    h('h2', {}, `Every day of ${year}`),
    h('p', { class: 'card__sub' }, sub),
    h('div', { class: 'calendar__scroll' }, heatmap(calendar, year)),
    h('dl', { class: 'facts' },
      fact('Longest streak', streak.length ? `${streak.length} ${plural(streak.length, 'day')}` : 'None yet', streakDetail),
      fact('Busiest day', busiestDay ? formatDay(busiestDay.date) : 'None yet',
        busiestDay ? `${formatNumber(busiestDay.count)} ${plural(busiestDay.count, 'commit')}` : ''),
      fact('Active days', formatNumber(activeDays), `out of ${formatNumber(known)}`),
    ),
  );
}

function fact(label, value, detail) {
  return h('div', { class: 'fact' },
    h('dt', {}, label),
    h('dd', {}, h('strong', {}, value), detail && h('span', {}, detail)),
  );
}

// One column per week, Monday on top. Days after today are drawn as outlines
// so the grid keeps the shape of a full year.
function heatmap(calendar, year) {
  const cell = 12;
  const step = cell + 3;
  const left = 30;
  const top = 20;
  const { days } = calendar;
  const daysInYear = dayIndex(`${year}-12-31`) + 1;
  const offset = mondayFirst(`${year}-01-01`);
  const weeks = Math.ceil((offset + daysInYear) / 7);
  const thresholds = quartiles(days.map((day) => day.count).filter((count) => count > 0));

  const svg = s('svg', {
    class: 'heatmap',
    viewBox: `0 0 ${left + weeks * step} ${top + 7 * step}`,
    role: 'img',
    'aria-label': `Calendar of ${year}: ${formatNumber(calendar.total)} ${plural(calendar.total, 'commit')}.`,
  });

  MONTHS.forEach((name, month) => {
    const column = Math.floor((offset + dayIndex(`${year}-${pad(month + 1)}-01`)) / 7);
    svg.append(s('text', { class: 'heatmap__label', x: left + column * step, y: 11 }, name));
  });
  [0, 2, 4].forEach((weekday) => {
    svg.append(s('text', { class: 'heatmap__label', x: 0, y: top + weekday * step + 10 }, WEEKDAYS[weekday]));
  });

  for (let index = 0; index < daysInYear; index += 1) {
    const day = days[index];
    const position = {
      x: left + Math.floor((offset + index) / 7) * step,
      y: top + ((offset + index) % 7) * step,
      width: cell,
      height: cell,
      rx: 3,
    };
    if (!day) {
      svg.append(s('rect', { ...position, class: 'heat heat--future' }));
    } else if (day.count == null) {
      svg.append(s('rect', { ...position, class: 'heat heat--unknown' }, s('title', {}, `${formatDay(day.date)}: no data`)));
    } else {
      const level = day.count > 0 ? 1 + thresholds.filter((limit) => day.count > limit).length : 0;
      svg.append(
        s('rect', { ...position, class: `heat heat--${level}` },
          s('title', {}, `${formatDay(day.date)}: ${formatNumber(day.count)} ${plural(day.count, 'commit')}`)),
      );
    }
  }
  return svg;
}

function monthsCard(model) {
  const { months, peakMonth, calendar } = model;
  const max = Math.max(1, ...months.map((value) => value ?? 0));
  const peakName = peakMonth === null ? '' : MONTHS_LONG[peakMonth];
  // With only a month or two in reach there is no "best month" to call.
  const partial = calendar.coverageStart !== null;
  if (partial && months.filter((value) => value !== null).length < 3) return null;

  let sub = 'No commits on the calendar yet.';
  if (peakMonth !== null) {
    sub = `${formatNumber(months[peakMonth])} ${plural(months[peakMonth], 'commit')} in ${peakName} alone.`;
    if (partial) sub += ' The dashed months are further back than a lookup can see.';
  }

  return card('orange', 'months',
    h('p', { class: 'eyebrow' }, 'Month by month'),
    h('h2', {}, peakMonth === null ? 'A quiet year' : `${peakName} was your month`),
    h('p', { class: 'card__sub' }, sub),
    h('ol', { class: 'bars' }, months.map((value, month) => {
      const state = value === null ? ' is-unknown' : month === peakMonth ? ' is-peak' : '';
      const spoken = value === null ? 'no data' : `${formatNumber(value)} ${plural(value, 'commit')}`;
      return h('li', { class: `bars__item${state}`, style: { '--size': value === null ? 0 : value / max } },
        h('span', { class: 'bars__track', 'aria-hidden': 'true' },
          month === peakMonth && h('span', { class: 'bars__value' }, formatCompact(value)),
          h('span', { class: 'bars__bar' }),
        ),
        h('span', { class: 'bars__label', 'aria-hidden': 'true' },
          MONTHS[month][0], h('span', { class: 'bars__rest' }, MONTHS[month].slice(1))),
        h('span', { class: 'sr-only' }, `${MONTHS_LONG[month]}: ${spoken}`),
      );
    })),
  );
}

function languagesCard({ languages, sample }) {
  if (languages.items.length === 0) return null;
  const [top] = languages.items;
  let basis = 'of your commits';
  if (languages.basis === 'repos') {
    basis = 'of the repositories you pushed to';
  } else if (languages.matched < sample.size) {
    basis = `of the ${formatNumber(languages.matched)} ${plural(languages.matched, 'commit')} in repositories with a detected language`;
  }
  return card('paper', 'languages',
    h('p', { class: 'eyebrow' }, 'Top language'),
    h('h2', { class: 'languages__top', style: fit(top.name) }, top.name),
    h('p', { class: 'card__sub' }, `${formatPercent(top.share)} ${basis}.`),
    h('div', { class: 'stack', 'aria-hidden': 'true' },
      languages.items.map((item) => h('span', { style: { '--share': item.share, '--color': item.color } }))),
    h('ul', { class: 'legend' }, languages.items.map((item) =>
      h('li', {},
        h('span', { class: 'legend__dot', style: { '--color': item.color } }),
        h('span', { class: 'legend__name' }, item.name),
        h('span', { class: 'legend__share' }, formatPercent(item.share)),
      ))),
  );
}

function rhythmCard(model) {
  const { weekdays, peakWeekday, hours, peakHour, sample, calendar } = model;
  if (peakWeekday === null) return null;
  const weekMax = Math.max(...weekdays);
  const hourMax = Math.max(...hours);
  const lately = calendar.coverageStart === null ? '' : 'Lately, ';

  return card('cyan', 'rhythm',
    h('p', { class: 'eyebrow' }, 'Your rhythm'),
    h('h2', {}, `${lately}${WEEKDAYS_LONG[peakWeekday]}s are your day`),
    h('p', { class: 'card__sub' }, peakHour === null
      ? `${formatNumber(weekdays[peakWeekday])} ${plural(weekdays[peakWeekday], 'commit')} on ${WEEKDAYS_LONG[peakWeekday]}s.`
      : `And ${formatHour(peakHour)} is your hour.`),
    h('ol', { class: 'week' }, weekdays.map((value, weekday) =>
      h('li', { class: weekday === peakWeekday ? 'is-peak' : null, style: { '--size': value / weekMax } },
        h('span', { class: 'week__label' }, WEEKDAYS[weekday]),
        h('span', { class: 'week__track', 'aria-hidden': 'true' }, h('span', { class: 'week__bar' })),
        h('span', { class: 'week__value' }, formatCompact(value)),
      ))),
    hourMax > 0 && h('div', { class: 'clock' },
      h('p', { class: 'clock__title' }, sample.complete
        ? 'Commits by hour of day'
        : `Commits by hour of day, from your latest ${formatNumber(sample.size)}`),
      h('ol', { class: 'clock__cells' }, hours.map((value, hour) =>
        h('li', { class: hour === peakHour ? 'is-peak' : null, style: { '--heat': value / hourMax } },
          h('span', { class: 'sr-only' }, `${formatHour(hour)}: ${formatNumber(value)} ${plural(value, 'commit')}`)))),
      h('p', { class: 'clock__axis', 'aria-hidden': 'true' },
        ['00:00', '06:00', '12:00', '18:00', '23:00'].map((label) => h('span', {}, label))),
    ),
  );
}

function reposCard({ topRepos, sample }) {
  if (topRepos.length === 0) return null;
  return card('dark', 'repos',
    h('p', { class: 'eyebrow' }, 'Top repositories'),
    h('h2', {}, 'Where the commits went'),
    !sample.complete && h('p', { class: 'card__sub' }, `Counted in your latest ${formatNumber(sample.size)} commits.`),
    h('ol', { class: 'repos__list' }, topRepos.map((repo, index) => {
      const [owner, name] = repo.fullName.split('/');
      const title = [h('span', { class: 'repos__owner' }, `${owner}/`), name];
      const meta = [repo.language, repo.stars ? `${formatCompact(repo.stars)} ${plural(repo.stars, 'star')}` : null]
        .filter(Boolean)
        .join(' · ');
      return h('li', {},
        h('span', { class: 'repos__rank', 'aria-hidden': 'true' }, index + 1),
        h('div', { class: 'repos__body' },
          repo.url
            ? h('a', { class: 'repos__name', href: repo.url, target: '_blank', rel: 'noopener noreferrer' }, title)
            : h('span', { class: 'repos__name' }, title),
          meta && h('span', { class: 'repos__meta' }, meta),
        ),
        h('span', { class: 'repos__count' },
          h('strong', {}, formatCompact(repo.commits)), ` ${plural(repo.commits, 'commit')}`),
      );
    })),
  );
}

function wordsCard({ words, sample }) {
  if (words.length === 0) return null;
  const [top, ...rest] = words;
  const quoted = `\u201c${top.word}\u201d`;
  return card('yellow', 'words',
    h('p', { class: 'eyebrow' }, 'Commit catchphrase'),
    h('h2', { class: 'words__top', style: fit(quoted) }, quoted),
    h('p', { class: 'card__sub' },
      `In ${formatNumber(top.count)} of your ${sample.complete ? '' : 'latest '}${formatNumber(sample.size)} commit messages.`),
    rest.length > 0 && h('ul', { class: 'chips' },
      rest.map((entry) => h('li', {}, `${entry.word} \u00d7 ${formatNumber(entry.count)}`))),
  );
}

function starsCard({ totals, mostStarred }) {
  return card('pink', 'stars',
    h('p', { class: 'eyebrow' }, 'Stars on your repositories'),
    h('p', { class: 'stars__value', style: fit(formatCompact(totals.stars)) }, counter(totals.stars, formatCompact)),
    h('p', { class: 'card__sub' }, mostStarred
      ? ['Most starred: ', h('strong', {}, mostStarred.name), ` with ${formatCompact(mostStarred.stars)}.`]
      : 'No stars yet. Early days.'),
  );
}

function shareCard(onShare) {
  return card('dark', 'cta',
    h('p', { class: 'eyebrow' }, 'Take it with you'),
    h('h2', {}, 'Get your share card'),
    h('p', { class: 'card__sub' }, 'One picture with your headline numbers, ready to post.'),
    h('button', { class: 'button', type: 'button', onclick: onShare }, 'Make my card'),
  );
}

function footnote({ sample }) {
  const lines = ['Public data only: commits on the default branch of public repositories, plus the pull requests and issues you opened.'];
  if (sample.size > 0 && !sample.complete) {
    lines.push(`The calendar, hours, commit words, languages and top repositories come from your latest ${formatNumber(sample.size)} commits of the year.`);
  }
  return h('p', { class: 'footnote' }, lines.join(' '));
}

function row(className, ...cards) {
  const present = cards.filter(Boolean);
  if (present.length === 0) return null;
  present.forEach((element, index) => element.style.setProperty('--i', String(index)));
  return h('div', { class: `row ${className}`.trim() }, present);
}

function card(tone, className, ...children) {
  return h('article', { class: `card card--${tone} ${className}` }, ...children);
}

// Tells the stylesheet how many characters a big headline holds, so it can
// shrink the type until the text fits its card on one line.
const fit = (text) => ({ '--chars': [...String(text)].length });

function counter(value, format) {
  const node = h('span', { class: 'count' }, format(value));
  counters.set(node, { value, format });
  return node;
}

// Cards fade up as they scroll into view and their numbers count up once.
// Skipped when the user asked for less motion or the tab is in the background,
// where animation frames do not run and the numbers would sit at zero.
function reveal(root) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden;
  if (still || !('IntersectionObserver' in window)) return;
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-in');
      entry.target.querySelectorAll('.count').forEach(countUp);
      observer.unobserve(entry.target);
    }
  }, { threshold: 0.12 });
  for (const element of root.querySelectorAll('.card')) {
    element.classList.add('will-reveal');
    observer.observe(element);
  }
}

function countUp(node) {
  const { value, format } = counters.get(node);
  const delay = Number(node.closest('.card').style.getPropertyValue('--i')) * 80;
  const start = performance.now() + delay;
  const tick = (now) => {
    const progress = Math.min(1, Math.max(0, (now - start) / COUNT_MS));
    node.textContent = format(Math.round(value * (1 - (1 - progress) ** 3)));
    if (progress < 1) requestAnimationFrame(tick);
  };
  node.textContent = format(0);
  requestAnimationFrame(tick);
}

function quartiles(values) {
  if (values.length === 0) return [];
  const sorted = [...values].sort((a, b) => a - b);
  return [0.25, 0.5, 0.75].map((point) => sorted[Math.floor(point * (sorted.length - 1))]);
}

function dayIndex(date) {
  const [year, month, day] = date.split('-').map(Number);
  return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86_400_000);
}

function mondayFirst(date) {
  const [year, month, day] = date.split('-').map(Number);
  return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
}

const pad = (value) => String(value).padStart(2, '0');

function h(tag, props, ...children) {
  return build(document.createElement(tag), props, children);
}

function s(tag, props, ...children) {
  return build(document.createElementNS(SVG, tag), props, children);
}

function build(node, props, children) {
  for (const [name, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (name === 'style') {
      for (const [property, setting] of Object.entries(value)) node.style.setProperty(property, String(setting));
    } else if (name.startsWith('on')) {
      node.addEventListener(name.slice(2), value);
    } else {
      node.setAttribute(name, String(value));
    }
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false || child === '') continue;
    node.append(typeof child === 'number' ? String(child) : child);
  }
  return node;
}
