# Orca status

- **Status page** for clients and sales: https://orcaocean.github.io/orca-status/

## Branches

- `main` holds the source and is changed through pull requests. Nothing writes to it automatically.
- `pages` is what GitHub Pages serves (Settings → Pages → branch `pages`, folder `/`). Only the `Publish status page` workflow writes to it, so don't edit it by hand: the next run replaces everything except `data/history.json`.

## How it works

The page is made of static files with no build step and no dependencies.

- **Live status.** The visitor's browser requests `version.json` from each production service every minute. A service that answers is operational.
- **Publishing.** The `Publish status page` workflow runs on every push to `main` and every 10 minutes. It copies `docs/` to the `pages` branch and keeps the `data/history.json` already there.
- **History.** On each run the workflow also runs `scripts/collect.mjs`, which makes the same requests and records the result in `data/history.json` on `pages`: passed and failed checks per day for the last 90 days. A check only fails after three attempts.
- **Updates.** When the collector sees a new version on production, it adds the time to `releases` in the same file. `scripts/history.seed.json` is the starting point used when `pages` has no history yet; its dates come from the `release-*` tags of the `orca` repository.
- **Supported browsers.** The minimum versions come from production's `version.json`, so they change with each release. The collector stores when each of those versions came out in `browserReleases`, looked up once per version in [MDN's browser data](https://github.com/mdn/browser-compat-data/tree/main/browsers). Brave uses Chrome's dates, since it follows Chromium's version numbers.
- **Blocked networks.** The collector also stores the result of its latest check in `lastCheck`. When a visitor's browser can't reach a service that this check reached within the last 30 minutes, the page says their network is probably blocking it, rather than reporting Orca as down.

The services and their addresses are listed once, in `docs/lib.js`.

## Scheduled maintenance

Announce maintenance by adding a window to `docs/maintenance.json` in a pull request. It shows on the page within a minute of merging, and the `Check maintenance schedule` workflow rejects a window it can't read.

```json
[
  {
    "start": "2026-12-10T18:00:00Z",
    "end": "2026-12-10T20:00:00Z",
    "services": ["api"],
    "description": "We're moving the database to a faster server. You can open Orca, but you can't sign in or save changes."
  }
]
```

- `start` and `end` are in UTC and end in `Z` (Swiss time is UTC+1 in winter, UTC+2 in summer). Visitors see them in their own time zone.
- `services` takes the ids from `docs/lib.js` (`app`, `api`). Leave it out when all of Orca is affected.
- Before `start` the page lists the window as upcoming. Between `start` and `end`, a service in the window that doesn't respond shows as under maintenance instead of not responding, and the collector records those checks separately, so they don't count as a disruption or against uptime. The window disappears after `end`.
- If the work runs late, push a later `end`. Remove old windows whenever convenient; ended ones are ignored.

## Working on it

Apart from the Orca apps themselves, the services only let `https://orcaocean.github.io` read `version.json`, so the live checks fail when the pages are opened from `localhost` or from a file. The collector has no such limit:

```bash
cp scripts/history.seed.json /tmp/history.json
node scripts/collect.mjs /tmp/history.json
```

`npm test` runs the unit tests in `test/` with Node's built-in test runner. They also run on every pull request.

Moving the pages to another address (for example `status.withorca.com`) needs that origin added to the `version.json` CORS rules in the `orca` repository.
