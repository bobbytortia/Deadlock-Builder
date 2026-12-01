# Build Optimiser Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A **Best build** tab that finds the highest-damage item and ability build for a hero and soul budget, under
the user's chosen measure and a minimum number of green items. The result is proven optimal (or shown with its gap),
together with a buy order and a per-item breakdown.

**Architecture:**
- **Engine:** gains `fightDamage`, measure and EHP helpers, and a fast tier-variant path.
- **Search:** a new pure package `packages/optimiser` builds the search problem, runs phase 1 (greedy plus local search)
  and phase 2 (branch-and-bound with a validated optimistic bound), and produces the buy order and breakdown.
- **Web:** the app runs it in a Web Worker and renders the tab, reusing the community-builds stage strip.

**Tech Stack:** pnpm workspaces, TypeScript strict, zod 4, vitest, React 19 + Vite (module workers).

**Spec:** [docs/specs/build-optimiser.md](../specs/build-optimiser.md). Read all of it; §6.6 holds the binding decisions.

## Global Constraints

- **Repo:** stay inside `/Users/ethanharry/Deadlock builder tool`. TS strict. Tests first. Commit per task. Push only
  with the user's OK.
- **Scoring:** every build is scored by the engine: `computeBuild`, or `computeTierVariants`, which must give results
  identical to `computeBuild`. There is no second damage model.
- **Measures:**
  - **weapon** = `weaponSustainedDps + procSustainedDps`;
  - **combo** = `fullComboDamage`;
  - **fight(T)** = `fightDamage(dataset, input, T)`, with T in [3, 30] s, default 10. It's an ideal single-target
    rotation: the weapon fires for all of T, casts take no time, casts start at t = 0 and repeat per cooldown, melee
    and extra targets are excluded. This is an assumption.
- **Build rules:**
  - at most **9 slots below 18,000 souls** and **12 from 18,000** (assumption);
  - total listed cost ≤ souls;
  - no item together with its component;
  - no duplicates;
  - exclude `modelStatus: 'unmodelled'` items;
  - locks and excludes are honoured;
  - at least N green (vitality) items, with N from 0 to 4, default 3;
  - boons and ability points come from the souls via `levelAtSouls` (packages/builds).
- **Survivability:**
  - EHP = maxHealth × (w / (1 − bulletResist) + (1 − w) / (1 − spiritResist)), plus barriers and shields where the
    data has them;
  - w defaults to 0.5;
  - healing and lifesteal are ignored (assumption).
- **Proof:**
  - 10 s by default, with "Keep proving" adding 30 s at a time up to 120 s;
  - **proven within 10 s for Lane, Early and Mid** on the benchmark set (Infernus, Haze, Abrams × all three measures,
    min green 3);
  - Late and Full may end with a gap, shown as "within X% of the best possible", X = (bound − best) / best × 100,
    rounded up to 0.1.
- **Bound validity:** U(P) is at least the optimum over all valid completions of P, always. That's checked by
  brute-force tests that include penalty items, an amp item and investment thresholds.
- **Infeasible inputs** return `{ status: 'infeasible', reason }`. The green minimum is never relaxed silently.
- **Assumptions:** new ones start at **A121** and go in docs/assumptions.md. New engine behaviour gets an M-section in
  docs/mechanics.md.
- **Share links:** optimiser settings go in an optional hash field `o`. Existing links stay unchanged.

## Review Focus

1. **A build opened from the optimiser shows exactly the optimiser's numbers in the calculator** (same conditions,
   target and tiers). *Test in Task 7.*
2. **Small or odd budgets:**
   - 800 souls, or a budget too small for N green items → infeasible with a reason;
   - exactly 18,000 souls → 12 slots.

   *Tests in Task 2.*
3. **Heroes with no damaging abilities unlocked at Lane, and spin-up or alt-fire weapons:** all three measures stay
   finite and the search still returns a build. *Test in Task 1.*
4. **Cancel or "Keep proving" while the search is running** never leaves the UI stuck, and a stale result for an old
   hero never replaces the current one. *Test in Task 6.*
