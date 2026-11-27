# Community builds: design

Status: draft for approval (2026-11-27). A reviewer read it as the builder would. Their questions are settled inline;
calls made by Claude rather than the user are marked *(Call)*.

## 1. Intent

Players want to see what other people build for a hero, as on Statlocker or Tracklock, and to know what those builds
actually do. This feature lists a hero's most-played community builds, with win rates. For each one it shows the weapon
DPS, sustained DPS, full combo damage and the other calculator numbers at each stage of the game, with no manual setup.
Any stage opens in the calculator with one click, ready to tweak and share.

"Seamless" means:
- the numbers are already there in the list and the stage view; you don't press anything to calculate them;
- they come from the same engine and the same target and combat settings as the calculator, so a loaded stage shows the
  same numbers in both places.

## 2. Goals, non-goals, anti-goals

**Goals**
- For the current hero, a list of the top community builds by matches played. Each shows its name, language, matches,
  win rate, favourites, last update, and its late-game weapon DPS and full combo damage.
- Expanding a build shows its **stages by souls**. For each stage it shows:
  - the items owned (icons, in slot order), boons and ability tiers;
  - weapon DPS, sustained weapon DPS, full combo damage, spirit power and weapon damage %;
  - the approximate badge where the engine sets it.
- A small chart of weapon DPS and combo damage across the stages.
- **Open in calculator** on every stage. It loads the items, boons and ability tiers into the builder (the left side), and
  the share link then works as for any build.
- **Compare** two builds or stages through the existing compare view.
- The data is live from deadlock-api.com, with a snapshot bundled at release as the fallback.

**Non-goals (v1)**
- Rank filters, player lookups, match history, per-item win rates, or a counters/synergy page. The API supports these,
  so they can come later.
