# Spec: `apps/web` (step 5)

**Owner:** ui subagent (sonnet). **Reviewer:** architect.
**Goal:** a fast, clear, single-page build calculator. You pick a hero, buy items, set boons and ability tiers, and see damage per
source, with honest "approximate" badges and a shareable URL. It deploys as static files via Netlify Drop (`docs/deploy.md`).

Two phases:
- **Phase A (now, in parallel with the engine):** every screen, control, data browsing, state, URL sharing, layout and tests.
  `computeBuild` currently **throws "not implemented"**. Results components are built and tested against a hand-written sample `BuildReport`,
  and the live app shows an "Engine coming soon" panel where numbers will go.
- **Phase B (after the engine is approved):** wire up the real engine, charts with `sweep`, the compare view's numbers, and polish.

## 1. Stack and files you own
- Vite + React 19 + TypeScript strict. Dependencies are **already installed** in `apps/web/package.json` by the architect. Ask before adding more.
- `apps/web/**` except `apps/web/public/img/**` (scraper-owned) and `apps/web/public/_redirects` (deploy-owned).
- Data: `import dataset from '@data/dataset.json'`, with a Vite + TS alias `@data` → `../../data`.
  - Load it through a **dynamic import**, so the JSON is its own chunk and the shell paints first.
  - Validate with `Dataset.parse` in dev only (skip in production builds for speed). Show a clear error screen if it fails.
  - `data/dataset.json` is being generated now by the scraper. If it doesn't exist yet when you start, build against the shapes in `packages/schema` and its fixture (`packages/schema/src/__tests__/fixture.ts`) in tests, and check back for the file. Don't create files in `data/`.
- Engine: `import { computeBuild, sweep } from '@dbm/engine'`. Never compute damage in the UI.

## 2. State and URL
- One source of truth: a `BuildInputDraft` (from `@dbm/schema`) in a reducer.
- Sync it to `location.hash` as `#b=<base64url(JSON(ShareableBuild))>`, debounced 300 ms, with `history.replaceState` (no history spam).
  Conversion: hero key ↔ id and item key ↔ id via the dataset; abilities `'locked'` ↔ −1. Omit default target, distance and headshot fields.
- On load, decode the hash. Validate with `ShareableBuild.safeParse`. Unknown hero or item ids (removed in a patch) are dropped, with a dismissible notice ("1 item from this link no longer exists"). An invalid hash shows a friendly toast and starts empty. Never crash.
- Compare: `#c=` with `ShareableCompare` (left and right builds).
- A "Copy link" button copies the full URL and shows "Copied".
- Unit tests: round-trip, removed ids, garbage hash, a future version (`v:2`).

## 3. Screens (desktop ≥ 1100 px; stack to one column below 800 px)
1. **Hero picker** (no hero selected):
   - grid of hero cards (`images.card`, or the name on a coloured tile if null), sorted by name, with a search box;
   - shows `releaseDate`.