5. **Locking an item that's a component of another locked item, or locking more items than there are slots** →
   infeasible with a reason. *Test in Task 2.*

---

### Task 1: Engine: measures, fightDamage, EHP, tier variants

**Owner:** engine.

**Files:**
- Create: `packages/engine/src/fight.ts`, `packages/engine/src/measures.ts`
- Modify: `packages/engine/src/index.ts` (exports), `packages/schema/src/engine-api.ts` (types), `docs/mechanics.md`
  (M38 fight window, M39 EHP), `docs/assumptions.md` (A121 ideal rotation, A122 EHP ignores sustain, A123 slots by
  souls)
- Test: `packages/engine/test/measures.test.ts`

**Interfaces (produces):**
```ts
type MeasureKind = 'fight' | 'weapon' | 'combo';
interface MeasureSpec { kind: MeasureKind; windowSeconds?: number } // fight requires windowSeconds in [3, 30]
fightDamage(dataset: Dataset, input: BuildInputDraft, windowSeconds: number): { total: number; bySource: Record<string, number> };
measure(dataset: Dataset, input: BuildInputDraft, spec: MeasureSpec): number;
effectiveHp(dataset: Dataset, input: BuildInputDraft, bulletShare?: number /* 0.5 */): { ehp: number; maxHealth: number; bulletResistPct: number; spiritResistPct: number };
computeTierVariants(dataset: Dataset, base: BuildInputDraft, tierSets: ReadonlyArray<BuildInput['abilities']>): BuildReport[]; // identical to computeBuild per set
```

- [ ] **Step 1: Write failing tests**, each with a hand-computed comment derivation:
  - `fight: weapon-only hero` — the weapon over T = 10 equals `weaponSustainedDps × 10`, or the exact
    magazine/reload timeline if it's implemented. Assert whichever the code documents, as the exact value.
  - `fight: ability with cooldown 4 s over T = 10` — 1 + floor(10 / 4) = 3 casts.
  - `fight: DoT cut off by the window` — a 6 s DoT cast at t = 8 with T = 10 counts 2 s of ticks.
  - `fight: item active counts per cooldown`.
  - `fight: ramp stacks follow secondsToMax` — the condition's value at each time is used. Document how: the average
    stack over the window.
  - `fight: all abilities locked at Lane stays finite`, and `spin-up and alt-fire heroes stay finite` (hero_forge,
    and a hero with an alt fire). *(Review Focus 3.)*
  - `measure weapon/combo match summary fields`.
  - `effectiveHp: 2500 HP, 20% bullet, 0% spirit, w 0.5` → 2500 × (0.5 / 0.8 + 0.5 / 1) = 2812.5.
  - `computeTierVariants equals computeBuild` — 50 random item sets × 10 tier sets each, deep-equal summaries and
    sources.
  - `bench: computeTierVariants for 64 tier sets ≥ 5× faster than 64 computeBuild calls`, skipped with `DBM_SLOW`.
- [ ] **Step 2:** Run `pnpm --filter @dbm/engine test -- measures`. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - `fightDamage` builds on the report's sources (per-use, cooldown, duration, perSecond) rather than re-deriving the
    damage.
  - `computeTierVariants` resolves the stats and item rows once and re-resolves only the ability rows per tier set.
- [ ] **Step 4:** Run `pnpm check`. Expected: PASS, with R-cases and the oracle unchanged.
- [ ] **Step 5: Commit:** `"engine: fight measure, EHP, tier variants"`.

### Task 2: `packages/optimiser`: problem model, feasibility, brute force

**Owner:** engine.

**Files:**
- Create: `packages/optimiser/{package.json,tsconfig.json}` (named `@dbm/optimiser`, depending on `@dbm/schema`,
  `@dbm/engine` and `@dbm/builds`, set up like packages/builds), `src/problem.ts`, `src/feasible.ts`, `src/brute.ts`,
  `src/types.ts`, `src/index.ts`
- Test: `packages/optimiser/test/problem.test.ts`

