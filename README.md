# SCOFF Football Stats

A small static website where players pick their name and see personal stats, achievements, best teammates and nemeses, and their match history. The data comes from the SCOFF Google Sheet.

## How it works

- `scripts/build-data.mjs` downloads the match-report and attendance tabs for each season as CSV. It then computes stats and achievements and writes `public/data.json`.
- `public/` is a plain HTML/JS/CSS site that reads `data.json`. It has no framework and no dependencies.
- `.github/workflows/deploy.yml` rebuilds the data every hour and deploys the site to GitHub Pages.

Stats come only from the **match-report** and **attendance** tabs. The derived tabs (Player Wins, Controversy, etc.) aren't used.

## Run locally

Requires Node 18+.

```sh
npm run dev   # fetch data, then serve on http://localhost:8080
```

## Deploy (free) on GitHub Pages

1. Create a GitHub repo and push this folder to its `main` branch.
2. In the repo, go to **Settings → Pages → Source** and select **GitHub Actions**.
3. The workflow then deploys on every push and refreshes the data hourly. To refresh immediately, run it by hand from the **Actions** tab.

## Maintaining it

- **New season:** add an entry to `SEASONS` in `scripts/config.mjs` with the match tab's and attendance tab's `gid`. The `gid` is the number after `#gid=` in the sheet URL.
- **Name spellings:** if a free-text field like MVGK or last goalscorer uses a different spelling from the attendance column (e.g. "David Pink" vs "David P"), add it to `ALIASES`. The build prints a warning for any name it can't match.
- **Achievements:** edit `scripts/achievements.mjs`. Each achievement is a single `test(stats)` function.
- **Requirements on the sheet:** it must stay viewable by anyone with the link. The build finds columns by their header names, so reordering columns is fine, but renaming a header will break it.

## Note on "login"

Players currently just pick their name, and the site remembers the choice on that device. The underlying sheet is public, so this doesn't hide anything. If you need real sign-in, add Firebase Auth or Cloudflare Access in front of the site (both free at this scale).
