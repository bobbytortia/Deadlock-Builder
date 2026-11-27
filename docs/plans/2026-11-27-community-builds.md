# Community Builds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Community builds tab that lists a hero's most-played builds from deadlock-api.com, shows calculator numbers at five
soul stages for each build, and opens any stage in the calculator.

**Architecture:**
- A new pure package `packages/builds` holds the normaliser, the stage walker and the fetch logic, with fetch injected.
- The web app and the ingest both use it.
- The web app fetches live, with `data/builds.json` (written by `pnpm ingest --builds-only`) as the fallback.
- Stage numbers come from the existing engine, using the My build tab's settings.

**Tech Stack:** pnpm workspaces, TypeScript strict, zod 4, vitest, React 19 + Vite, recharts.

**Spec:** [docs/specs/community-builds.md](../specs/community-builds.md). Read it first; this plan argues from it.

## Global Constraints

- **Stay inside the repo:** no file access outside `/Users/ethanharry/Deadlock builder tool`.
- **API base:** `https://api.deadlock-api.com`. Use only the two endpoints in spec §5.1.
  - Take the top **10** builds by `matches`.
  - Use `min_matches=100`, and a window of 14 days or "since patch" (`meta.gameUpdate`).
- **Privacy:** never keep `author_account_id` or any other author field past normalisation.
- **Untrusted text:** player text is plain text only.
  - Names are trimmed to 80 characters and descriptions to 500.
  - Never use `dangerouslySetInnerHTML`, and never turn player text into links.
- **Ability order encoding** (observed on build 256053, recorded as assumption A21):
  - `currency_type: 2` is an unlock (`delta: -1`);
  - `currency_type: 1` spends ability points, with `delta = −tier cost` (−1, −2 or −5);
  - entries after all four abilities reach tier 3 are no-ops.
- **Stages:**

  | Id | Label | Souls |
  |---|---|---|
  | `lane` | Lane | 3000 |
  | `early` | Early | 9000 |
  | `mid` | Mid | 18000 |
  | `late` | Late | 32000 |
  | `full` | Full | 48600 |

  - Boons, unlocks and points come from the last `levels` row with `souls ≤ stage souls`.
- **Optional-category regex:** `/option|situational|alternative|\balt\b|swap|counter|if /i`.
- **Slots:** 12 maximum. A sell refunds 50% of the item's `cost` (assumption A20 until the wiki's Items page is cited).
- **Approximate badge:** the staging assumptions (A18–A21) never set the engine's `approximate` flag. They show only as
  the "estimated timing" note.
- **Live fetch:**
  - at most 4 requests in flight;
  - 8-second timeout per request;
  - a cache in memory and `sessionStorage`, kept for 1 hour, where every storage access is wrapped in try/catch.
- **Lazy loading:** the panel, recharts and `builds.json` load only when the Community builds tab opens.
- **Credit (footer and panel):** "Community builds and win rates from deadlock-api.com (in-game build browser and match
  data)."
- **Approval:** commit after each task; push only with the user's OK.

## Review Focus

1. **A hero with no builds in the window** (new hero, or "since patch" on day one) should show an empty state with a
   "Use last 14 days" button, not an error or a snapshot switch. *Test in Task 6.*
2. **Post-patch item ids missing from our dataset** should be skipped and listed as "not in our data". The stage still
   computes. *Test in Task 4.*
3. **A build whose categories are all optional, or all empty,** should give stages with zero items and a clear "no items
   at this stage" message, with no crash. *Test in Task 4.*
4. **Switching hero while fetches are in flight** must never show the old hero's builds under the new hero; aborted or
   late responses are dropped. *Test in Task 6.*
5. **The API returns 200 with HTML, truncated JSON or the wrong shape, or `sessionStorage` throws.** Bad responses are
   rejected by zod, and the panel falls back to the snapshot. A storage error is ignored. *Tests in Tasks 5 and 6.*

---

### Task 1: Schema (ability ids, community build types, share field)

**Owner:** engine agent.

**Files:**
- Create: `packages/schema/src/community.ts`
- Modify: `packages/schema/src/ability.ts` (add `id`), `packages/schema/src/share.ts` (add `cb`), `packages/schema/src/index.ts` (export)
- Test: `packages/schema/src/__tests__/schema.test.ts`