**Interfaces (produces):**
```ts
interface OptimiseRequest {
  heroKey: string; souls: number; measure: MeasureSpec; minGreen: number /* 0..4 */;
  locks: string[]; excludes: string[];
  settings: Pick<BuildState,'conditions'|'combat'|'target'>; // from My build
  bulletShare?: number; minEhp?: number; timeLimitMs?: number /* 10000 */;
}
interface Candidate { key: string; slot: 'weapon'|'spirit'|'vitality'; cost: number; tier: number; componentsDeep: string[] }
interface Problem { req: OptimiseRequest; boons: number; abilityPoints: number; unlocks: number; slots: 9|12; candidates: Candidate[]; locked: Candidate[] }
type BuildChoice = { items: string[]; abilities: BuildInput['abilities'] };
type Scored = BuildChoice & { value: number; ehp: number };
type OptimiseResult =
  | { status: 'infeasible'; reason: string }
  | { status: 'done' | 'partial'; best: Scored; alternatives: Scored[]; proven: boolean; gapPct: number | null; evaluated: number; elapsedMs: number; noGreenEhp: number; conditionsRelied: string[] };
buildProblem(dataset: Dataset, req: OptimiseRequest): Problem | { status: 'infeasible'; reason: string };
isFeasible(problem: Problem, items: string[]): boolean;
bestTiers(dataset: Dataset, problem: Problem, items: string[], mode: 'greedy' | 'exhaustive'): { abilities: BuildInput['abilities']; value: number };
bruteForce(dataset: Dataset, problem: Problem): Scored; // exhaustive over items × exhaustive tiers; for tests only (small problems)
```
- The candidate set follows spec §5.1: excludes, unmodelled items, measure-irrelevant items and dominated items are
  dropped. All green items stay eligible for the quota.

- [ ] **Step 1: Write failing tests.**
  - `slots: 17,999 → 9; 18,000 → 12`.
  - `infeasible: 800 souls with minGreen 3` (reason mentions the green minimum).
  - `infeasible: locking a component and its upgrade`.
  - `infeasible: more locks than slots`.
  - `infeasible: locks over budget`. *(Review Focus 2 and 5.)*
  - `isFeasible rejects duplicates, component+upgrade, over budget, too few greens, EHP below minEhp`.
  - `candidate set excludes Return Fire and excluded keys, keeps locks`.
  - `bestTiers exhaustive equals the best over all valid tier sets on a fixed build`.
  - `bruteForce returns the max on a 5-candidate, 4,800-soul toy problem` (hand-checkable).
