# Item Effects Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every one of the 78 `unmodelled` items is curated from its wiki page (with citations and hand-checked tests) or confirmed `no_damage`, so the calculator counts item procs, actives and conditional bonuses.

**Architecture:**
- Item pages are fetched once through the MediaWiki API into the ingest cache.
- A classification table, reviewed by the architect, decides each item's pattern and the engine additions needed.
- The engine gains context conditions, a stack ramp field, `summary.procDps`, and whatever ability-bonus support the table requires.
- Per-item curation files are written in batches by pattern, each batch with R-style tests on a frozen snapshot copy.

**Tech Stack:** pnpm workspaces, TypeScript strict, zod 4, vitest, React 19 + Vite.

**Spec:** [docs/specs/item-effects.md](../specs/item-effects.md). Read it first, especially §6.1, "Decisions from review".

## Global Constraints

- **Stay inside the repo:** no file access outside `/Users/ethanharry/Deadlock builder tool`.
- **No invented formulas.**
  - Each curation file's `source` holds `{ page, url, revid }`.
  - Each effect carries a `citation`.
  - A detail the page doesn't settle becomes `// ASSUMPTION(A<n>):` (numbered from **A23**), with a row in
    `docs/assumptions.md` and `approximate: true`.
- **Wiki rules:**
  - The wiki page decides how an effect works; the data pages decide its values.
  - Escalate to the architect, don't guess, when:
    - the page contradicts the data values;
    - it describes an effect the engine can't express;
    - it mentions a 2026-11-26 change that isn't on the page.
- **Amps** follow A22. Each amp effect lists `A22` in its `assumptions`.
- **Context conditions** (distance, target health %) are computed from the input and never toggled. Headshots use
  expected value through the existing `headshot` trigger and the crit blend (A9), never a threshold.
- **Stack conditions** default to full stacks, labelled "assumes full stacks". `ramp` is stored but unused in this
  project.
- **Output contract:**
  - item effects are their own `sources` rows (origin `item`);
  - `summary.weaponDps` stays pure weapon;
  - the new `summary.procDps` is the sustained per-second damage of bullet-triggered item procs and build-ups while
    firing;
  - damaging actives count once in `fullComboDamage`.
- **Backward compatibility:**
  - `testdata/dataset-2026-11-26.json` still parses;
  - share links are unchanged;
  - existing R-cases keep identical numbers;
  - live-data web test expectations may change, but only with a stated reason in the batch report.
- **Speed:** a 12-item build averages under **0.5 ms** in `computeBuild` (benchmark in Task 3).
- **Network:** ≤ 1 request/s, the descriptive User-Agent, and only the hosts the ingest already allows. Fetching item
  pages needs a normal connection (hotspot).
- **Approval:** commit after each task. Push only with the user's OK.

## Review Focus

1. **Proc cooldown faster than the hit rate, and spin-up or alt-fire weapons:** A11's
   `min(hits × chance, 1/cooldown)` must use the hit rate of the source that triggers it. *Test in Task 5.*
2. **A context threshold at exactly the boundary,** e.g. distance = Close Quarters range: decide inclusive (`≤`) as the
   page states, else A-numbered. Target health at 0% and 100%. *Tests in Task 3 and Task 6.*
