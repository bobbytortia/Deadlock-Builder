# Progress

Resume here. Most recent at the top.

## Status

| Step | Owner | State |
|---|---|---|
| 1. Discovery → `docs/discovery.md` | architect (Opus) | Done. Approved 2026-11-26 |
| 2. Schemas and interfaces (zod, engine API types) | architect | Done. Approved 2026-11-27 |
| 3. Ingestion → QA → fixes | scraper (sonnet), data-qa (haiku) | **In progress: scraper building `packages/ingest`** |
| 4. Engine plus tests | engine (sonnet) | Phase A **approved 2026-11-27**. Phase B (curated heroes) needs the live ingest |
| 5. UI | ui (sonnet) | Phase A and Phase B done, verified in the browser. Images and descriptions wait for the live ingest |
| 6. Share URLs, polish, Netlify | deploy (haiku) | Done. `pnpm release` passes; `_redirects` in place |
| 7. Final review and README | architect | Done for the offline data. A live ingest, curation and engine Phase B follow when the network allows |
| 8. Build optimiser (`packages/optimiser`, Best build tab) | architect, optimiser, ui | Done on branch `build-optimiser`, final review fixes applied; not merged. Proof target met for Lane only (see the 2026-12-01 log) |
| 9. UI overhaul (design system, U1–U6) | architect, ui | Done on branch `build-optimiser`; not merged |
| 10. Lane mode (Lane tab) | architect, engine, optimiser, ui | Done on branch `lane-mode`; not merged |

## Log

### 2026-12-03: Ability pass Stage 2 done (branch `ability-stage2`, not merged)
- **What:** plan docs/plans/2026-12-03-ability-pass-stage2.md. Engine: products, percent bonuses and health scaling,
  percent-of-health hits and executes (M50–M52), charges (M53), weapon and melee scales on ability values (M54), scale-only
  `Multiply` on upgrade deltas (A6 note, S8). Curation in three batches (notes in docs/ability-pass/stage2-batch*.md) and
  the Task 8 rulings S17–S24 (Lethal Venom's growth with missing health, Ira Domini's 3.6 s weapon lock, the charge rule).
  Assumptions A158–A167, mechanics M50–M55; rulings S1–S24 in docs/ability-effects.md, "Stage 2 gate rulings".
- **Outcome** (`pnpm ingest --offline`): abilities curated 54, auto 65, unmodelled 22, no_damage 35 (Stage 1: 45 / 66 / 30 /
  35). Newly curated: Exploding Uppercut, Puddle Punch, Flying Slash, Boot Kick, Kinetic Carbine, Gutshot, Ira Domini, Heavy
  Barrage, Rake. The 22 still unmodelled, by what they wait for: docs/ability-effects.md, "Stage 2 outcome".
- **Checks:** data checks (rows equal their curations, zones are dots or pulses, no NaN / infinite / negative figure for all
  44 heroes at T3 with 0 and 100 spirit power, conditions default and all toggles on, target health 100% and 20%); every
  package's tests and `pnpm build` pass; the M40.1 preconditions hold for all 44 heroes (every bound finite).
- **Best build before/after** (Full, fight 10 s, min green 3; Any, Gun, Spirit; 12 heroes): docs/ability-pass/stage2-results.md.
  Gun scores are unchanged; Spirit builds rise most for McGinnis (+47%), Venator (+40%), Shiv (+24%) and Celeste (+23%); no
  run is proven at Full within 10 s, before or after.
- **Known over-counts:**
  - Auto ground areas are not zones: Entangling Thorns' patch and Bookwyrm's and Flame Dash's burning trails count their whole
    duration per cast, where M42 would count the 1.5 s ground stay (R7 not applied to auto rows; a Stage 3 curation).
  - Charges are counted per charge on the one target where the page is silent (A166): Kinetic Pulse, Pillow Toss, Charged
    Shot, Hex-Lined Snap Trap, Entangling Thorns, Radiant Daggers, Powder Keg, Bounce Pad, Bookwyrm, Napalm, Flame Dash, Frost
    Grenade, and the curated charged rows; Living Ink spends every charge on Empower (A164).
  - A heavy melee bonus with its own cooldown (Melee Charge, Crushing Fists) counts on every cast of a heavy-melee-scaled
    ability (A160: Rend T3, Bashdown T3, Puddle Punch T3).
  - Heavy Barrage's start ramp is ignored (A162). Ira Domini locks only the page's swap and reload animations, not the aiming
    time between stakes (A167). An execute counts on every cast in the window (the fight has no target death, M52).
  - Heavy Barrage has no weapon lock: the page does not say McGinnis cannot shoot during it. If she cannot, her gun is
    over-counted while it runs.