- [ ] **Step 2:** Run `pnpm --filter @dbm/optimiser test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Commit:** `"optimiser: problem model, feasibility, brute force"`.

### Task 3: Phase 1: greedy and local search

**Owner:** engine.

**Files:**
- Create: `packages/optimiser/src/phase1.ts`
- Test: `packages/optimiser/test/phase1.test.ts`

**Interfaces:**
- `phase1(dataset, problem, opts?: { deadlineMs?: number; onProgress?(n: number, best: Scored): void }): { best: Scored; top: Scored[]; evaluated: number }`
- **Greedy:** fill the green quota first by value gain (EHP breaks ties), then add items by value gain per soul.
- **Local search:** single swap, pair swap, add/drop, and upgrade/downgrade (component ↔ upgrade), first-improvement,
  until a fixpoint. Tiers are greedy during the search; the final top 5 get exhaustive tiers.
- `top` holds 5 distinct builds, each differing by at least one item.

- [ ] **Step 1: Write failing tests.**
  - `phase1 result is feasible and ≥ greedy-only`.
  - `phase1 equals bruteForce on 20 random small problems (≤ 7 candidates, ≤ 9,000 souls) in ≥ 18 of 20`, logging any
    misses.
  - `deterministic for a fixed problem`.
  - `top-5 distinct`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Commit:** `"optimiser: phase 1 search"`.

### Task 4: Phase 2: bound and branch-and-bound (architect gate)

**Owner:** engine.

**Files:**
- Create: `packages/optimiser/src/bound.ts`, `packages/optimiser/src/phase2.ts`, `packages/optimiser/src/optimise.ts`
- Modify: `docs/mechanics.md` (M40, the bound and its validity argument)
- Test: `packages/optimiser/test/phase2.test.ts`

**Interfaces:**
- `upperBound(dataset, problem, partial: string[]): number`
  - optimistic per spec §5.3 and §6.6.3 (penalties count as 0, conditions on, best partners, highest reachable
    investment step);
  - ability tiers relaxed per §6.6.1.
- `phase2(dataset, problem, incumbent: Scored, opts: { deadlineMs: number; onProgress? }): { best: Scored; proven: boolean; bound: number; evaluated: number }`
- `optimise(dataset, req, opts?: { onProgress?; signal?: AbortSignal }): OptimiseResult`
  - runs phase 1, then phase 2;
  - `gapPct` = (bound − best) / best × 100, rounded up to 0.1; null when proven;
  - `noGreenEhp` = the EHP of the best build with minGreen 0 at the same souls (a fast phase 1 run).
  - `conditionsRelied` = human-readable lines for the conditions and context states that changed the best build's
    value (spec §6.2), e.g. "assumes target within 15 m (your distance setting: 0 m)".
  - `minEhp` is enforced in the bound as well (a build whose EHP can't reach it is pruned).

- [ ] **Step 1: Write failing tests.**
  - `bound ≥ true optimum` — for 200 random partial builds on small problems, `upperBound ≥ bruteForce(completions)`.
    The problems must include a penalty item (Cursed Relic), an amp item (Escalating Exposure) and builds crossing an
    investment threshold.
  - `phase2 proves and equals bruteForce on 20 small problems`.
  - `deadline: returns proven false with a finite gap when cut short`.
  - `abort signal stops promptly (< 100 ms)`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement, and write the validity argument in M40.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Commit:** `"optimiser: bound and branch-and-bound"`.
- [ ] **Step 6: Architect gate.** The controller reviews M40's validity argument and the brute-force evidence before
  Task 7 builds on `proven`.

### Task 5: Buy order and item breakdown

**Owner:** engine. This task can run in parallel with Tasks 3–4, because it depends only on Tasks 1–2.

**Files:**
- Create: `packages/optimiser/src/buyOrder.ts`, `packages/optimiser/src/breakdown.ts`,
  `packages/optimiser/src/describe.ts` (plain-text templates per StatKey and profile kind)
- Test: `packages/optimiser/test/breakdown.test.ts`

**Interfaces:**
- `buyOrder(dataset, problem, final: Scored): Array<{ stage: StageId; souls: number; items: string[]; abilities: BuildInput['abilities']; value: number }>`
  - covers the five STAGES, capped at the problem's souls;
  - greedy by value gain per soul, with one-step lookahead for upgrade paths;
  - each stage uses its own slots, boons and points.
- `breakdown(dataset, problem, final: Scored, order): Array<{ key: string; stage: StageId; describes: string[]; added: { value: number; pct: number }; abilities: Array<{ slot: 1|2|3|4; name: string; perUseDeltaPct: number | null; cooldownDeltaS: number | null }>; thresholds: string[] }>`
  - `added` is leave-one-out, with tiers re-optimised;
  - ability changes are listed only above 1%;
  - thresholds use M11 steps, crossed in buy order.

- [ ] **Step 1: Write failing tests.**
  - `buyOrder respects stage souls, slots and upgrade paths` (a component is bought before its upgrade).
  - `final stage equals the final build`.
  - `added equals measure(build) − measure(build without item)`.
  - `ability deltas equal per-row differences`.
  - `threshold text names the step crossed`, e.g. weapon 4,800 → "+18% → +46% weapon damage".
  - `describe covers every StatKey and profile kind used in the data` (no "unknown").
  - `describes includes the item's own description text when the data has one`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Commit:** `"optimiser: buy order and breakdown"`.

### Task 6: Web Worker and protocol

**Owner:** ui. This can start after Task 2, against the `OptimiseResult` types, with a mocked `optimise`.

