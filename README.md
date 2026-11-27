# Deadlock Build Maker

Deadlock Build Maker is a calculator for Valve's game Deadlock. Pick a hero, set boons, spirit and items, and it shows
the damage numbers that follow from those choices: weapon DPS and sustained DPS, ability damage, melee, resistances and
shred, with a breakdown of every step. The game data comes from [The Deadlock Wiki](https://deadlock.wiki) and is stored
as static JSON, so the finished site runs entirely in the browser and needs no server. Builds are shared as links whose
state lives in the URL hash.

This is an unofficial fan project. It is not affiliated with, endorsed by or sponsored by Valve.

## Quick start

Requirements: Node.js 22 or newer, and pnpm (the version is pinned in `package.json`).

```bash
pnpm install
pnpm dev
```

Open http://localhost:5173.

## Project layout

- `packages/schema`: shared zod schemas and TypeScript types for the dataset, builds, reports and share URLs.
- `packages/ingest`: fetches the wiki's data pages and writes `data/dataset.json`, the images and the reports.
- `packages/engine`: the damage calculator. It is pure TypeScript with no UI code.
- `apps/web`: the React and Vite site. `pnpm build` writes the static site to `apps/web/dist/`.
- `data/`: generated game data (`dataset.json`, `images.json`, ingest and cross-check reports) and its licence.
- `docs/`: mechanics with wiki citations, assumptions, the Netlify deploy guide and the specs for each package.

## Updating after a game patch

**Easiest: run it on GitHub.** Go to the repo's **Actions** tab, choose **Ingest wiki data**, then **Run workflow**. GitHub's
servers run `pnpm ingest`, which downloads fresh data and images. Then they run every check and build the site. Only if all of
that passes do they commit the new data, which makes Netlify redeploy. A failed run changes nothing; the run's
"ingest-reports" artifact explains why. A network that blocks the wiki doesn't matter for this route.

**Or locally:**

1. Re-ingest the data:
   ```bash
   pnpm ingest
   ```
2. Check the output and run the release gate:
   ```bash
   pnpm release
   ```
   `pnpm release` runs every typecheck and test, then builds `apps/web/dist/`. Run it before you deploy.
3. Deploy the new `apps/web/dist` folder (see [Deploying](#deploying-netlify-drop)).

`pnpm ingest` checks the data as it goes and fails loudly rather than writing bad data:

- It validates every wiki page against the expected shape and the shared schema. A renamed or missing field stops the run.
- It checks that every reference between heroes, abilities and items resolves.
- It detects Cloudflare challenges and HTML responses where JSON was expected, and it stops instead of trying to get past them.
- It cross-checks damage values against the community API (deadlock-api) and fails on real mismatches.
- It warns when the data mixes builds, and when a wiki page that the mechanics docs cite has changed since it was last read.

Nothing is half-written. The output is written to temporary files, validated, and only then renamed into place. A failed run
exits with code 1 and leaves the previous data untouched. The full rules are in [docs/specs/ingest.md](docs/specs/ingest.md).

Flags, all optional:

- `--offline`: use only the local cache, with no network requests. The run fails if a page is not cached.
- `--no-crosscheck`: skip the deadlock-api comparison. The report records that it was skipped.
- `--no-images`: keep the existing images and image manifest, and resolve nothing new.
- `--force`: ignore the cache and re-download everything (still rate-limited).

## Corporate networks

If `pnpm ingest` fails with **"TLS verification failed"**, your network is probably intercepting HTTPS. Security
appliances often re-sign connections to websites, and Node then rejects the certificate. Either:

- run `pnpm ingest` from another network (a home connection or a phone hotspot usually works), or
- point Node at your organisation's root certificate:
  ```bash
  NODE_EXTRA_CA_CERTS=/path/to/your-org-root-ca.pem pnpm ingest
  ```
  Ask your IT team for the root CA file.

Never disable TLS verification (for example with `NODE_TLS_REJECT_UNAUTHORIZED=0`). That removes the protection that
stops the data from being tampered with in transit.

## Deploying (Netlify Drop)

The site is static. You build it on your machine and drag the result onto Netlify. Netlify needs no build settings, no
git connection, no environment variables and no CLI. The steps below are condensed from [docs/deploy.md](docs/deploy.md).

**First deploy**

1. Build the site:
   ```bash
   pnpm install
   pnpm release
   ```
   This writes the static site to `apps/web/dist/`.
2. Open https://app.netlify.com/drop in your browser.
3. Drag the **`apps/web/dist`** folder itself (not its contents, and not the repo root) onto the page.
4. Netlify gives you a random URL such as `https://cheerful-otter-1234.netlify.app`.
5. **Sign in or sign up and claim the site.** A drop made without an account is temporary and is deleted after about an hour.
6. Optional: rename it under **Site configuration → Change site name**.

**Updating an existing site**

1. Build again with `pnpm release` (after `pnpm ingest` if the game patched).
2. In Netlify, open your site and go to the **Deploys** tab.
3. Drag the new **`apps/web/dist`** folder onto the drop zone at the bottom of that page.

The same URL updates in place, and old share links keep working. Do not use app.netlify.com/drop for updates, because
that creates a separate site.

Before you drag, check that `pnpm preview` shows the site working at http://localhost:4173.

## How the numbers are calculated

Every formula cites the wiki page it comes from. The citations and the pinned wiki revisions are in
[docs/mechanics.md](docs/mechanics.md). Where the wiki is unclear or silent, the calculator makes an explicit,
documented assumption, listed in [docs/assumptions.md](docs/assumptions.md).

A number carries an **approximate** badge when it depends on one of those assumptions, or when it comes from an ability or
item whose damage was classified automatically rather than checked by hand. The badge means the number is a best estimate.
Click "approximate numbers explained" in the footer to see which assumptions apply.

## Licences

- **Code:** MIT, see [LICENSE](LICENSE).
- **Data:** the files in `data/` are derived from [The Deadlock Wiki](https://deadlock.wiki) and are licensed under
  [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). See [data/LICENSE](data/LICENSE). You must credit
  the wiki, share any adaptations under the same licence, and use the data for non-commercial purposes only.
- **Images:** downloaded from the wiki, they depict Deadlock game assets, © Valve Corporation. The wiki's file pages
  state no separate licence for them, so they are not covered by the MIT or CC licences above. They're shown here,
  credited, in a non-commercial fan project.

This project is unofficial and is not affiliated with or endorsed by Valve Corporation. Deadlock and all related names,
images and assets are the property of Valve.