- **Known under-counts:** executes and low-health bonuses read the target health before the hit (S9); Life Drain's T3
  charges count one cast per cooldown (S17); Screwjab Dagger's per-stack bonus and T3 refund, Serrated Knives' shared
  refreshed bleed (S12); Rapid Recharge's cut of the time between charges and charge refunds (M53); Kinetic Carbine at the
  uncharged shot (S21); Rend's close range not widened by range items (context thresholds, M14); Puddle Punch T3 is +41%
  where the page says about +60% (data wins); the combo counts ability-damage procs once per ability, not per charge (M53).
- **Stage 3 (own plan):** AE5 ability modifiers with the M40.5 bound extension (Time Wall, Bloodscent, Tag Along, Grapple,
  Essence Theft, Rain of Arrows, Blasted, and the buff parts of curated abilities), AE3 weapon-fire abilities (Bullet Dance,
  Slam Fire), AE4 timed proc windows (Power Surge, Flight, Full Auto), AE9 per-bullet stacks and ability-owned bullet procs
  (Fixation, Love Bites, Djinn's Mark); the R5 questions (Flow State, Lil Helpers, Flawless Advance's stab figure, Aura of
  Suffering, Rat Swarm, Card Trick, Scrap Grenade); zones for the auto ground areas above.
- **Still to do for Stage 2 (plan Task 8):** a fresh whole-branch review, one fix wave, a browser check of two heroes.

### 2026-12-02: Ability pass Stage 1 done (branch `ability-pass`, not merged)
- **What:** the 72 `unmodelled` abilities were classified (docs/ability-effects.md, gate rulings R1–R12) and curated in seven
  batches (`packages/ingest/src/curation/abilities/batch1.ts` … `batch7.ts`, notes in docs/ability-pass/). Task 11 integrated
  them: assumptions A136–A156, mechanics M44–M48, the batches' rulings copied into docs/ability-effects.md.