**Files:**
- Create: `apps/web/src/optimiser/worker.ts`, `apps/web/src/optimiser/useOptimiser.ts`
- Test: `apps/web/src/test/optimiser-worker.test.ts`

**Interfaces:**
- **Messages in:** `{ type: 'run'; id: number; req: OptimiseRequest }`, `{ type: 'cancel'; id }`,
  `{ type: 'extend'; id; addMs: 30000 }`.
- **Messages out:** `{ type: 'progress'; id; evaluated; best }`, `{ type: 'result'; id; result: OptimiseResult }`.
- `useOptimiser(): { state: 'idle'|'running'|'done'|'error'; progress; result; run(req); cancel(); extend() }`
  - the latest `id` wins, and results for older ids are dropped;
  - total proving time is capped at 120 s.
- The worker loads the dataset itself, through the same loader.

- [ ] **Step 1: Write failing tests** (with a mocked Worker):
  - `stale result for an old id is ignored`;
  - `cancel returns to idle`;
  - `extend adds 30 s up to 120 s total`;
  - `infeasible result surfaces reason`. *(Review Focus 4.)*
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement, using Vite's `new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })`.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Commit:** `"web: optimiser worker"`.

### Task 7: Best build tab

**Owner:** ui.

**Files:**
- Create: `apps/web/src/optimiser/OptimiserPanel.tsx` (lazy) and its components
- Modify:
  - `apps/web/src/components/Builder.tsx`: a third tab, **Best build**;
  - `apps/web/src/state/share.ts`: optional `o`;
  - styles.
- Test: `apps/web/src/test/optimiser-ui.test.tsx`

**Behaviour:** spec §7.
- Settings:
  - souls: a stage or custom number;
  - measure, with the window for fight;
  - min green, from 0 to 4;
  - the bullet damage share for EHP (default 50%);
  - an optional minimum EHP;
  - lock and exclude pickers.
- The result also lists the conditions it relied on (`conditionsRelied`).
- Find, progress, Cancel and Keep proving controls.
- The result shows:
  - the badge: "✔ Proven best for these settings", or "Within X% of the best possible";
  - the build, abilities, measure and EHP against the no-greens EHP;
  - Open in calculator and Copy link;
  - the buy-order stage strip (reused) and chart;
  - per-item cards;
  - 5 alternatives, each with Open.
- Infeasible inputs show the reason.
- On mobile everything stacks.

