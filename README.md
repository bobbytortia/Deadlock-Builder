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
- `packages/builds`: community builds. It reads deadlock-api builds and turns each one into five soul stages.
- `apps/web`: the React and Vite site. `pnpm build` writes the static site to `apps/web/dist/`.
- `data/`: generated game data (`dataset.json`, `images.json`, ingest and cross-check reports), the community builds
  snapshot (`builds.json`) and its licence.
- `docs/`: mechanics with wiki citations, assumptions, the Netlify deploy guide and the specs for each package.

## Updating after a game patch

Run the ingest from your own machine, on an ordinary internet connection. The wiki's Cloudflare protection blocks
cloud servers such as GitHub Actions (HTTP 403), and the ingest deliberately won't try to get around that.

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
exits with code 1 and leaves the previous data untouched (a failure in the optional builds step only warns). The full rules are in [docs/specs/ingest.md](docs/specs/ingest.md).

Flags, all optional:

- `--offline`: use only the local cache, with no network requests. The run fails if a page is not cached. It also skips the
  community builds step.
- `--no-crosscheck`: skip the deadlock-api comparison. The report records that it was skipped.
- `--no-images`: keep the existing images and image manifest, and resolve nothing new.
- `--force`: ignore the cache and re-download everything (still rate-limited).
- `--no-builds`: skip the community builds snapshot. A full ingest adds about 10 minutes for it because requests are
  rate-limited, so use this flag for a quick wiki-only refresh. If the builds step fails, the run only warns and keeps the
  previous `data/builds.json`; the wiki data was already written by then.
- `--builds-only`: refresh only `data/builds.json` from deadlock-api, leaving the wiki data untouched. It works even when
  the wiki is unreachable. A cold run takes about 10 minutes because requests are rate-limited.

## Community builds

The **Community builds** tab lists a hero's 10 most-played builds over the last 14 days (or since the last patch), with
matches and win rates. Each build shows its numbers at five stages by souls: Lane 3k, Early 9k, Mid 18k, Late 32k and
Full 48.6k. **Open** loads a stage into the calculator, where it shows the same numbers.