2. **Builder** (hero selected):
   - **Header:** hero icon and name, a "change hero" button, boon slider 0–35 showing level, souls (`levels[].souls`) and spirit power, the Copy link button, and a Compare button.
   - **Abilities panel:** 4 ability cards (image, name, ultimate marker). Each has a state control: Locked / Base / T1 / T2 / T3, plus the tier descriptions. Show "Ability points used X / available Y" and unlocks used/available, using the engine's warnings (Phase B) or the levels table (Phase A). Badge the card with its `modelStatus`: curated = none; auto / unmodelled = "approximate"; no_damage = "utility".
   - **Item slots:** 9 base + 3 extra (labelled "Extra (after Walkers)"). Each slot shows icon, name, a cost badge and a remove button. Show total souls spent, and the spend per category with the current investment bonus (from `dataset.investment`; display only).
   - **Shop:** tabs Weapon / Spirit / Vitality (orange `#e8932c`, purple `#a974e0`, green `#6fbf4f` accents, plus the ui icons from `/img/ui/`). Columns by tier (800 / 1600 / 3200 / 6400). Item tiles show icon or name, with a hover or focus tooltip: description, innate stats (props with labels), active/passive sections, components. Click (or Enter) adds to the first free slot; a full build shows a toast. Duplicate items aren't allowed. Search filter across all tabs.
   - **Conditions panel:** lists the `ConditionDef`s of owned items, unlocked abilities (at tier ≥ the effect's `minTier`) and `globalConditions`. Toggles for `toggle`; a number stepper 0..max for `stacks`. Hide conditions that don't apply.
   - **Target panel:** max health, current health %, bullet / spirit / melee resist %, crit reduction %; distance (m) slider 0–60; headshot rate slider 0–100%. Presets: "Training dummy" (0 resists), "Squishy" (2,500 HP, 0/0), "Tanky" (5,000 HP, 35% bullet, 30% spirit). Values go into `BuildInput.target` / `combat`.
   - **Results (Phase A: "Engine coming soon" placeholder; components tested with a sample report):**
     - Summary cards: weapon DPS, sustained weapon DPS, full combo damage; spirit power and weapon damage % from `stats`.
     - Breakdown table, one row per `DamageSourceResult`: source (icon and name), type chip (bullet / spirit / melee / pure), per hit (final; hover shows raw → after amps → final), per use, per second, sustained/s, cooldown. Columns sortable. An **"approximate" badge** on any row with `approximate` or `modelStatus ≠ curated`; its tooltip lists assumption ids with their one-line text (bundle `docs/assumptions.md` ids and titles as a small static map you write in `src/assumptions.ts`).
     - Expand a row to see its **trace**: each step (label, op, operand → result), with citation links (`CITATIONS[id].url`) and assumption ids.
     - "Not modelled" section listing `report.unmodelled` with their values and units.
     - Warnings banner from `report.warnings`.
3. **Charts (Phase B only):**
   - one line chart; x-axis picker: Boons, +Spirit power, Distance, Target bullet resist, Target spirit resist;
   - y = per-source damage (lines per source, max 8 by size, plus "Total");
   - data from `sweep`;
   - use `recharts`.
4. **Compare (Phase B numbers; Phase A layout):**
   - two builder states side by side (each with its own hero, items and abilities; the target is shared);
   - a diff table per source id: left, right, Δ and Δ%;
   - share via `#c=`.

## 4. Look and feel
- Dark theme by default (`#121214` background, `#1c1c20` panels, `#e8e6e3` text, accent gold `#d6b46a`), with a light theme via `prefers-color-scheme`. CSS variables in `src/styles/tokens.css`. Plain CSS modules, no CSS framework.
- Numbers use tabular figures and 1 decimal place (per-hit values below 10 get 2). Thousands get a thin-space separator.
- Keyboard accessible: every control reachable and visible on focus; images have `alt` text; colour isn't the only signal (type chips have text).
- No layout shift when results update. Recompute is synchronous and fast; debounce slider-driven recomputes by 50 ms.

## 5. Footer (required on every screen)
"Data from [The Deadlock Wiki](https://deadlock.wiki) under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Game update {meta.gameUpdate} · Images © Valve. Unofficial fan project — not affiliated with Valve." Add a small "approximate numbers explained" link that opens a modal listing every assumption.

## 6. Tests (vitest + @testing-library/react + jsdom)
- Share encode/decode (§2).
- Reducer: add, remove, dedupe items; 12-item cap; hero change resets items, abilities and conditions; boons clamp.
- Shop renders 4 tier columns per tab from the fixture; search filters.
- Conditions panel shows only applicable conditions (fixture: Sleep Dagger's condition appears only at state ≥ 1 if `minTier` is 1).
- Breakdown table renders the approximate badge and the trace expansion from a sample `BuildReport` (`src/test/sample-report.ts`).
- Footer contains the wiki link, the licence link and the Valve disclaimer.
- An image fallback renders the name when `image` is null.

## 6b. Phase B (engine approved 2026-11-27)
1. `ENGINE_LIVE = true`. `useReport(input)` calls `computeBuild(dataset, input)` synchronously, memoised on input. Slider-driven changes are debounced 50 ms.
   Remove the "Engine coming soon" placeholder.
2. **Header:** show `report.stats.spirit_power.value` as "Spirit power". Its hover shows the trace (the same trace component as the table).
   Ability points and unlocks: use `report.warnings` (`ability_points_exceeded`, `ability_unlocks_exceeded`) for the red state, and keep the levels-table numbers for "X / Y".
3. **Stats strip** under the summary cards: spirit power, weapon damage %, fire rate (rounds/s), clip size, max health, bullet resist and spirit resist (from `stats`), each with a hover trace.
4. **Results:** the breakdown table, the "Not modelled" list and the warnings, all fed by the real report.
   The default sort is per second, descending, with nulls last. The sources are now labelled by the engine ("Napalm", "Flame Dash — Damage Per Second").
5. **Charts:**
   - x-axis presets: Boons 0–35 (step 1), +Spirit power 0–200 (step 10), Distance 0–60 m (step 2), Target bullet resist −20–80% (step 5), Target spirit resist −20–80% (step 5).
   - Data comes from `sweep(dataset, input, param, values)`.
   - Lines: "Weapon (sustained)" uses `summary.weaponSustainedDps`; "Full combo" uses `summary.fullComboDamage`; plus up to 6 more sources from `bySource`, chosen by their value at the current x.
   - Y-axis label "damage per second" for per-second sources, or "damage per use" otherwise. Plot each series in its own unit, and let the legend say which.
   - Use `recharts` LineChart with a vertical reference line at the build's current x value.
   - The chart recomputes only when the input changes, debounced 150 ms.
6. **Compare:** each side has its own `computeBuild`. The diff table matches sources by id, plus the summary rows. Add a "swap sides" button.
7. **Error safety:** wrap the results area in an error boundary. If the engine throws, show "Calculation failed for this build" with a Copy link button for reporting, and keep the builder usable.
8. **Tests:**
   - an integration test rendering the builder for Infernus with Extended Magazine and Extra Spirit against the real dataset (skip if it's missing), asserting that the weapon DPS card reads 71.1 and Napalm's per-hit reads 56.8 (target 0 resist);
   - a chart test with a mocked `sweep`;
   - a compare diff test.

## 7. Definition of done (Phase A)
1. `pnpm --filter @dbm/web typecheck`, `test` and `build` pass. `pnpm dev` serves the app. Every screen in §3 except charts works with the real `data/dataset.json` (or the fixture, if ingest hasn't produced it yet; say which).
2. `apps/web/dist/` is fully static: `index.html`, JS and CSS chunks, with the dataset as its own chunk.
3. Report: real command output, a short description of each screen, bundle sizes from the Vite build output, and every spec ambiguity you resolved.
