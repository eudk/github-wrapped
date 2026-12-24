# GitHub Wrapped

Your year on GitHub as a set of cards. Type a username, get the numbers, the streaks and a picture to share.

![The result page for the built-in demo account](docs/wrapped.png)

It is a static web page: plain HTML, CSS and JavaScript modules. There is no build step, no dependency to install and no server of its own. The browser asks the GitHub API directly and draws the cards. It reads public data only, so there is no sign-in and no API key.

## Run it

You need Node 20 or newer.

```sh
git clone https://github.com/eudk/github-wrapped.git
cd github-wrapped
npm start
```

Open <http://localhost:5183>, type a username and press **Wrap it**.

`npm start` runs `serve.js`, a small static file server with no dependencies. Set `PORT` to use another port. Any other static server works as well, for example `python -m http.server`. Opening `index.html` straight from disk does not work, because browsers refuse to load JavaScript modules from `file://`.

To look around without spending API requests, open <http://localhost:5183/?demo=1>. It shows every card with made-up data.

![The start page](docs/landing.png)

## What you get

| Card | What it shows |
|------|---------------|
| Headline | Public commits for the year |
| Persona | A title picked from your habits, see [Personas](#personas) |
| Four tiles | Pull requests and issues you opened, new repositories, followers |
| Calendar | One square per day, with longest streak, busiest day and active days |
| Month by month | A bar per month, the best one called out |
| Top language | The language most of your commits went into, with the split below it |
| Rhythm | Commits per weekday and per hour of the day |
| Top repositories | The five repositories that got the most commits |
| Commit catchphrase | The word that appears in the most commit subjects |
| Stars | Stars on the repositories you own, and the most starred one |
| Share card | A 1080 x 1350 PNG with the headline numbers, made in the browser |

A result has a link you can send: `?user=eudk&year=2025`. In January the year defaults to the one that just ended.

## What it reads

Every request goes to the public GitHub API without authentication.

| Data | Request | Count |
|------|---------|-------|
| Profile | `GET /users/NAME` | 1 |
| Repositories you own | `GET /users/NAME/repos`, up to 300 | 1 to 3 |
| Commits of the year | Commit search, newest first, up to 300 | 1 to 3 |
| Pull requests and issues | Two issue-search counts | 2 |

That is 5 to 9 requests per lookup. GitHub allows 60 anonymous requests an hour and 10 searches a minute per IP address, and a lookup uses 3 to 5 searches. When the limit is reached the page says when it resets. A result is kept for 15 minutes in the tab, so going back or reloading does not spend the limit twice.

## How the numbers are made

**Commits.** The count comes from GitHub's commit search (`author:NAME author-date:YEAR`). That search covers the default branch of public repositories.

**Hours.** GitHub's commit search returns each commit time with the author's UTC offset, so the hour is the one the author saw on the clock, not the hour where you happen to be reading.

**Calendar, streak, months, weekdays.** These are rebuilt from the commits the lookup fetched. If those do not reach back to January, older days are drawn as dashed "no data" squares and are left out of every total.

**Languages.** Each commit counts for the primary language of the repository it landed in, when that repository is one you own. Commits to repositories without a detected language, or to repositories you do not own, are left out of the split, and the card then says how many commits it is based on. If no commit can be matched at all, each repository you pushed to during the year counts once.

**Commit catchphrase.** Commit subjects are split into words, merges and filler words are dropped, and a word counts once per commit.

### Personas

The first rule that matches wins.

| Persona | Picked when |
|---------|-------------|
| The Quiet One | Nothing on the calendar and no commits |
| The Streak Machine | A streak of 30 days or more |
| The Marathoner | Active on 200 days or more |
| The Night Owl | 35% or more of fetched commits between 22:00 and 05:00 |
| The Early Bird | 35% or more of fetched commits between 05:00 and 09:00 |
| The Weekend Warrior | 40% or more of the year's commits on Saturdays and Sundays |
| The Sprinter | One month holds 45% or more of the year's commits |
| The *Language* Loyalist | 80% or more of all fetched commits in one language, and at least 50 commits in the year |
| The Polyglot | Five languages with 8% or more each |
| The Serial Starter | 10 or more new repositories |
| The PR Machine | 100 or more pull requests |
| The Machine | 1,000 or more commits |
| The Steady Hand | 150 or more commits |
| The Tinkerer | Everything else |

The hour rules need at least 20 fetched commits. The weekend and month rules only apply when the calendar covers the whole year.

## Privacy

- There is no backend, no analytics, no third-party script and no web font.
- Nothing is asked of you: no sign-in, no token, no cookie.
- A Content Security Policy in `index.html` limits the page to its own files, avatars from `avatars.githubusercontent.com` and requests to `api.github.com`.
- The only thing stored is the 15 minute result cache in the tab's `sessionStorage`. Closing the tab clears it.
- The share card carries the headline numbers, the name and the avatar.

## Limitations

- Only public activity is visible. Work in private repositories is not counted, so the numbers are lower than the contribution count on a profile that includes private work.
- An account with more than 300 commits in the year gets a calendar, rhythm, language split and repository list that cover its most recent 300 commits. The cards say so when that happens. The commit total in the headline still covers the whole year.
- A commit that exists in several public repositories, such as mirrors and forks, can be counted more than once. For accounts whose commits are widely copied the commit count is too high.
- GitHub's search can return an incomplete count when a query takes too long on its side.
- Languages are the primary language of each repository. A commit that only touches a README in a Rust repository still counts as Rust.
- The star count is the current total on up to 300 public, non-fork repositories you own. It is not the number of stars gained during the year.
- Organization accounts are not supported.
- The cards and the share picture use the system's own heavy font (Segoe UI on Windows, San Francisco on macOS), so they look a little different per platform.
- This project is not affiliated with GitHub.

## Project layout

| File | Role |
|------|------|
| `index.html` | Markup for the start page, the result container and the share dialog |
| `styles.css` | All styling |
| `src/main.js` | Form, URL handling, result cache, share dialog |
| `src/github.js` | Every request to the GitHub API, and error handling |
| `src/wrapped.js` | Pure functions that turn fetched data into the model the cards show |
| `src/render.js` | Builds the cards from the model |
| `src/sharecard.js` | Draws the share picture on a canvas |
| `src/demo.js` | Made-up data for the demo page |
| `src/format.js`, `src/languages.js` | Number and date formatting, language colours |
| `serve.js` | Local static server |
| `test/` | Tests for the data layer and the stats |

## Tests

```sh
npm test
```

23 tests run under Node's built-in test runner with no dependencies. They cover username parsing, the mapping of API responses, error handling, rate-limit fallbacks and every statistic. The API tests use a stand-in for `fetch`, so they make no network requests. CI runs the same command on every push to `main`.

## Deploying

Copy `index.html`, `styles.css` and `src/` to any static host. There is nothing to configure. GitHub Pages serves the repository as it is, though on the Free plan Pages requires a public repository.

## License

MIT. See [LICENSE](LICENSE).