3. **Upgrade chains don't double-count:** an upgraded item never applies its consumed component's effect as well
   (they can't both be owned, but tests must show the effect comes from the owned item only). *Test in Task 5.*
4. **Zero-scaling cases:** 0 boons, 0 spirit power, or an active with a spirit scale at 0 SP gives the base value,
   never NaN. *Test in Task 7.*
5. **The trace for every new item row ends at the item's citation,** and the approximate badge appears exactly when an
   assumption is listed. *Test in Task 4.*

---

### Task 1: Fetch item pages (`--item-pages`)

**Owner:** scraper.

**Files:**
- Create: `packages/ingest/src/item-pages.ts`
- Modify: `packages/ingest/src/cli.ts` (flag and usage), `packages/ingest/src/pipeline.ts`
- Test: `packages/ingest/test/item-pages.test.ts`
- Output: `data/item-pages.json`

**Interfaces (produces):**
- `runItemPagesOnly(paths, log, opts: { offline: boolean; force: boolean }): Promise<{ fetched: number; missing: string[] }>`.
  - For every dataset item with `modelStatus === 'unmodelled'`, the title is the item `name` with spaces as
    underscores.
  - It resolves the revisions with the existing `getRevisions` (which follows redirects), then fetches the content
    with the existing `getRawPage` (API, cached under `apipage:`).
  - It writes `data/item-pages.json`:
    `{ fetchedAt: string, pages: Array<{ key: string; name: string; page: string; revid: number }> }`.
  - Page text stays in `.cache` only.
- A missing page doesn't stop the run. It is listed in `missing`, logged, and left out of the index.

- [ ] **Step 1: Write failing tests** (fake `HttpClient` with `fetchImpl`, as in `wiki-raw.test.ts`):
  - `writes the index for unmodelled items only`;
  - `a missing page is listed, not fatal`;
  - `offline reads cached pages without network`.
- [ ] **Step 2:** Run `pnpm --filter @dbm/ingest test -- item-pages`. Expected: FAIL.
- [ ] **Step 3:** Implement, and add `--item-pages` to `KNOWN` and the usage text.
- [ ] **Step 4:** Run the tests, then, **on the hotspot**, run `pnpm ingest --item-pages`.
  - Expected: about 78 pages fetched, `missing` listed (possibly empty), and `data/item-pages.json` written.
- [ ] **Step 5: Commit:** `git commit -m "ingest: fetch item wiki pages for curation"`.

### Task 2: Classification table (research, architect gate)

**Owner:** scraper (reads the cached page text through a small script; no network).

**Files:**
- Create: `docs/item-effects.md`
- Create: `packages/ingest/scripts/show-item-page.ts`, a dev helper that prints one cached page's text by item key.

**Produces** a table with one row per item in `data/item-pages.json`, with these columns:
- `key`, `name`, `revid`;
- **pattern**, one or more of: `on_hit_proc`, `build_up`, `percent_health`, `active_instant`, `active_dot`,
  `active_pulse`, `context_distance`, `context_target_health`, `headshot_bonus`, `ramping_stacks`,
  `ability_bonus`, `amp`, `shred`, `cooldown_duration`, `no_damage`, `escalate`;
- **props used**, as ValueRef prop keys that exist on the item;
- **summary**, in your own words with no copied prose;
- **engine need:** `none`, `context`, `ramp`, `ability_filter`, `new_stat:<name>` or `other:<text>`;
- **assumptions needed**, as proposed text;
- **reason** (required for `no_damage` and `escalate`).

The table ends with:
- an "Engine additions required" list;
- a "Proposed batches" list that maps every item to one of Tasks 5–8.

- [ ] **Step 1:** Write the helper, and run it for 3 items to confirm it prints page text.
- [ ] **Step 2:** Fill in the table for every item.
- [ ] **Step 3: Self-check.**
  - Every `props used` key exists on the item in `data/dataset.json`. Check with a one-off node script; its output goes
    in the report.
  - Every item is assigned to exactly one batch.
- [ ] **Step 4: Commit:** `git commit -m "docs: item effects classification"`.
- [ ] **Step 5: Architect gate.**
  - The controller reviews the table and rules on every `escalate` row and every engine need, and records the rulings
    in the ledger.
  - Tasks 3–8 use the approved table as binding input.

### Task 3: Engine additions

**Owner:** engine.

**Files:**
- Modify:
  - `packages/schema/src/effects.ts`: the `context` ConditionDef kind, `ramp` on `stacks`, and any approved
    `ability_filter` or new StatKeys;
  - `packages/schema/src/engine-api.ts`: `summary.procDps`;
  - `packages/engine/src/compute.ts`: the context state in `condValue`, and the `procDps` sum;
  - `packages/engine/src/stats.ts`: as needed for an approved ability filter or new stats;
  - `docs/mechanics.md`: a section per addition, with citations from the table.
- Test:
  - `packages/engine/test/mechanics.test.ts`: new W-cases;
  - `packages/schema/src/__tests__/schema.test.ts`;
  - `packages/engine/test/bench.test.ts` (new).

**Interfaces (produces):**
- The new condition kind:
  ```ts
  { kind: 'context', id, label, source: 'distance' | 'targetHealthPct', op: 'lte' | 'gte', threshold: ValueRef }
  ```
  - **On** when `input.combat.distanceMeters` (or `input.target.currentHealthPct`) `op` the resolved threshold.
  - User input for a context id is ignored, with no warning.
  - Context conditions are never stacks.
- `stacks` gains an optional `ramp: { perSecond: ValueRef; cap: ValueRef }`. It is stored only; there's no engine
  behaviour yet.
- `summary.procDps` sums `sustainedPerSecond`, or `perSecond` when sustained is null, over item sources whose
  `profileKind` is `on_hit_proc` with trigger `bullet` or `headshot`, or `build_up`. It does not include extra-target
  damage.
- Ability bonuses: implement exactly the ability filter and stat keys approved at the Task 2 gate. Name them in the
  commit.

- [ ] **Step 1: Write failing tests.**
  - `context distance lte is on at the threshold and off just above`: threshold 15, distances 15 → on and 15.01 → off.
  - `context targetHealthPct gte`: on at 100 and at the threshold; off below it; target health 0 doesn't throw.
  - `user input for a context condition is ignored`.
  - `procDps sums bullet procs and build-ups, not actives or chains`: a synthetic dataset gives the exact value.
  - `summary.weaponDps unchanged when procs exist`.
  - A schema test: a `ramp` round-trips, and the frozen snapshot still parses.
  - `bench: 2000 random 12-item builds average < 0.5 ms`. Skip it when `process.env.DBM_SLOW === '1'`.
  - One W-case per approved ability-bonus addition.
- [ ] **Step 2:** Run `pnpm --filter @dbm/engine test && pnpm --filter @dbm/schema test`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm check`. Expected: all PASS, with the existing R-cases unchanged.
- [ ] **Step 5: Commit:** `git commit -m "engine: context conditions, stack ramps, procDps"`.

### Task 4: UI for the new engine outputs

**Owner:** ui.

**Files:**
- Modify:
  - `apps/web/src/components/ConditionsPanel.tsx`: context conditions shown read-only with their reason, e.g.
    "Close Quarters: active (target within 15 m)";
  - `apps/web/src/components/Results.tsx`: a summary card "Weapon DPS incl. procs" showing `weaponDps + procDps`, shown
    only when `procDps > 0`;
  - `apps/web/src/test/*`.

- [ ] **Step 1: Write failing tests.**
  - `context condition renders read-only with reason`: no checkbox, and the text contains "active" or "inactive" plus
    the threshold.
  - `procs card appears only when procDps > 0`.
  - `item source rows show trace ending in the item citation and an approximate badge iff assumptions`: uses a
    synthetic report. *(Review Focus 5.)*
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement, matching the existing card and condition styles.
- [ ] **Step 4:** Run `pnpm check`. Expected: PASS.
- [ ] **Step 5: Commit:** `git commit -m "web: context conditions and procs DPS"`.

### Tasks 5–8: Curation batches

**Owner:** scraper (curation files), engine (tests). One task per batch, in this order:
- **5:** on-hit procs, build-ups and percent-health;
- **6:** context and headshot bonuses, and ramping stacks;
- **7:** damaging actives;
- **8:** ability bonuses, amps, shred, cooldown and duration, and the rest.

Each batch covers exactly the items the approved table assigns to it.

**Files (per batch):**
- Create: `packages/ingest/src/curation/items/<key>.ts`, one per item, exporting a `Curation` whose `source` comes from
  `data/item-pages.json`.
- Modify: `packages/ingest/src/curation/index.ts`, to register them.
- Modify: `docs/mechanics.md` and `docs/assumptions.md`, where new.
- Test: `packages/ingest/test/curation/batch-<n>.test.ts`.
  - It uses the helper `withCuration(snapshot: Dataset, keys: string[]): Dataset` from
    `packages/ingest/test/curation/helpers.ts`, created in Task 5.
  - The helper clones the frozen snapshot and, for each key, re-applies the registry curation as the item normaliser
    does: `modelStatus` `curated`, damage, appended modifiers, and conditions. The result must pass `Dataset.parse`.
  - Add `@dbm/engine` as a devDependency of `@dbm/ingest`.

**Interfaces:**
- Consumes the Task 2 table, the Task 3 schema and engine kinds, and `computeBuild`.
- Produces registered curations. After the Task 9 re-ingest, those items are `curated` in `data/dataset.json`.

**Per-batch steps:**
- [ ] **Step 1:** For each item, write the R-style test first. It uses a fixed hero (`hero_inferno` for spirit items,
  `hero_haze` for weapon items, unless the table says otherwise), a fixed number of boons, the item alone or with its
  required companion, and a hand-computed expected value. The derivation goes in a comment that cites the page revid.
  Batch-specific required tests:
  - **Task 5:**
    - `proc rate is capped by cooldown and uses the triggering weapon's hit rate` (a spin-up hero and an alt-fire
      case). *(Review Focus 1.)*
    - `upgraded item's effect comes only from the owned item`. *(Review Focus 3.)*
  - **Task 6:** `boundary distance and 0%/100% target health`. *(Review Focus 2.)*
  - **Task 7:** `active at 0 boons and 0 spirit power gives base value`. *(Review Focus 4.)*
- [ ] **Step 2:** Run `pnpm --filter @dbm/ingest test -- curation/batch-<n>`. Expected: FAIL (the curation is
  missing).
- [ ] **Step 3:** Write the curation files and register them. Every `prop` ValueRef must exist, which the ingest
  checks.
- [ ] **Step 4:** Run `pnpm check`. Expected: PASS. The batch report lists any live-data web test expectations that
  changed, with the reason for each.
- [ ] **Step 5: Commit:** `git commit -m "curation: batch <n> (<pattern names>)"`.

### Task 9: Re-ingest, verify, document

**Owner:** controller, plus data-qa.

- [ ] **Step 1:** Run `pnpm ingest --offline --no-builds`. The item pages and Data pages are cached, and the curation is
  applied at ingest.
  - Expected: `curated` reports about 60 or more items and `unmodelled` reports 0 items. Abilities may remain `auto`.
- [ ] **Step 2:** Run data-qa on `data/dataset.json`, focused on curated items: props resolve, no NaN, the
  approximate flags match the assumptions.
- [ ] **Step 3:** Run `pnpm release`. Expected: green, benchmark included.
- [ ] **Step 4: Browser check.** For Infernus, with Toxic Bullets and Alchemical Fire, and Haze, with Close Quarters
  at 0 m and then at 20 m:
  - item rows appear with traces;
  - the procs card appears;
  - the context condition text matches the distance.
- [ ] **Step 5:** Docs: update `docs/progress.md` and the README's "How the numbers are calculated" line about item
  damage.
- [ ] **Step 6: Commit:** `git commit -m "data: curated item effects"`. Ask the user before pushing.

## Amendments at the Task 2 gate (2026-12-01)

The binding rulings are in `docs/item-effects.md` under "Architect gate rulings".

**Execution order:** 1, 2, **10, 11**, 3, **12**, 4, 5, 6, 7, 8, 9.
- Task 3 now covers only the schema, conditions and stats additions: E1–E6, `global.self_health_high`, the
  `ability_slot` condition, `procDps` and the benchmark.
- Task 12 covers the damage-profile extensions.
- Task 9's acceptance becomes: `unmodelled` = 2 (Return Fire, Witchmail), both with modelNotes.

### Task 10: Extra damage-relevant items (fetch and classify)

**Owner:** scraper.

- **Extend fetching.** `runItemPagesOnly` gains `keys?: string[]`, and the CLI gains `--item-pages=<comma keys>`. Given
  keys, it fetches those items regardless of `modelStatus` and merges them into `data/item-pages.json`, keeping
  existing entries. Test: `explicit keys are fetched and merged`.
- **Fetch** the items listed in the Task 2 report's "Concerns outside the 78":
  - Escalating Exposure, Bullet Resist Shredder, Mystic Vulnerability, Spirit Sap, Weakening Headshot;
  - Crippling Headshot, Hunter's Aura, Rusted Barrel, Disarming Hex, Burst Fire;
  - Frenzy, Vampiric Burst, Glass Cannon, Rebuttal, Focus Lens, Echo Shard, Rapid Recharge, Trophy Collector;
  - and any other auto-`no_damage` item whose modifiers or props change your damage.

  First run a script over `data/dataset.json` and list every `no_damage` item with damage-relevant props that has no
  modifier, then fetch all of them.
- **Classify** them into the same table under the gate rulings: new rows, batch assignments, and any further engine
  needs (flagged for the controller).
- **Commit:** `"ingest: fetch and classify remaining damage-relevant items"`.

### Task 11: Damage-relevant unit fixes

**Owner:** scraper.

- For each damage-relevant prop in the table's "Data observations" whose dataset unit disagrees with Lang, add the
  correct unit to `UNIT_BY_KEY` in `packages/ingest/src/normalise`, or wherever `UNIT_BY_KEY` lives.
- Each line cites Lang.
- Test: one test per fixed key asserting the normalised unit.
- Re-run `pnpm ingest --offline --no-builds`. Expected:
  - only those props' units change in `data/dataset.json` (diff summary in the report);
  - all tests pass.
- **Commit:** `"ingest: fix damage-relevant prop units"`.

### Task 12: Damage-profile extensions

**Owner:** engine.

- Implement E7, E8, E9, E10, E11, E12, E13, E16 and E17 exactly as ruled in `docs/item-effects.md`.
- Add a `docs/mechanics.md` section per addition, citing the page and revid from the table.
- Add a W-style hand-computed test per addition:
  - Alchemical Fire's tick model totals 390.6 at 10 SP;
  - Decay's compounding total is 1 − (1 − p)^duration;
  - Tesla's page rate formula;
  - a threshold ability trigger counted once per cast;
  - `ignoresResist`;
  - an item duration scaled by `ability_duration_pct`;
  - a pulse with no duration.
- The benchmark still passes.
- **Commit:** `"engine: item damage profile extensions"`.