- [ ] **Step 1: Write failing tests.**
  - `open in calculator shows identical numbers` (the summary equals the optimiser's best value for the chosen
    measure). *(Review Focus 1.)*
  - `badge shows proven vs gap`.
  - `infeasible shows reason, no run`.
  - `o round-trips in the share link; old links decode`.
  - `cards list stage, added value, ability changes`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm check`. Expected: PASS.
- [ ] **Step 5: Commit:** `"web: Best build tab"`.

### Task 8: Acceptance benchmark, docs and release

**Owner:** controller.

- [ ] **Step 1:** Add `packages/optimiser/test/acceptance.test.ts`. For Infernus, Haze and Abrams × {fight 10 s,
  weapon, combo} × {Lane, Early, Mid}, with min green 3, assert `proven === true` within 10 s each. Report Late and
  Full gaps without asserting them. Skip with `DBM_SLOW`.
- [ ] **Step 2:** Run `pnpm release`. Expected: green, including acceptance.
- [ ] **Step 3: Browser check** on desktop and at 375 px:
  - run each measure for Infernus at Mid;
  - Keep proving at Full;
  - cancel mid-run;
  - open the result in the calculator and compare its numbers;
  - try an infeasible input.
- [ ] **Step 4:** Docs:
  - README: a "Best build" section;
  - docs/progress.md;
  - assumptions A121–A123 and mechanics M38–M40 confirmed.
- [ ] **Step 5: Commit:** `"docs: build optimiser"`. Ask the user before merging or pushing.

## Amendment: UI overhaul (user request, 2026-12-01; design docs/specs/ui-overhaul.md)

Task 7 (Best build tab) is replaced by U6, which is built on the new design system. Execution order:
U1 → {U2, U3, U5 in parallel} → U4 → U6 → Task 8.

Every task:
- keeps all existing tests green, updating selectors only where the markup changes, never weakening assertions;
- keeps share links unchanged;
- adds no new UI framework;
- ends with a controller browser check on desktop and at 375 px.

### Task U1: Design system and app shell

**Owner:** ui.

**Create:**
- `apps/web/src/ui/*`: the components in spec §5, each with a small test of its rendering, ARIA and states;
- `styles/tokens.css`, rewritten with the spec §3 palette and type scale;
- `@fontsource/oswald` and `@fontsource/inter`, latin subset, the weights actually used.

**Shell:** the top bar, the hero banner (blurred card art), the primary ARIA tabs (Build, Community, Best build, with
Best build as a placeholder until U6), and the souls/boons slider moved into the banner.

**Tests:**
- tab keyboard navigation (arrow keys);
- banner shows the hero name;
- the shell renders on mobile without horizontal overflow (jsdom width check of key containers);
- main chunk growth ≤ 15%: compare `apps/web/dist` sizes before and after, and report them.

**Commit:** `"web: design system and app shell"`.

### Task U2: Hero picker

**Owner:** ui.

- Full-width tall card grid with art, name and release date.
- Search by name, and A–Z order.
- Hover lift and gold glow.
- Keyboard selectable.

**Tests:** search filters; Enter selects; cards lazy-load images.

**Commit:** `"web: hero picker redesign"`.

### Task U3: Build tab layout

**Owner:** ui.

- Three columns at ≥ 1200 px:
  - **shop:** category tabs coloured by category, tier rows of `ItemTile`, search, sticky scroll;
  - **build:** 12 `ItemTile` slots with category frames, the spend/investment line, 4 `AbilityCard`s with tier pips,
    and Conditions and Target in folds;
  - **results column:** a placeholder until U4.
- Two columns with a shop drawer below 1200 px, and one column below 768 px.

**Tests:**
- add and remove an item from the shop and from the slots;
- category colours applied;
- ability tier change via the pips;
- responsive structure: the drawer is present below 1200 px.

**Commit:** `"web: build tab layout"`.

### Task U4: Results

**Owner:** ui.

- A sticky results column: `StatCard`s for Weapon DPS, Sustained, Weapon DPS incl. procs (when > 0), Sustained incl.
  procs (when > 0), Full combo and EHP (from the engine's `effectiveHp`).
- Deltas shown for 2 s after a change.
- The top 5 sources, with "show all" opening the full breakdown.
- The full breakdown table and charts restyled, full width under the columns.
- Mobile: a sticky bottom bar (Weapon DPS and Combo) that opens a results sheet.

**Tests:**
- stat values equal the engine summary;
- the delta appears after adding an item and clears;
- the approximate dot shows when the report is approximate;
- the mobile bar opens the sheet.

**Commit:** `"web: results redesign"`.

### Task U5: Community tab and Compare

**Owner:** ui.

- Community build rows: name, language chip, matches, win-rate bar, late DPS and combo, and an expand button showing
  the stage strip restyled with `StatCard`s.
- Compare uses side-by-side `StatCard`s with deltas.
- Existing community tests are kept and only adapted.

**Commit:** `"web: community and compare redesign"`.

### Task U6: Best build tab (replaces Task 7)

**Owner:** ui.

- Everything Task 7 specified, plus the Task 6 follow-ups:
  - extend uses the cumulative budget plus `incumbent` (optimise now accepts `opts.incumbent`);
  - terminate and recreate the worker after `onerror`;
  - a static import of `optimise` in engine.ts.
- Built from U1's components: the settings bar, a result hero card with the proven/gap badge, the stage strip, item
  cards and alternatives.
- **Tests:** Task 7's tests (the opened build's numbers are identical; badge; infeasible; the `o` share field; cards),
  plus the worker follow-ups.

**Commit:** `"web: Best build tab"`.