- **Source:** builds and win rates come live from [deadlock-api.com](https://deadlock-api.com), which collects the
  in-game build browser and match data. If the API is unreachable, the site uses `data/builds.json`, a snapshot made
  by `pnpm ingest --builds-only` and shipped with each release.
- **Stages are estimates of when items are bought,** not of damage (assumptions A18–A21). The damage numbers at each
  stage come from the same engine as the calculator.
- **Privacy:** authors' account ids are dropped on arrival and never stored or shown. Player-written names and
  descriptions are shown as plain text.


## Best build

The **Best build** tab finds the strongest item set for your hero. You pick:
- **Souls:** how many you have (Lane 3k, Early 9k, Mid 18k, Late 32k, Full 48.6k, or your own number). It starts at Full.
- **Measure:** *Fight T s* (total damage in a window of T seconds), *Sustained DPS incl. procs* (weapon + item procs,
  with reloads), or *Full combo damage*. Each of the last two is the name of the Build-tab card that shows the same number.
- **Min green items:** the fewest vitality items the build must contain (0 to 4).

It then searches the legal item sets (slots, souls, upgrade components) and scores each with the same engine as the
calculator. A **Step by step** list gives the whole buy order, from the lane phase to the full build: each purchase
with its net price, what it upgrades, and the souls spent so far.
- **"Proven best"** means the search checked everything and no legal build beats this one.
- **"Best found · not proven"** means time ran out first. "Within X%" says the best possible build could beat this one
  by at most X%; it is shown only when X is under 10.
- **Keep proving** adds search time (up to 2 minutes), starting from the best build so far.
- **Buy order and item cards:** the result shows what to buy at each stage, and each item card says when to buy it,
  what it does, the damage it adds and any thresholds it crosses. **Open in calculator** loads the build into the
  Build tab.

Assumptions (A121 to A123 in [docs/assumptions.md](docs/assumptions.md)):
- Damage assumes an ideal single-target rotation: everything is used as soon as it is ready, with no misses or gaps.
- Effective health (EHP) takes the bullet/spirit mix from the Best build tab's bullet-share slider (50/50 by default);
  the Build tab's EHP card always uses 50/50. Both ignore healing, lifesteal and shields.
- You get 9 item slots below 18,000 souls and 12 from 18,000.

## Lane

The **Lane** tab recommends items that win a particular lane. You pick:
- **Partner** and **one or two lane enemies.**
- **Souls:** 800 to 9,000 (3,000 by default).
- **Trade window:** 3 to 30 seconds (10 by default).
- **Match data:** games since the latest patch, or the last 14 days.

The trade: *out* is your side's damage (you and your partner) into each enemy as a share of its max health, averaged over
the enemies. *In* is both enemies' damage to you as a share of your max health. **Trade = out / in**, so above 1 your side wins
the trade. Debuffs cross between teammates, heavy melee is counted (1 per 10 s; 3 per 10 s for the melee-heavy heroes
Abrams, Billy, Calico and Yamato), and items that cut an enemy's weapon damage or fire rate are valued by how much of the
window they are up.

The result is a **Suggested buy** and a ranked table with Trade, Offence, Defence and Why columns. Each item also shows its
deadlock-api match win rate; items the maths cannot value but the data likes appear marked as data-only.

Under the suggested buy, the Lane tab shows its **Sustained DPS incl. procs** and **Full combo damage** against enemy 1's
stats. **Open in calculator** loads the suggested buy into the Build tab with enemy 1 as the target (its max health,
resists and crit reduction, at 100% current health), where those two cards show the same numbers; like the calculator,
they leave out enemy 1's cuts on you and your partner's debuffs. **Copy link** shares the build with the lane picks.

Match data and its limits:
- These are match win rates, not lane results: the share of games won by players who bought the item by 10:00 against
  that enemy in the same lane.
- Under 200 games shows "few games".
- There is no filter for your partner.

Assumptions (A125 to A133 in [docs/assumptions.md](docs/assumptions.md)):
- A125: both enemies hit only you, for the whole window. A126: heavy melee hits per 10 s. A127: debuff uptime.
- A128: healing, shields, crowd control, slows and movement are not counted. A129: your side splits its damage evenly.
- A130: a debuff both teammates own counts once. A131: Disarming Hex is a 100% weapon damage cut.
- A132: partner and enemies use default conditions; every hero in the trade is at 100% current health. A133: the tier search assumes unlocking or raising an ability never lowers the trade.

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

**Items.** Every item's own damage and conditional bonuses are modelled from its wiki page, with a hand-checked test.
That covers procs (Tesla Bullets, Mystic Shot), build-ups (Toxic Bullets), actives (Alchemical Fire, Decay),
distance and target-health bonuses (Close Quarters, Opening Rounds), stacks, toggled buffs, amps and shred.
- **Status:** 90 items are curated, 65 are confirmed to deal no damage, and Return Fire is the one exception (its
  damage depends on damage you take).
- **Conditions:** bonuses that depend on distance or target health switch on from your Target settings. Toggles and
  stacks are listed under Conditions, with the defaults explained in [docs/item-effects.md](docs/item-effects.md).
- **"Weapon DPS incl. procs"** adds bullet-triggered item damage to the gun's DPS while firing. **"Sustained DPS incl.
  procs"** does the same with reloads, and is what the Best build's DPS measure maximises. A build with no item procs
  shows one sustained card under that name.
- **Full combo damage** counts each ability and each damaging item active once.

## Licences

- **Code:** MIT, see [LICENSE](LICENSE).
- **Data:** the files in `data/` are derived from [The Deadlock Wiki](https://deadlock.wiki) and are licensed under
  [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). See [data/LICENSE](data/LICENSE). You must credit
  the wiki, share any adaptations under the same licence, and use the data for non-commercial purposes only.
- **Community builds** (`data/builds.json` and the live panel) come from deadlock-api.com, which collects them from the
  in-game build browser. No licence is stated for them. They're credited and shown in a non-commercial fan project, and
  `data/builds.json` is not covered by the data licence above.
- **Images:** downloaded from the community API's asset bucket ([deadlock-api.com](https://deadlock-api.com)). They
  depict Deadlock game assets, © Valve Corporation. No licence is stated for them, so they are not covered by the MIT or
  CC licences above. They're shown here, credited, in a non-commercial fan project. Refresh them with
  `pnpm ingest --images-only`, which works even when the wiki is unreachable.

This project is unofficial and is not affiliated with or endorsed by Valve Corporation. Deadlock and all related names,
images and assets are the property of Valve.