**Interfaces (produces):**
- `Ability.id: number | null`.
  - zod: `z.number().int().positive().nullable().default(null)`, so the frozen `testdata/dataset-2026-11-26.json`
    still parses.
  - Dataset `superRefine`: non-null ability ids are unique.
- `CommunityBuild` (zod plus type), exactly as in spec §5.2.
  - `language` is a non-negative integer.
  - `updatedAt` is an ISO date string.
  - `categories[].optional` is a boolean.
  - `abilityOrder[].kind` is `'unlock' | 'upgrade'`. There is no cost field, because the walker uses our dataset's tier
    costs.
- `BuildStats = { matches: number; wins: number; windowDays: number }`.
- `CommunityBuildsFile`:
  - `{ meta: { fetchedAt: string; windowDays: 14; source: 'deadlock-api' }, builds: CommunityBuild[] }`;
  - `superRefine`: unique `id`s, and at most 10 builds per `heroId`.
- `ShareableBuild.cb?: { id: number; v: number; s: 'lane'|'early'|'mid'|'late'|'full' }`. `SHARE_VERSION` stays `1`.
- `STAGE_IDS = ['lane','early','mid','late','full'] as const` and `type StageId`.

- [ ] **Step 1: Write failing tests.**
  - `community build round-trips`: a minimal valid build parses.
  - `rejects author fields`: the schema is `.strict()`, so a build with `authorAccountId` fails.
  - `CommunityBuildsFile rejects 11 builds for one hero`.
  - `ability id defaults to null`: the frozen snapshot parses, and `abilities[0].id === null`.
  - `share cb is optional`: an old link without `cb` parses.
  - `share cb is optional`: a link with `cb: {id: 256053, v: 1, s: 'late'}` parses, and `s: 'endgame'` fails.
- [ ] **Step 2:** Run `pnpm --filter @dbm/schema test`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement the schemas above.
- [ ] **Step 4:** Run `pnpm --filter @dbm/schema test && pnpm -r typecheck`. Expected: all PASS.
- [ ] **Step 5: Commit:** `git commit -m "schema: ability ids, community build types, share cb"`.

### Task 2: Ingest writes ability ids

**Owner:** scraper agent.

**Files:**
- Modify: `packages/ingest/src/images-api.ts` (or a new `packages/ingest/src/api-ids.ts`), `packages/ingest/src/pipeline.ts`
- Test: `packages/ingest/test/api-ids.test.ts`

**Interfaces:**
- Consumes `Ability.id` (Task 1).
- Produces `applyApiAbilityIds(d: Pick<Dataset,'abilities'>, apiItems: Json[]): { missing: string[] }`.
  - The API's `/v1/assets/items` list includes abilities. Match on `class_name === ability.key` and take `id`.
  - Both `runPipeline` and `runImagesOnly` call it.
  - Any missing id **fails the run** (`IngestError`), naming the missing keys.
  - If the cached `Data:AbilityData.json` carries an id, the wiki wins, and a disagreement goes into the cross-check
    report.

- [ ] **Step 1: Write failing tests.**
  - `maps ability ids by class_name`: two fake abilities get their ids.
  - `missing id fails loudly`: throws, naming `ability_x`.
  - `wiki id wins and the disagreement is logged`. Only if the cached raw `Data:AbilityData.json` has an id field.
    If it doesn't, say so in spec §3 and drop this test.
- [ ] **Step 2:** Run `pnpm --filter @dbm/ingest test -- api-ids`. Expected: FAIL.
- [ ] **Step 3:** Implement, and wire it into both pipelines.
- [ ] **Step 4:** Run the tests, then `pnpm ingest --images-only`.
  - Expected: the tests PASS.
  - Expected: `data/dataset.json` has 176/176 abilities with non-null unique ids.
  - Verify with `node -e "const d=require('./data/dataset.json');console.log(d.abilities.filter(a=>a.id).length)"`, which
    should print `176`.
- [ ] **Step 5: Commit:** `git commit -m "ingest: ability ids from deadlock-api"`.

### Task 3: `packages/builds`: normaliser

**Owner:** engine agent.