- **Outcome** (`pnpm ingest --offline`): of the 72, 42 curated (10 full, 32 partial, `approximate`) and 30 still
  `unmodelled`, 0 `no_damage`; batch 7 re-curated 3 mis-modelled `auto` abilities (Pulse Grenade, Baba's Brew, Crow Familiar)
  and kept 8. Abilities now: curated 45, auto 66, unmodelled 30, no_damage 35. The 30 and what each waits for are listed in
  docs/ability-effects.md, "Stage 1 outcome".
- **Optimiser:** the M40.1 preconditions hold for every hero (ability curations carry no modifiers; every new coefficient is
  ≥ 0). New brute-force checks (`packages/optimiser/test/ability-pass.test.ts`, and a bound-property case per build type in
  `bound-property.test.ts`): Seven, Lady Geist, Dynamo, Bebop, McGinnis, Celeste, Baba, Victor (toggle on), fight 10 s,
  any / gun / spirit, Lane and Early souls: no violation.
- **Web:** the "Not counted yet" note now says the abilities' effects (not only damage) aren't modelled yet.
- **R10 data fixes.** Stage 2 Task 3b fixed scale-only `Multiply` on upgrade deltas (A6, ruling S8: Flawless Advance T3,
  Puddle Punch T3). Still open (the ingest has a unit override, `UNIT_BY_KEY` / `fixUnits`, but no mechanism for upgrade delta
  keys or entry-level operations):
  - Aura of Suffering T2 adds to `MinDps` while the base prop is `MinDPS` (the T2 "+6 Min DPS" never lands).
  - Ground Strike T3 (Lash's equivalent): the raw delta is an entry-level `Multiply` ×2.2 that also carries a spirit scale
    (0.04 on `StompDamagePerMeterPrimary`). The engine (A6, `applyUpgradeDelta`) multiplies the value and the existing spirit
    coefficient by 2.2 (5.5 → 12.1, 0.04 → 0.088 per meter) and does not append the delta's own scale; the page gives
    +0.03255 spirit per meter. Ground Strike counts the stomp only, so this does not affect a counted row yet.
- **Other open data oddities:** Time Wall `FriendlyBulletDamageBonus` and Blasted `BulletDamageAmp` are percents stored as
  flat; `MaxShots` (Living Ink, Slam Fire) is a count stored as seconds; `MarksTotal`, `NumBloodShards`, `Detonations`,
  `MaxRats`, `MaxStabs`, `TargetsPerTick` are counts stored as unknown or metres; Itani Lo Sahn's T3 card text is a
  placeholder ("IGNORED[]% Max Health Damage") against a `BonusDamagePercent` +60 delta; Life Drain's T3 text says "+2
  charges" while the delta is +3; Splatter's hit percentages are fractions (0.5) under unit `percent`; Lethal Venom has both
  `VenomBuildupPerShot` and `BuildUpPerShot`; Heavy Barrage's `IntervalRampUpStart`/`IntervalRampUpTime` are unexplained.
- **Open questions (need a ruling or a wiki source):** Nox Nostra's bats per target; Rat Swarm's rats per target and how long
  they stay; Djinn's Mark's trigger (what applies a mark, how often); Flow State and Vexing Bolt's growth with flight time
  (and whether Flow State's trail and flick both hit); Slam Fire's `Damage` 40; Boot Kick's bonus trigger (the kick or
  Silver's next hit). Also open: Petrifying Bola's `PetrifyDamage` (added or instead), Storm Cloud's lightning strike, Aura of
  Suffering's hold time and climb, Leech Therapy's leeches per target, Lil Helpers' `Damage`, Assassinate's low-health bonus
  shape.
- **To review:** in Best build (Full, fight 10 s), Bebop's and Lady Geist's ability parts jump from about 0.4k–2.4k to
  about 21k–24k, chiefly Hyper Beam (an 11 s channel counted in full, A139/A140) and Life Drain. With these, Bebop's and
  Geist's "Any" builds go spirit-heavy. Worth checking against play before shipping.
- **Stage 2 (own plan):** AE6 charges, AE2 weapon and melee scales (after the Puddle Punch R10 fix), AE7 products and percent
  bonuses, AE8 target-health interpolation, AE10 percent-of-health hits and executes. Unblocks 8 AE2 abilities, Heavy
  Barrage and the "Not counted" parts of most partial curations.
- **Stage 3 (own plan):** AE5 ability modifiers with the M40.5 bound extension (7 buff-only abilities and most buff parts),
  AE3 weapon-fire abilities, AE4 timed proc windows, AE9 per-bullet stacks and ability-owned bullet procs.

### 2026-12-02: Lane mode (branch `lane-mode`, not merged)
- Lane tab: pick a partner and one or two lane enemies, get items ranked by a kill-time trade with deadlock-api match win
  rates beside them (docs/specs/lane-mode.md, A125-A133, M41).
  - Engine: lane inputs (partner, enemies, enemy-output debuffs) and `laneTrade` (M41).
  - Curation: 5 enemy-debuff items (incl. Disarming Hex, A131).
  - Match data module: win rates for items bought by 10:00 vs an enemy in the same lane; "few games" under 200.
  - Recommender: pruned tier search (A133), suggested buy and ranked table.
  - Web: Lane tab (`apps/web/src/lane/`), run in a worker.

### 2026-12-02: Always-on only (branch `always-on-only`, not merged)
- Best build option that scores with every condition off; ramps averaged over the window (docs/specs/always-on-only.md,
  plan docs/plans/2026-12-02-always-on-only.md, A124). `scoringView` (packages/optimiser) gives one "conditions off" copy of
  the dataset and request that `optimise`, the bound, the result card, buy order and item cards all score on, so "Proven
  best" covers it; brute-force soundness tests run with the option on.

### 2026-12-01: Build optimiser and UI overhaul (branch `build-optimiser`)
- **Shipped:**
  - `packages/optimiser`: two-phase search (greedy with exhaustive tiers, then branch-and-bound with a proof bound, M40),
    measures Fight T s, Sustained DPS incl. procs (named Weapon DPS until the final review) and Full combo, min green items, locks and excludes, EHP (M39), buy order, item
    cards, Keep proving. Assumptions A121–A123, mechanics M38–M40.
  - Best build tab in the web app, run in a worker, built on the new design system (U1–U6).
  - Bound soundness fixes with a randomised property test (700 problems, 0 violations).
- **Acceptance (`packages/optimiser/test/acceptance.test.ts`, run with `DBM_SLOW=1`):** asserts the 9 Lane cases proven
  within 10 s at min green 3, every result legal and no worse than phase 1, proven = brute force on small problems, and
  wall time within limit + max(10%, 500 ms). Early to Full are reported, not asserted.
- **Acceptance target "proven within 10 s for Lane, Early and Mid" NOT MET: 9/27 (Lane only) at min green 3; 15/27 at
  min green 0** in the final run (21/27 in the Task 4 fix-round run on a quiet machine). The Mid weapon and combo cases sit
  near the 10 s limit, and the final run was on a machine that stalled (several rows show 200 to 1,000 s wall time, so
  their gaps are looser than a quiet run gives). Late and Full: 0/18 proven at min green 3.
- **Min green 3, 10 s limit** (rows with seconds above 11 were stalled by the machine, not by the code; the values and
  gaps of those rows are pessimistic):

| Hero | Measure | Stage | Proven | Gap % | Seconds | Value |
|---|---|---|---|---|---|---|
| Infernus | fight 10 s | Lane | yes | - | 0.23 | 789.1 |
| Infernus | weapon | Lane | yes | - | 0.13 | 33.3 |
| Infernus | combo | Lane | yes | - | 0.08 | 450.4 |
| Haze | fight 10 s | Lane | yes | - | 0.14 | 389.7 |
| Haze | weapon | Lane | yes | - | 0.15 | 31.3 |
| Haze | combo | Lane | yes | - | 0.06 | 71.6 |
| Abrams | fight 10 s | Lane | yes | - | 0.13 | 696.1 |
| Abrams | weapon | Lane | yes | - | 0.10 | 37.4 |
| Abrams | combo | Lane | yes | - | 0.07 | 310.3 |
| Infernus | fight 10 s | Early | no | 598.7 | 9.76 | 2330.2 |
| Infernus | weapon | Early | no | 22.7 | 9.77 | 150.1 |
| Infernus | combo | Early | no | 311.9 | 9.76 | 1961.6 |
| Haze | fight 10 s | Early | no | 862 | stalled | 1631.7 |
| Haze | weapon | Early | no | 43.8 | stalled | 144.6 |
| Haze | combo | Early | no | 371.5 | stalled | 944.3 |
| Abrams | fight 10 s | Early | no | 714 | stalled | 2721.7 |
| Abrams | weapon | Early | no | 26.3 | 9.77 | 166.5 |
| Abrams | combo | Early | no | 404.3 | 9.76 | 1849.6 |
| Infernus | fight 10 s | Mid | no | 1360.3 | 10.05 | 3628.8 |
| Infernus | weapon | Mid | no | 112.8 | 9.81 | 300.8 |
| Infernus | combo | Mid | no | 516.3 | stalled | 2913.2 |
| Haze | fight 10 s | Mid | no | 1858.7 | stalled | 2744.4 |
| Haze | weapon | Mid | no | 152.6 | stalled | 324.4 |
| Haze | combo | Mid | no | 683.9 | stalled | 1372.5 |
| Abrams | fight 10 s | Mid | no | 1070.9 | 9.76 | 4921.4 |
| Abrams | weapon | Mid | no | 145.6 | 9.79 | 305.3 |
| Abrams | combo | Mid | no | 586.2 | stalled | 2782.9 |

  Late and Full (min green 3): none proven; gaps 935.6% to 1,670.3% for fight, 77.1% to 235.4% for weapon, 144.5% to 405.4%
  for combo (full table in `.superpowers/sdd/2026-12-01-build-optimiser/task-8-report.md`).
- **What would close the gap:** a joint relaxation for the ability rows in combo and fight. Today the bound adds each
  ability's best tier and each item's best contribution separately; the weapon measure has a tangent bound (M40.10) that
  couples them, but combo and fight do not. The green quota is the other obstacle for weapon and combo (21/27 with none).
- **Deferred (ledger "minor" lines):**
  - Task 1: EHP has no barriers or shields; alt fire excluded from fight (say so in the results text); spin-up starts at max
    rate; DoT cut-off proportional; extra-cast DoTs counted in full; equality-test gaps; fightDamage computed twice for unset ramps.
  - Task 4: incumbent re-scored twice on Keep proving; phase 2 can return an unverified incumbent when nothing feasible is
    found; gap refinement only in a 150 ms window (loose but valid); the worker sums `elapsedMs` across Keep-proving runs.
  - U4: "Sustained DPS" label lost "weapon"; sticky-column tooltips never flip up; 2 s delta flashes on hero switch;
    Charts.tsx hex copies of tokens; `useFitsWindow` hard-codes a gap; Results.tsx is 512 lines; a scrollIntoView stub
    without try/finally; no test for procs cards hidden at procs = 0.
  - U6: cancelling an extension disables Keep proving; the worker dataset chunk is a second 1 MB copy.
- **Ideas still open:** a fight (T) card in the Build tab Results so the optimiser's fight number can be checked after Open;
  the Lane-phase recommender (hero, partner, two enemy laners, with deadlock-api matchup data); the per-item
  category-threshold jumps beyond the cards now shown.
- **Not merged or pushed.**


### 2026-11-26: Step 1 discovery
- Found the wiki is MediaWiki 1.46 with JSON data pages (`Data:HeroData.json`, `Data:AbilityData.json`, `Data:ItemData.json`, `Data:AbilityCards.json`, `Data:ItemCards.json`, `Data:ItemInvestmentData.json`, `Data:SoulUnlockData.json`, `Data:LatestUpdate.json`), written by the Deadbot datamining bot. Ingestion fetches these with `action=raw`; no HTML scraping.
- Licence: CC BY-NC-SA 4.0. robots: allow, `ai-train=no`. Cloudflare challenged one large API query, so the fetcher must detect challenges and fail loudly.
- The community API moved from `assets.deadlock-api.com` (no longer resolves) to `api.deadlock-api.com/v1/assets/*`. Spot checks agree with the wiki.
- Main risk: ability and proc-item damage semantics need a hand-curated profile layer (about 80 abilities and 40 items).
- Proposed adding `packages/schema` (shared zod + types).
- Environment: Node 25.9, npm 11.12. **pnpm not installed. Not a git repo.**

### 2026-11-26: Discovery revised with user decisions
- Roster = heroes with a release date in `Data:HeroReleases.json` (44, including Baba and Violet). HeroData's `InDevelopment` flag is stale, so it's ignored.
- Freshness verified: the latest patch (Nov 24) made no balance changes. Cross-check against deadlock-api build 6868 found 0 real mismatches across 44 heroes, 161 items and 176 abilities (2,865 values); the only differences were unit conversions.
- Wiki image naming verified. Images are downloaded at ingest time into `apps/web/public/img/`.

### 2026-11-26: Step 2 schemas and interfaces
- Installed pnpm 12.23 globally; `git init -b main` (nothing committed yet). Workspace: `packages/*`, `apps/*`. Strict TS via `tsconfig.base.json`. Packages are source-first (`exports: ./src/index.ts`), so there's no build step.
- **`packages/schema`** (zod 4.6):
  - `common.ts`: ScaledValue, Scale (raw scale types kept verbatim), Unit, Prop, ValueRef, ModelStatus
  - `hero.ts`, `ability.ts`, `item.ts`
  - `effects.ts`: StatKey, Modifier, ConditionDef, and DamageProfile (instant / dot / pulse / percent_health / on_hit_proc / build_up)
  - `dataset.ts`: Dataset with referential-integrity checks, so a patch that renames a key fails loudly
  - `engine-api.ts`: BuildInput, BuildReport, trace types, sweeps, EngineApi
  - `share.ts`: URL hash format
  - `citations.ts`
- `packages/engine`: stub exporting `computeBuild` / `sweep` with the locked signatures.
- 15 schema tests pass (realistic Haze / Tesla / Opening Rounds fixture plus loud-failure cases). Typecheck is clean.
- Verified from wiki Lua: boons are linear (`Module:LevelTables`: base + level × count). Investment bonuses are cumulative, with units weapon % / flat SP / health % (`Module:ItemInvestmentTable`).
- Found that ItemCards splits props into Innate / Passive / Active sections and flags `ConditionallyApplied`. Innate stats get mapped automatically; conditional ones go to curation.
- Docs: `docs/mechanics.md` (M1–M13 with pinned revids), `docs/assumptions.md` (A1–A13), `data/LICENSE` (CC BY-NC-SA), `LICENSE` (MIT, code only).
- Subagents defined in `.claude/agents/`: scraper, engine and ui (sonnet); data-qa and deploy (haiku).

### 2026-11-27: Step 3 started
- Step 2 approved.
- Schema change: image fields are now site-relative `/img/{heroes,abilities,items,ui}/...` paths, since images are downloaded at ingest time. Source URLs and sha1s live in `data/images.json`.
- Wrote `docs/specs/ingest.md` and `docs/specs/data-qa.md`.
- Delegated ingestion to a scraper subagent (sonnet, general-purpose type following `.claude/agents/scraper.md`; the custom agent types only load in a new session).

### 2026-11-27: Parallel work, network blocker
- **Network:** this network's Sophos firewall intercepts HTTPS (deadlock.wiki is re-signed by "Sophos SSL CA"). Node and curl reject it, which is correct. We won't disable verification. Live ingest needs either another network or the Sophos root CA via `NODE_EXTRA_CA_CERTS` (the user's or IT's call). The scraper works offline from the discovery cache for now. Images, Lang en descriptions, curation and fresh revisions all wait for a live run.
- Earlier a scraper `find /` (names only) triggered macOS folder prompts. A "stay inside the repo" rule is now in every agent role file.
- Corrected the expected item count: **156** (discovery's 161 was a miscount).
- Added assumptions A14–A17 (scale-type semantics, boon scaling, unapplied weapon/melee scalings, melee %).
- Wrote `docs/specs/engine.md` (Phase A: mechanics plus 10 hand-checked real-data cases R1–R10) and `docs/specs/ui.md` (Phase A: all screens; results tested against a sample report until the engine lands).
- Installed web deps myself (react 19, vite, recharts, vitest, testing-library) so parallel agents don't race on the lockfile.
- Running in parallel: scraper (offline ingest), engine (Phase A), ui (Phase A).

### 2026-11-27: Scraper offline report reviewed
- Verified: 87/87 ingest tests, clean typecheck, `pnpm ingest --offline` makes 0 network requests and writes a valid `data/dataset.json` (2 MB). Summary: 44 heroes, 176 abilities, 156 items. Cross-check: 0 mismatches, 27 unit conversions. `mixedBuilds: true` (6851/6861/6866).
- modelStatus counts. Abilities: auto 65, unmodelled 75, no_damage 36. Items: unmodelled 78, no_damage 78. Curated: 0 (deferred until the live run).
- Fixes sent back:
  - remove the fake Lang `revid 1` metadata;
  - add an explicit key→unit table (fire rate, resists and shred came out `unknown`);
  - correct the bulletSpeed note (it is m/s).
- Engine spec R10 corrected: Lightning Ball is `unmodelled` (DPS with no duration prop), so it's expected in `report.unmodelled` as 136.525.
- Still waiting on the network fix: images, Lang descriptions, curation for Haze/Seven/Infernus and the 9 items, fresh revisions.

### 2026-11-27: Phase A reports reviewed
- **UI Phase A accepted:** 46/46 tests, build OK (app 112 KB gzip, dataset chunk 87 KB gzip). Visually checked in the browser pane: hero picker, builder, item add with investment, hash sync, no console errors. Fix sent: broken shop-tab icon fallback. `ENGINE_LIVE = false` until the engine is approved.
- **Engine Phase A:** 69 passed plus 3 expected-fail. R1–R10 all match the hand-checked values. 0.06 ms per build. 41/44 heroes match the oracle.
  - Root causes of the 3 misses:
    - McGinnis and Victor are spin-up weapons (raw `RoundsPerSecondAtMaxSpin` was dropped). I added `Weapon.spin` to the schema.
    - Warden's spirit scaling lists the same fire-rate effect twice. A8 now says to apply only `roundsPerSecond`.
  - Rulings written into the docs:
    - shred = `|value|` (M8);
    - falloff exceptions by hero key (M6);
    - only assumptions affecting perHit/perUse set `approximate` (engine spec §3.11);
    - reload and hit-once formulas recorded as oracle-verified (M4).
- **data-qa: VERDICT PASS** (offline data). Follow-ups sent to the scraper: unconverted game-unit distances and speeds (detect via the deadlock-api comparison), `AbilityCharges` unit, sentinel values (−1 / 9999), map `spin`.
- Fix rounds are running for the scraper, engine and UI.

### 2026-11-27: Fix rounds landed; engine Phase A ready for approval
- Workspace: typecheck clean, **231 tests pass** (schema 15, engine 76, ingest 94, web 46).
- Engine oracle **44/44**: spin-up weapons and the Warden dedupe fixed. Warden at 35 boons is compared against the exact product, since the linear projection drifts by the cross term.
- Ingest round 2:
  - `Weapon.spin` mapped;
  - 77 game-unit props converted, detected via the API (key-filtered by `isLengthKey`);
  - 577 sentinel props dropped;
  - `AbilityCharges` is now count.
- Demo build verified by hand (Infernus 10 boons, Extended Magazine + Extra Spirit, vs 30/20 resist): weapon 49.8 DPS / 30.9 sustained; Napalm 45.4; Flame Dash 119.0; Concussive Combustion 121.8; melee 50.0 / 115.9.
- Small follow-ups running:
  - engine: owner-name source labels; no citation on base-value trace steps;
  - ingest: convert upgrade deltas for converted keys; `*Angle` keys no longer labelled metres.

### 2026-11-27: Step 4 Phase A approved by the user
- Ingest follow-ups done: 96/96 tests. Upgrade deltas are converted along with their base (one real case: Rat King `RatSwarmWidth` T2). Angle keys are no longer labelled metres.
- UI Phase B started.

### 2026-11-27: UI Phase B reviewed in the browser
- 243 workspace tests pass (schema 15, engine 77, ingest 96, web 55). Typecheck clean.
- Verified in the browser pane via a share link (R3 build): every table and summary number matches the hand-checked values. Engine labels are fixed ("Napalm", "Flame Dash — Damage Per Second").
- Fix round sent to the UI agent:
  - **chart bug**: the sweep is fed an empty/stale build (the engine sweep itself is verified correct);
  - page horizontal overflow from hidden tooltips;
  - breakdown table moved to full width;
  - stray approximate card;
  - tier descriptions show raw keys;
  - y-axis label truncated.

### 2026-11-27: UI Phase B verified; step 6 started
- UI fixes verified in the browser:
  - **chart data now correct** (full combo 357.9 at 10 boons and 370.0 at 13). The root cause was dotted recharts dataKeys.
  - full-width breakdown table;
  - approximate badge in the Results heading;
  - readable tier text;
  - y-axis label.
- I fixed one CSS bug myself: the screen-reader chart table lacked `display:block` in `.srOnly`, which caused 436 px of horizontal overflow. Overflow is now 0. Web tests 58/58.
- Wrote `docs/specs/deploy.md`. The deploy agent (haiku) is doing `_redirects`, the `check`/`release` scripts and the README.

### 2026-11-27: Step 6 done; step 7 final review
- Deploy agent: `apps/web/public/_redirects`, root `check` and `release` scripts, README, deploy.md updated. `pnpm release` passes: typecheck plus 246 tests (schema 15, engine 77, ingest 96, web 58), then the build.
- Production build checked in the browser (`pnpm preview`, :4173):
  - share link gives the correct numbers;
  - footer has the wiki credit, CC licence link, Valve disclaimer and game update date;
  - 0 overflow on desktop and at 375 px mobile;
  - no broken images;
  - a deep path loads the app;
  - a corrupted link shows a friendly toast.
- README reviewed. Fixed one overstatement (images aren't covered by the CC licence; the wiki states none).
- Secret scan of the 145 commit candidates: clean. `.cache`, `dist` and `node_modules` are ignored.
- **Known gaps (all waiting on the live ingest, which is blocked by the Sophos HTTPS interception on the user's network):**
  - no images (text fallbacks work);
  - no ability descriptions;
  - no curated profiles, so every damage number shows "approximate";
  - engine Phase B cases not yet written.
- Polish idea: on mobile, results sit below abilities, items and the shop. A "jump to results" link, or showing results first, would help people opening shared links.

### 2026-11-27: Git and Netlify
- Initial commit `e23f7fc`. The user pushed it to GitHub (`bobbytortia/Deadlock-Builder`) and connected Netlify for git-based deploys, because Netlify Drop didn't accept the drag.
- The first Netlify deploy failed at Initializing (no `netlify.toml`). Added `netlify.toml` (Node 24, `pnpm build`, publish `apps/web/dist`, SPA redirect) in commit `2fbec64` and pushed. **Result of the Netlify retry not yet confirmed.**
- To do: update README and docs/deploy.md for git deploys (push to main → auto-deploy). Proposed an ingest freshness gate after a big game patch (2026-11-27); awaiting the user's go-ahead.

### 2026-11-27: Netlify fix; images via GitHub Actions
- The Netlify deploy failed with `ERR_PNPM_IGNORED_BUILDS` (esbuild). Fixed with `allowBuilds: esbuild: true` in pnpm-workspace.yaml (`2969775`, pushed). Netlify result not yet confirmed by the user.
- The user wants item and hero images. Because the local network blocks the wiki, the ingest moves to GitHub's servers: `.github/workflows/ingest.yml` (manual trigger). It runs ingest, then `pnpm check`, then build, then commits `data/` and `apps/web/public/img/` only on success, and uploads the reports as an artifact.
- Froze `testdata/dataset-2026-11-26.json`. Hand-checked tests (engine R1–R10, web R3 and charts) read it, so patches can't break them. The oracle and parse tests stay on live data.
- Fixed a flaky web hash test (fake timers). 246 tests pass.

### 2026-11-27: GitHub Actions ingest blocked; images from the community API
- Pushed the workflow (`4c3e76c`). Its first run failed: **the wiki's Cloudflare returns 403 to GitHub's runners**. The challenge guard stopped correctly. We won't bypass it, so the wiki ingest must run from a normal connection. The workflow is now useless; proposed deleting it, awaiting the user.
- User decision: **images from the community API** (deadlock-api). It's reachable from this Mac. Coverage: 44/44 heroes, 176/176 abilities, 149/156 items.
  - Spec §7b added: `--images=api` default and an `--images-only` mode.
  - Scraper implementing and running it now. UI agent updating the footer credit.
- Updated `data/LICENSE` and README for the image source, and removed the README's GitHub-Actions update route.

### 2026-11-27: Images landed
- `pnpm ingest --images-only` (deadlock-api) downloaded **420 images** (44 hero cards, 44 hero icons, 176 abilities, 156 items; all webp; 6.8 MB). The 7 items without a shop image use the mod icon.
- 255 tests pass (ingest 104). Verified in the browser: hero cards, item and ability icons, no broken images.
- **Today's patch confirmed:** the live deadlock-api differs from our 2026-11-26 wiki data on 38 damage fields (24 heroes' per-boon bullet damage, Holliday and Mo & Krill clip sizes, Capacitor 43→37, Blood Bomb 90→85…). The site shows pre-patch numbers until a full wiki ingest runs from a normal connection (hotspot/home) after the wiki catches up. The cross-check will refuse mixed data until then.
- The scraper saved the live-API cache at scratchpad `cache-with-live-api`, and re-seeded `.cache` with the consistent 2026-11-26 files.

- Committed and pushed the images; deleted `.github/workflows/ingest.yml` (user OK). Pushing to `main` redeploys Netlify. **User confirmed the deploy is live with images.**

### 2026-11-27: Community builds (branch `community-builds`)
- The user asked for other players' builds, as on Statlocker or Tracklock. Design: docs/specs/community-builds.md. Plan: docs/plans/2026-11-27-community-builds.md. Run subagent-driven: 9 tasks, each with an independent review.
- New package `packages/builds` (normaliser, stage walker, fetching). Ability ids come from deadlock-api in the ingest. `pnpm ingest --builds-only` writes `data/builds.json` (428 builds, 1.9 MB, 183 KB gzipped). The web app has a Community builds tab that is live first, falls back to the snapshot, shows 5 stages by souls, and supports open, compare and share.
- Assumptions A18–A21 added. 335 tests pass. Browser-verified on desktop and at 375 px, including the snapshot fallback.
- Not merged or pushed yet; that waits for the user's OK.

### 2026-12-01: Item effects (branch `item-effects`)
- **Design:** docs/specs/item-effects.md. **Plan:** docs/plans/2026-12-01-item-effects.md. **Classification and
  rulings:** docs/item-effects.md.
- **Run:** subagent-driven, with the curation batches in parallel worktrees (the user asked for parallel).
- **Fixes along the way:**
  - the wiki's Cloudflare challenges `index.php?oldid=…&action=raw` from tools, so the ingest now uses the MediaWiki
    API;
  - 29 damage-relevant unit fixes.
- **Engine:**
  - context conditions, stack ramps, ability filters (ultimate, non-ultimate, slot, charged, exceptUltimate) and
    procDps;
  - % of hit or base-bullet procs, page_chain rates, ramping and compounding DoTs, onTrigger;
  - threshold and accumulating ability triggers, ignoresResist/ignoresAmps, item duration scaling, periodic pulses,
    extra casts, Armor Piercer;
  - magazine-limited procs, ValueRef negate, damage after the triggering hit.
- **Results:**
  - 112 item pages read; 90 items curated, 65 no_damage, 1 unmodelled (Return Fire).
  - Assumptions A23–A30, A40–A47, A60–A67, A80 and A100–A107 added, plus A120; A46, A63 and A104 retired.
  - 622 tests. Browser-checked: item rows, the procs card, and context conditions at 0 m and 20 m.
- **Not merged or pushed;** that waits for the user's OK. Next is project 2, the optimiser (design with the user).

## Ideas from the user (to design with the optimiser, project 2)
- **Lane-phase recommender (2026-12-01):**
  - **Input:** pick your hero, your lane partner and the two enemy laners.
  - **Output:** the best early items (around 3–5k souls), combining two signals:
    - the optimiser's maths against those enemies' real health and resists;
    - deadlock-api matchup data: item-stats with `enemy_hero_ids` and the early-purchase filter, plus lane-matchup-stats.
  - Fold it into project 2 as a "Lane" mode.
- **Survivability:** at least N green items (default 3, 0–4), effective HP shown (from the optimiser design talk).
- **Item breakdown:** per item, when to buy it (stages), what it does, the damage it adds, its effect on abilities, and the category-threshold jumps.

## Next action
- Community builds: final whole-branch review, then merge `community-builds` into main and push, with the user's OK.
1. When the wiki has caught up with the 2026-11-27 patch, run a live full `pnpm ingest` from a normal connection (hotspot or home), then data-qa.
2. Scraper curation for Haze, Seven, Infernus and the 9 items (Tesla Bullets, Toxic Bullets, Mystic Shot, Headshot Booster, Opening Rounds, Spirit Strike, Mystic Burst, Intensifying Magazine, Escalating Exposure).
3. Engine Phase B cases for the curated heroes; Lang descriptions.
4. `pnpm release`, push to redeploy.
- Proposed, not approved: the ingest freshness gate, a mobile "jump to results" button.

## Decisions
- 2026-11-26: Baba and Violet are in the game. Roster comes from `Data:HeroReleases.json`.
- 2026-11-26: Standard mode only. No Street Brawl, Enhanced or Corrupted data anywhere in the normalised output.
- 2026-11-26: Wiki images are acceptable. Download them at ingest time, credit the wiki and Valve, and fall back to text labels.
- 2026-11-26: Defaults accepted: mixed bot builds → warn and continue; test heroes Haze (gun), Seven (spirit), Infernus (hybrid); MIT for code; pnpm installed; git initialised.
- 2026-11-26: Deploy with **Netlify Drop**: build locally, then drag `apps/web/dist` onto Netlify. No git connection or CLI. Share links use the URL hash. Ship `public/_redirects` as a fallback. Steps are in `docs/deploy.md`.
- 2026-11-26: The wiki must be current. The deadlock-api cross-check runs by default and fails on damage-field mismatches.