- Posting or editing builds, and any accounts.
- Modelling imbue targets (the engine doesn't model imbues today). They're recorded, not used.

**Anti-goals (a failure even if it technically works)**
- Showing or storing build authors' Steam account IDs, or linking to player profiles.
- A stage whose numbers differ from the calculator's for the same loadout and settings.
- The builder breaking, or loading slowly, because the community API is slow or down.
- Rendering player-written text as HTML or as links.

## 3. Constraints

- Static site on Netlify; no server, no accounts. The API allows browser calls (`access-control-allow-origin: *`) and
  caches for an hour (`cache-control: max-age=3600`).
- Game data stays from the wiki. Builds and win rates are **community data**, labelled as such and kept out of
  `data/dataset.json`.
- Builds and our dataset share the game's numeric item ids (verified: item `1342610602` is Close Quarters in both).
  **Abilities have no numeric id in our dataset yet,** and the build's ability order uses them. The ingest must add
  `Ability.id` (the scraper takes it from the wiki's ability data if present, else from the community API's
  `/v1/assets/heroes` ability ids matched by class name, with the cross-check logging any disagreement). Checked: the wiki's `Data:AbilityData.json` carries no numeric id, so
  the id comes from deadlock-api (`/v1/assets/items`, matched on `class_name`).
- The panel's code and data load lazily, as their own chunk, only when the panel opens.
- TS strict, zod validation of every API response, tests first for the pure parts.

## 4. Approaches considered

1. **Live from the community API, with a bundled snapshot as fallback (chosen).** The browser fetches the top builds and
   their stats when the panel opens. If that fails or times out, it uses `data/builds.json` from the last release, and
   says so. It is current like Statlocker, with no redeploy needed, and an API outage costs nothing worse than slightly
   old builds.
2. **Snapshot only.** `pnpm ingest` writes the top builds and the panel reads only that. It is predictable and fully
   testable, but builds and win rates go stale between releases, which defeats the point.
3. **Live only.** This is the simplest, but the panel goes blank whenever the API fails. Dropped.

The user picked approach 1. Stage view: the user picked **stages by souls** over a single final loadout.

## 5. Data

### 5.1 Endpoints

| Use | Endpoint | Notes |
|---|---|---|
| Top builds by play | `GET /v1/analytics/hero-build-stats?hero_ids={id}&min_unix_timestamp={now−14d}&min_matches=100` | Returns `hero_build_id, wins, losses, matches, players`. Sort by `matches` desc, take the top **10**. |
| Build content | `GET /v1/builds?build_id={id}&only_latest=true` | One call per build; at most 4 in flight. `hero_build.details.mod_categories[].mods[].ability_id` are item ids; `details.ability_order.currency_changes[]` is the upgrade order. |

The window is the last 14 days, with a toggle **Since patch** that uses `meta.gameUpdate` from the dataset.
- *(Call)* With fewer than 3 builds in the patch window, show a note and offer to switch back to 14 days.
- *(Call)* The toggle is disabled in snapshot mode; the snapshot is always 14 days.

The User-Agent can't be set from a browser. The ingest sets its usual descriptive one.

*(Call)* There is no language filter in v1. Each row shows a language chip instead. Filtering 10 builds would often leave
almost none, and the snapshot only holds 10 per hero. A filter that fetches a bigger pool can come later.

*(Call, amended during build)* Loading:
- rows appear together once every build's content has loaded, with skeleton rows meanwhile, because `fetchTopBuilds`
  resolves once for all 10; each row's Late numbers then fill in as they're computed;
- a single build that fails to load shows as a row reading "couldn't load this build", without numbers;
- only a failure of the stats call (or every content call) switches to the snapshot.

### 5.2 Normalised shape (shared by live and snapshot)

```ts
CommunityBuild = {
  id: number; version: number; heroId: number;
  name: string;            // trimmed to 80 chars, plain text
  description: string | null; // trimmed to 500 chars, plain text
  language: number;        // the API's language code; the UI maps it to a label
  updatedAt: string;       // ISO date
  favorites: number;
  stats: { matches: number; wins: number; windowDays: number } | null; // null: no stats in the window
  categories: Array<{ name: string; optional: boolean; items: Array<{ itemId: number; imbueAbilityId: number | null; annotation: string | null }> }>;
  abilityOrder: Array<{ abilityId: number; kind: 'unlock' | 'upgrade' }>;
}
```

- `author_account_id` and any other personal fields are dropped during normalisation and never stored.
- `optional` is the category-name heuristic of §6.2.
- The API documents no meaning for `currency_type`. Observed on build 256053 (recorded as assumption A21):
  - `2` is an unlock (`delta: -1`);
  - `1` spends ability points, with `delta` equal to minus the tier cost (−1, −2 or −5);
  - entries after all four abilities reach tier 3 repeat and are no-ops.

### 5.3 Snapshot

- `pnpm ingest --builds-only` (and a `--no-builds` flag for the full run) writes `data/builds.json`:
  `{ meta: { fetchedAt, windowDays, source }, builds: CommunityBuild[] }`.
- It holds the top 10 builds per hero, about 440 builds and roughly 300 KB.
- It talks only to deadlock-api, so it works on this network. It is rate-limited like the image download.
- It shares the normaliser with the web app.

## 6. Stages

### 6.1 Stage points

There are five stages by total souls (net worth). Boons, ability unlocks and ability points come from `levels`
(Data:SoulUnlockData):

| Stage | Souls | Boons (from `levels`) |
|---|---|---|
| Lane | 3,000 | 6 |
| Early | 9,000 | 14 |
| Mid | 18,000 | 23 |
| Late | 32,000 | 29 |
| Full | 48,600 | 35 |

### 6.2 Walking a build

All of this is pure TypeScript and unit-tested (§8).

1. **Order.** Go through the categories in the author's order, and the items inside each in order.
2. **Optional categories.** Skip a category whose name matches
   `/option|situational|alternative|\balt\b|swap|counter|if /i`. The UI lists skipped categories and lets you include
   them, which recalculates.
3. **Buying.** Buy items in order until cumulative spending would exceed the stage's souls, then **stop**.
   - *(Call)* It stops rather than skipping ahead. The author's order is the purchase order, so skipping would buy cheap
     late-game items early.
   - Prices are the item's `cost`. The `investment` table is about bonuses, not prices.
   - When an item's component is owned, the component leaves its slot and the price is the difference, as in game.
     *(Call)* The upgrade takes the component's slot. Other items go into the first empty slot.
   - *(Call)* Imbue items are bought like any other item. Only their target is ignored.
   - An item already owned, or one unknown to our dataset, is skipped. Unknown items are listed as "not in our data
     (newer than our patch data?)".
4. **Full slots.** When all 12 slots are full, the next item replaces the lowest-tier owned item that isn't one of its
   components (on a tie, the earliest bought). It refunds half that item's cost.
   - The builder cites the sell refund from the wiki's Items page if it is stated there. If it isn't, it becomes an
     assumption.
5. **Abilities.**
   - The budget is the `levels` row for the stage's souls. `abilityUnlocks` and `abilityPoints` are separate and
     cumulative: level 0 gives 1 unlock and 0 points, and level 35 gives 4 unlocks and 32 points.
   - Apply `abilityOrder` in order:
     - an `unlock` sets the ability from `locked` to 0;
     - an `upgrade` raises an unlocked ability one tier, up to 3, paying the tier cost the engine already validates
       (`ability_points_exceeded`).
   - Skip a step that isn't affordable yet or targets a locked ability. Then continue, because points come per level.
   - *(Call)* If the `currency_type` meaning can't be confirmed for a build, or its ability ids aren't this hero's, the
     stage uses unlock order by slot. It is flagged "ability order unavailable".
6. **Result.** Each stage becomes a `BuildInput`. `computeBuild` gives the numbers.
   - *(Call)* It uses the My build tab's current combat settings (distance, headshot rate), target, and global and
     target conditions. These live in shared app state, so editing them recomputes the panel, memoised on the settings.
   - Item-specific conditions (stacks, toggles) use the dataset defaults, because the community build doesn't say.
   - Opening a stage keeps those settings, so the numbers match exactly.

### 6.3 Approximation

The staging rules are an estimate of *when* items are bought, not of damage. They get:
- assumption ids (A18 for buy-as-you-go in author order, A19 for the optional-category heuristic, A20 for the sell rule
  if it isn't cited);
- a small "estimated timing" note on the stage strip.

They do **not** set the engine's approximate badge, which stays about per-hit damage (engine spec §3.11).

## 7. UI

A tab at the top of the builder: **My build | Community builds**. The hero stays the same.

```
┌ Community builds · Infernus ─────────────── Live · updated 3 min ago ┐
│ [Last 14 days ▾]                              Builds and win rates:   │
│                                               deadlock-api.com        │
├───────────────────────────────────────────────────────────────────────┤
│ SN|P3R : Molten Fury  EN   249k matches · 50.3% win · ★ 0 · 3 Nov    │
│   Late: 412 DPS · 3,180 combo                       [▸ stages]        │
├───────────────────────────────────────────────────────────────────────┤
│ ▾ Second build …  ZH   152k matches · 48.7% win …                    │
│   Lane      Early     Mid       Late      Full                       │
│   3k souls  9k        18k       32k       48.6k                      │
│   [icons]   [icons]   [icons]   [icons]   [icons]                    │
│   DPS 141   DPS 228   DPS 317   DPS 401   DPS 466                    │
│   Combo 610 1,240     2,050     2,880     3,420                      │
│   SP 18     SP 41 …                                                  │
│   [Open]    [Open]    [Open]    [Open]    [Open]   [Compare…]        │
│   ── DPS / combo across stages (small line chart) ──                 │
│   Skipped: Good Gun Options, Armors  [include]  · estimated timing ⓘ │
└───────────────────────────────────────────────────────────────────────┘
```

- **Status.** The header shows **Live** with its age, or **Snapshot from {date}** when the fallback is in use, or an
  error with a Retry button if both fail. A failure never affects the My build tab.
- **Mobile.** Stages stack vertically, one card per stage, with the same numbers. There is no horizontal page scroll.
- **Loading.** Skeleton rows appear while fetching. Stage numbers are computed lazily for the expanded build. The
  collapsed card's "Late" numbers are computed for all 10 builds, which is 10 engine calls.
- **Open.** Opening a stage switches to My build with that loadout, showing a toast: "Loaded *{name}* ({stage}). Edit
  freely; the community build isn't changed."
- **Share links.** Links get an optional field `cb: { id, v, s }` (build id, version, stage). `SHARE_VERSION` stays 1:
  old links still decode, and zod drops unknown keys, so older copies of the site ignore the field.
  - *(Call)* The link carries no player-written text. The builder shows "Based on community build" plus the stage, and
    fills in the name when the build is in the loaded list or the snapshot.
  - After any edit, the label changes to "Started from community build"; `cb` stays.
- **Compare.** Pick two stages from any builds (including the same build at two stages).
  - This sets the existing app state's left and right builds and switches to the compare view. No URL is needed first.
  - Each side gets its own `cb` and is labelled "{build name} · {stage}".
- **Chart.** *(Call)* A small recharts line chart (recharts is already a lazy chunk), not `Charts.tsx` itself.
- **Text safety.** Names and descriptions show as plain text, with descriptions collapsed to two lines.
- **Footer credit.** "Community builds and win rates from deadlock-api.com (in-game build browser and match data)."

## 8. Testing

**`packages/builds` (new, pure TS)**
- The normaliser, against recorded API responses saved in `testdata/community/`, including a malformed one (dropped and
  counted).
- The stage walker:
  - hand-checked items, boons and ability tiers at all 5 stages for one real build (Infernus `256053`);
  - edge cases: component upgrade pricing, full slots and the sell rule, unknown item ids, an optional category, and
    running out of ability points.

**Web**
- Mocked fetch for each path: live works; live fails and the snapshot is used; both fail and the error shows while My
  build still works.
- Open a stage and check that the calculator shows the same numbers.
- `cb` round-trips through share links.
- Author ids never reach the DOM.

**Ingest**
- `--builds-only` writes valid `data/builds.json` (zod).
- `Ability.id` exists for all 176 abilities.

## 9. Who builds what

- **scraper:** `Ability.id`, `--builds-only` / `--no-builds`, `data/builds.json`, recorded fixtures.
- **engine:** the new `packages/builds` (normaliser plus stage walker), tests first.
- **ui:** the tab, list, stage view, chart, open, compare, `cb` in share links, fallback and status, and credits.
- **data-qa:** a check of `builds.json` (unknown item ids, empty stages).

## 10. Left to the builder

- Exact component names, styling and the language-code-to-label table.
- Cache details for live responses (in memory plus sessionStorage, 1 hour).
- How the 10 "Late" numbers are scheduled so the list stays responsive.