**Files:**
- Create: `packages/builds/{package.json,tsconfig.json}` (named `@dbm/builds`, copying `packages/engine`'s setup),
  `packages/builds/src/normalise.ts` and `packages/builds/src/index.ts`
- Create fixtures, recorded once with `curl` and the descriptive User-Agent:
  - `testdata/community/stats-hero1.json`, from `/v1/analytics/hero-build-stats?hero_ids=1&min_matches=100`;
  - `testdata/community/build-256053.json`, from `/v1/builds?build_id=256053&only_latest=true`;
  - `testdata/community/build-malformed.json`, hand-made with `details` missing.
- Test: `packages/builds/test/normalise.test.ts`

**Interfaces (produces):**
- `normaliseBuild(raw: unknown, stats: BuildStats | null): CommunityBuild | null`.
  - It takes one element of the `/v1/builds` array, validates it with a private zod schema of the API shape, and maps it
    to `CommunityBuild`.
  - It returns null when the shape is invalid.
- `topBuildIds(rawStats: unknown, n = 10): Array<{ id: number; stats: Omit<BuildStats,'windowDays'> }>`. It sorts by
  `matches` descending and throws `CommunityDataError` when the shape is invalid.
- `isOptionalCategory(name: string): boolean`, using the regex from Global Constraints.
- `class CommunityDataError extends Error`.

- [ ] **Step 1: Write failing tests.**
  - `normalises build 256053`:
    - `name === 'SN|P3R : Molten Fury'` and `heroId === 1`;
    - 10 categories, the first being `{name:'1. Early', optional:false}` with 9 items;
    - `'Early Options'` and `'Good Gun Options'` are optional, `'2. CORE'` is not;
    - `abilityOrder.length === 28`, the first entry's `kind` is `'unlock'` and the second's is `'upgrade'`.
  - `drops author fields`: `JSON.stringify(result)` contains neither `author` nor the author account id. Assert that the
    fixture's `author_account_id` value is absent.
  - `trims text`: a 200-character name becomes 80 characters.
  - `malformed build returns null`.
  - `topBuildIds sorts by matches and caps at 10`: the first id is `256053` with `matches === 249431`.
  - `topBuildIds throws on HTML`: input `'<html>'` throws `CommunityDataError`.
- [ ] **Step 2:** Run `pnpm --filter @dbm/builds test`. Expected: FAIL.
- [ ] **Step 3:** Implement. Add `@dbm/builds` to the pnpm workspace; the existing glob already covers it.
- [ ] **Step 4:** Run `pnpm --filter @dbm/builds test && pnpm -r typecheck`. Expected: PASS.
- [ ] **Step 5: Commit:** `git commit -m "builds: normaliser with recorded fixtures"`.

### Task 4: `packages/builds`: stage walker

**Owner:** engine agent.

**Files:**
- Create: `packages/builds/src/stages.ts`
- Test: `packages/builds/test/stages.test.ts`, which uses a small synthetic dataset built in the test plus
  `SNAPSHOT_DATASET` for the real build

**Interfaces:**
- Consumes `CommunityBuild` and `StageId` (Task 1), `Dataset` and `AbilityState`.
- Produces:
  ```ts
  STAGES: ReadonlyArray<{ id: StageId; label: string; souls: number }>   // table in Global Constraints
  levelAtSouls(levels: Dataset['levels'], souls: number): Dataset['levels'][number]
  interface Stage {
    id: StageId; souls: number; boons: number;
    items: string[];                       // item keys, slot order, ≤ 12
    abilities: [AbilityState, AbilityState, AbilityState, AbilityState];
    spent: number;
    unknownItemIds: number[];              // ids not in the dataset, de-duplicated
    abilityOrderUnavailable: boolean;
  }
  interface WalkOptions { includeCategories?: ReadonlySet<string> } // optional categories the user switched on
  walkStages(dataset: Dataset, build: CommunityBuild, opts?: WalkOptions): { stages: Stage[]; skippedCategories: string[] }
  ```
- The rules are spec §6.2 steps 1–5, as amended inline:
  - **Buying:** stop at the first item that's unaffordable; don't skip ahead.
  - **Components:** an upgrade replaces its component's slot, at cost minus the component's cost. Otherwise the item
    takes the first empty slot.
  - **Duplicates:** an already-owned item is skipped, as is an item that is a component of one already owned.
  - **Selling when full:** sell the owned item with the lowest `tier` that isn't a component of the incoming item, the
    earliest bought on a tie. Refund `floor(cost / 2)`; the new item takes that slot.
  - **Ability slots:** map each ability id to a slot through `hero.abilityKeys` and `Ability.id`.
  - **Ability fallback:** if any order id is unknown for this hero, or `Ability.id` is null, set
    `abilityOrderUnavailable = true`. Then unlock slots 1, 2, 3 and 4 in order up to the unlock budget, with no upgrades.
  - **Upgrade costs:** use `ability.upgrades[tier].cost` from our dataset, not the API's `delta`.

- [ ] **Step 1: Write failing tests.**
  - `levelAtSouls matches the spec table`: 3000→6, 9000→14, 18000→23, 32000→29 and 48600→35 boons.
  - `buys in order until the budget runs out`: synthetic items A (500), B (800) and C (300) at budget 1300 own `[A, B]`.
    It does not own C, so it stops rather than skipping ahead.
  - `upgrade replaces its component in place`: A (500) is a component of D (1250), and owning `[A, B]` then buying D
    gives `[D, B]` with spent 1250 + 800.
  - `sells the lowest tier when full`: 12 owned items with one tier-1 item at slot 4, then a 13th item. Slot 4 is
    replaced and refunds `floor(cost / 2)`.
  - `unknown item ids are skipped and listed`: id 999 is in `unknownItemIds`, and the stage still has its other items.
    *(Review Focus 2.)*
  - `all-optional build gives empty stages`: categories `['Good Gun Options']` give 5 stages with `items: []` and no
    throw. *(Review Focus 3.)*
  - `includeCategories turns an optional category on`.
  - `ability order follows unlock and upgrade with budgets`: with the synthetic levels at Lane (1 unlock, 1 point),
    order `[unlock a1, upgrade a1 (1), unlock a2]` gives `[1, 'locked', 'locked', 'locked']`.
  - `ability order falls back when ids are unknown`: `abilityOrderUnavailable === true`, and the unlocks are by slot.
  - `real build 256053 (snapshot dataset)`: the hand-checked items, boons and abilities at all 5 stages.
    - The engine agent derives them by hand from the fixture and the dataset, and writes the derivation as a comment
      table in the test.
    - The orchestrator checks that table before approving.
- [ ] **Step 2:** Run `pnpm --filter @dbm/builds test -- stages`. Expected: FAIL.
- [ ] **Step 3:** Implement `walkStages` and `levelAtSouls` in `stages.ts`. Mark each rule with `// ASSUMPTION(A18..A21)`
  where it applies.
- [ ] **Step 4:** Run `pnpm --filter @dbm/builds test`. Expected: PASS.
- [ ] **Step 5: Commit:** `git commit -m "builds: stage walker"`.

### Task 5: `packages/builds`: fetching top builds

**Owner:** engine agent.

**Files:**
- Create: `packages/builds/src/fetch.ts`
- Test: `packages/builds/test/fetch.test.ts`

**Interfaces (produces):**
```ts
type Getter = (url: string, signal?: AbortSignal) => Promise<unknown>; // returns parsed JSON or throws
type BuildWindow = { kind: 'days'; days: 14 } | { kind: 'sincePatch'; sinceIso: string }
fetchTopBuilds(heroId: number, window: BuildWindow, get: Getter, opts?: { signal?: AbortSignal; concurrency?: number /* 4 */ }):
  Promise<{ builds: CommunityBuild[]; failedIds: number[] }>
statsUrl(heroId: number, window: BuildWindow, nowMs: number): string
buildUrl(buildId: number): string
```
- `windowDays` for "since patch" is `ceil((now − sinceIso) / 1 day)`.
- A stats failure throws `CommunityDataError`. A single build's failure goes into `failedIds`.
- Results keep the stats order.

- [ ] **Step 1: Write failing tests.**
  - `statsUrl` exactly equals
    `https://api.deadlock-api.com/v1/analytics/hero-build-stats?hero_ids=1&min_matches=100&min_unix_timestamp=<now−14d>`
    for a fixed `nowMs`.
  - `fetches the top 10, at most 4 in flight`: a fake getter records the peak concurrency, which is ≤ 4.
  - `one failed build goes to failedIds`.
  - `HTML from stats throws CommunityDataError`. *(Review Focus 5.)*
  - `abort stops further requests`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement with a simple worker pool; there are no new dependencies.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Commit:** `git commit -m "builds: fetch top builds"`.

### Task 6: Ingest snapshot (`--builds-only` / `--no-builds`)

**Owner:** scraper agent.

**Files:**
- Modify: `packages/ingest/src/cli.ts` (flags plus usage text), `packages/ingest/src/pipeline.ts`
- Create: `packages/ingest/src/builds.ts`
- Test: `packages/ingest/test/builds.test.ts`

**Interfaces:**
- Consumes `fetchTopBuilds` (Task 5), with a `Getter` built on the ingest's `HttpClient`: rate-limited, cached,
  descriptive User-Agent, and the same deadlock-api host settings as the image download.
- Produces `runBuildsOnly(paths, log): Promise<{ heroes: number; builds: number; failed: number[] }>`.
  - It writes `data/builds.json`, valid as `CommunityBuildsFile`, atomically: a temporary file, then validation, then a
    rename.
  - The full `pnpm ingest` runs it unless `--no-builds` is given.
  - A hero with 0 builds is fine and is logged.
  - The run fails only when every hero fails.

- [ ] **Step 1: Write failing tests.**
  - `writes a valid builds.json from fixtures` (fake getter).
  - `hero with no builds is logged, not fatal`. *(Review Focus 1, ingest side.)*
  - `all heroes failing throws`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement, and add the flags to `KNOWN` and the usage text.
- [ ] **Step 4:** Run the tests, then `pnpm ingest --builds-only`.
  - Expected: `data/builds.json` covers 44 heroes, has at most 440 builds and is under 600 KB.
  - Check its size with `ls -l data/builds.json`.
- [ ] **Step 5: Commit:** `git commit -m "ingest: community builds snapshot"`.

### Task 7: Web data layer

**Owner:** ui agent.

**Files:**
- Create: `apps/web/src/community/source.ts` and `apps/web/src/community/useStages.ts`
- Test: `apps/web/src/test/community-data.test.tsx`

**Interfaces:**
- Consumes `fetchTopBuilds`, `walkStages`, `STAGES`, `runEngine` and `BuildState`.
- Produces:
  ```ts
  type Source = { kind: 'live'; fetchedAt: number } | { kind: 'snapshot'; fetchedAt: string } | { kind: 'error'; message: string }
  useCommunityBuilds(heroId: number, window: BuildWindow): { status: 'loading'|'ready'; source: Source; builds: CommunityBuild[]; failedIds: number[]; retry(): void }
  stageSettings(left: BuildState, dataset: Dataset): Pick<BuildState,'conditions'|'combat'|'target'> // only global conditions (ids in dataset.globalConditions)
  useStageReports(build: CommunityBuild, settings, include: ReadonlySet<string>): { stages: Stage[]; skipped: string[]; reports: Record<StageId, ReportState> }
  useLateSummary(builds: CommunityBuild[], settings): Record<number, BuildReport['summary'] | null> // computed one build per idle tick
  ```
- **Live first.** The snapshot (`import('@data/builds.json')`, filtered by `heroId`) is used when the live stats call
  throws or times out (8 s), or when every build fails.
- **Empty is not an error.** Zero builds from a successful live call returns `ready` with no builds, not the snapshot.
- **Cache:** in memory plus `sessionStorage` under the key `cb:v1:{heroId}:{window}`, kept for 1 hour. Every storage
  access is wrapped in try/catch.
- **Hero switching:** an `AbortController` per hero/window; responses for an old key are dropped.

- [ ] **Step 1: Write failing tests** (mocked `fetch`, fake timers).
  - `live success gives source live`.
  - `stats failure falls back to the snapshot`.
  - `both fail gives an error and retry refetches`.
  - `zero builds is ready and empty, not snapshot`. *(Review Focus 1.)*
  - `switching hero drops the late response`: hero A's response resolves after hero B is selected, and the builds are
    B's. *(Review Focus 4.)*
  - `sessionStorage throwing is ignored`. *(Review Focus 5.)*
  - `stage numbers equal the calculator`: `useStageReports` at Late, then loading that stage into a `BuildState` and
    calling `runEngine`, gives an identical `summary`.
- [ ] **Step 2:** Run `pnpm --filter @dbm/web test -- community-data`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Commit:** `git commit -m "web: community builds data layer"`.

### Task 8: Web UI: tab, list, stages, chart, open, compare, share

**Owner:** ui agent.

**Files:**
- Create: `apps/web/src/community/CommunityPanel.tsx` (lazy), `BuildCard.tsx`, `StageStrip.tsx` and `StageChart.tsx`
- Modify:
  - `apps/web/src/components/Builder.tsx`: the **My build | Community builds** tab; the panel is loaded with
    `lazy(() => import('../community/CommunityPanel'))`.
  - `apps/web/src/state/build.ts`: `BuildState.origin?: { id: number; v: number; s: StageId; name: string | null; edited: boolean }`.
    `load` sets it, and any later edit sets `edited: true`.
  - `apps/web/src/state/share.ts`: encode and decode `cb` from `origin`.
  - `apps/web/src/components/BuilderHeader.tsx`: the "Based on" / "Started from" label.
  - `apps/web/src/components/Footer.tsx`: the credit.
  - `ui.module.css`.
- Test: `apps/web/src/test/community-ui.test.tsx`

**Behaviour:** spec §7 as amended.
- **Rows** render as soon as the stats arrive. Late numbers fill in as they're computed. A failed build's row reads
  "couldn't load this build".
- **Expand** shows the stage strip:
  - each stage has its items as icons, boons, ability tiers, weapon DPS, sustained DPS, full combo damage, spirit power
    and weapon damage %, plus the engine's approximate badge;
  - "no items at this stage" appears when a stage is empty;
  - "Skipped: … [include]" lists optional categories, unknown item ids ("not in our data"), and "ability order
    unavailable" when flagged;
  - an "estimated timing ⓘ" tooltip lists A18–A21.
- **Open** dispatches `{type:'build', side:'left', action:{type:'load', state}}`, switches to My build and shows the
  toast from spec §7.
- **Compare…** lets you pick two stages, then `replace`s the app state with `mode:'compare'` and both sides, each with
  its `origin`.
- **Header:**
  - "Live · updated N min ago", or "Snapshot from {date}", or an error with Retry;
  - a "Last 14 days / Since patch" select, disabled on the snapshot;
  - the "Use last 14 days" button in the empty state;
  - with "since patch" and fewer than 3 builds, a note with the same button.
- **Mobile (< 768 px):** stages stack, with no horizontal page scroll.

- [ ] **Step 1: Write failing tests.**
  - `tab switch lazy-loads the panel and My build still works when fetch rejects`.
  - `rows show matches, win rate and the late DPS`: for the fixture, it shows `249,431 matches` and `50.3%`.
  - `open stage loads it into the calculator`: the builder shows the same weapon DPS as the stage card.
  - `cb round-trips`: encode, then decode, keeps `{id, v, s}`; an edit then shows "Started from community build".
  - `author id never in the DOM`: `document.body.innerHTML` doesn't contain the fixture's author id.
  - `player text is not HTML`: the name `<img src=x onerror=alert(1)>` renders as text, with no `img` element.
  - `compare from two stages opens compare mode with both labels`.
- [ ] **Step 2:** Run `pnpm --filter @dbm/web test -- community-ui`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm check`. Expected: every test and typecheck PASS.
- [ ] **Step 5: Verify in the browser pane.**
  - Use `pnpm dev` with Infernus: the live list appears, a stage expands, open works, and compare works.
  - Repeat at 375 px wide.
  - Block `api.deadlock-api.com` in the test: the snapshot label appears.
- [ ] **Step 6: Commit:** `git commit -m "web: community builds panel"`.

### Task 9: Docs, data-qa, release

**Owner:** orchestrator, plus the data-qa agent.

**Files:** `docs/assumptions.md` (A18 buy-as-you-go in author order, A19 optional-category regex, A20 50% sell refund
until cited, A21 ability-order encoding), `docs/mechanics.md` (a note that stages use `levels` per M-ref), `README.md`
(community data section, `--builds-only` and `--no-builds`, the licence line for community data), `docs/progress.md`.

- [ ] **Step 1:** Write the doc changes.
- [ ] **Step 2:** Run data-qa on `data/builds.json`. It reports unknown item ids per hero, builds whose stages are all
  empty, and builds with `abilityOrderUnavailable`. Expected: no build has every stage empty.
- [ ] **Step 3:** Run `pnpm release`. Expected: typecheck, tests and build all PASS.
- [ ] **Step 4: Commit:** `git commit -m "docs: community builds"`. Ask the user before pushing.
