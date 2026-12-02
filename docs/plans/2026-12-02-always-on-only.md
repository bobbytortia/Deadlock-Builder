# Always-on only Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Best build option that scores every build with every condition off (ramps averaged over the window), with honest "Proven" labels.

**Architecture:** One pure helper, `scoringView(dataset, req)`, returns the dataset and request the optimiser scores under. With
`req.alwaysOnOnly` unset it returns its inputs unchanged; with it set it returns a "conditions off" copy. `optimise` and every web
path that scores a result (`details`, `draftFor`/`measureApprox`) go through it, so the bound, phase 2 and every figure shown read the
same state. The bound and phase 2 are not edited.

**Tech Stack:** TypeScript, Vitest, React (apps/web), pnpm workspaces.

**Spec:** docs/specs/always-on-only.md

## Global Constraints

- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Work only inside the worktree `.claude/worktrees/always-on-only` (branch `always-on-only`). No push, no merge to main.
- Copy: chips "As set" and "Always-on only" under the field label "Conditions"; result text "Counts always-on effects only";
  proven detail "for always-on effects"; window label "Ramp window (s)" when the measure is not fight.
- Share link: `o.a = 1` only when the option is on.
- New assumption id: A124 (docs/assumptions.md; the optimiser range line becomes A121–A124).
- Done: `pnpm release` green.

## Review Focus

- The user set a ramp stack count on the Build tab (e.g. Intensifying Magazine = 1) and turns the option on: the fight must still
  ramp from 0 (the stated count is dropped), and sustained DPS uses the window average, not 1.
- Distance 0 m with Close Quarters / Point Blank owned: their range bonus must not count with the option on (context checks false).
- "Keep proving" with the option on: the incumbent is re-scored under the view, so a value from an "As set" run can't leak in.
- An `ability_slot` value set on the Build tab (Echo Shard on slot 2) is kept with the option on.
- An old share link with no `a` opens with the option off; `a: 0`, `a: 2` or `a: "1"` make `o` invalid (falls back to defaults).

---

### Task 1: `scoringView` in the optimiser, used by `optimise`

**Files:**
- Create: `packages/optimiser/src/alwaysOn.ts`
- Modify: `packages/optimiser/src/types.ts` (request fields), `packages/optimiser/src/optimise.ts`, `packages/optimiser/src/index.ts`,
  `packages/engine/src/index.ts` (export `averageRampStacks` from `./fight.ts`)
- Test: `packages/optimiser/test/always-on.test.ts`

**Interfaces:**
- Produces: `OptimiseRequest.alwaysOnOnly?: boolean`; `OptimiseRequest.rampWindowSeconds?: number` (non-fight ramp average window,
  default 10); `scoringView(dataset: Dataset, req: OptimiseRequest): { dataset: Dataset; req: OptimiseRequest }`.

`scoringView` with the option on:
- dataset copy, memoised per source dataset (WeakMap) so its identity is stable: every item's and every global `toggle` gets
  `default: false`; every `stacks` gets `default: 0` (its `ramp` kept); every `context` becomes
  `{ kind: 'toggle', id, label, default: false }`; `ability_slot` unchanged. Abilities' conditions get the same treatment.
- request copy: `settings.conditions` keeps only ids whose def is `ability_slot`. For a non-fight measure, every stacks def with a
  `ramp` (items in the dataset) gets `conditions[id] = averageRampStacks(window, cap, rate)` where window =
  `req.rampWindowSeconds ?? 10`, cap = min(ramp.cap, max), and props resolve at the request's boons (`levelAtSouls(dataset.levels,
  req.souls).boons`, `power_increase` scales only, as `resolveAtZero` in optimise.ts). For the fight measure, ramp ids stay unset
  (M38 averages them). Combat and target are unchanged.
- `optimise`: apply `scoringView` first and use its dataset and req everywhere (incumbent re-score, phase 1, no-green EHP, bound,
  phase 2). With `alwaysOnOnly`, `conditionsRelied` is `[]`.

- [ ] **Step 1: Write failing tests** in `always-on.test.ts`:
  - `off: returns the same objects` — `scoringView(ds, req())` gives `dataset === ds` and `req === input req`.
  - `on: every condition off` — for every item, ability and global def in the view's dataset: toggles `default === false`, stacks
    `default === 0`, no `context` kind left; `ability_slot` defs equal the source's.
  - `on: user conditions dropped, slot kept` — settings `{ 'item.upgrade_intensifying_clip.ramp': 1, 'global.target_parried': true,
    'item.upgrade_ability_power_shard.slot': 2 }`: fight measure gives exactly `{ 'item.upgrade_ability_power_shard.slot': 2 }`;
    weapon measure with `rampWindowSeconds: 10` also has the ramp id equal to `averageRampStacks(10, 1, { secondsToMax: <prop> })`
    and strictly between 0 and 1.
  - `on: memoised` — two calls give the identical dataset object.
  - `soundness: proven equals brute force` — Infernus, 9000 souls, weapon measure, `alwaysOnOnly: true`, distance 0 with Point Blank
    and Intensifying Magazine among ≤ 12 restricted candidates (pattern of `restricted` in soundness.test.ts, built on the view):
    phase 2 on the view reports proven and its value equals `bruteForce(view.dataset, problem).value`; repeat with the fight measure.
  - `optimise: on scores lower than as-set and relies on nothing` — Infernus 9000 souls weapon, default settings: on value < off value;
    on `conditionsRelied` is `[]`; on result `proven` is true within 10 s.
  - `optimise: stale incumbent re-scored` — the off run's best passed as `incumbent` to an on run: the on result's best value equals
    `measure(view.dataset, toInput(...))` of its own items, never the off value.
- [ ] **Step 2: Run** `pnpm --filter @dbm/optimiser test always-on` — expected FAIL (no `scoringView`).
- [ ] **Step 3: Implement** the request fields, `alwaysOn.ts`, the engine export, and the `optimise` changes.
- [ ] **Step 4: Run** `pnpm --filter @dbm/optimiser test` and `pnpm --filter @dbm/optimiser typecheck` — expected PASS (all optimiser tests).
- [ ] **Step 5: Commit** `optimiser: always-on-only scoring view`.

### Task 2: Web settings, share link and request

**Files:**
- Modify: `apps/web/src/optimiser/settings.ts`, `apps/web/src/optimiser/engine.ts` (`details`), `apps/web/src/optimiser/view.ts`
  (`draftFor`, `measureApprox`, `resultLabel`)
- Test: `apps/web/src/test/share.test.ts`, `apps/web/src/test/optimiser-ui.test.tsx` (or the existing settings/view test file)

**Interfaces:**
- Consumes: `scoringView`, `alwaysOnOnly`, `rampWindowSeconds` (Task 1).
- Produces: `OptSettings.alwaysOn: boolean` (default false); `ShareOpt.a?: 1`; `toRequest` adds `alwaysOnOnly: true,
  rampWindowSeconds: o.window` only when on; `resultLabel(r, budgetMs, extended = false, alwaysOn = false)` gives detail
  `'for always-on effects'` when proven and `alwaysOn`.

- [ ] **Step 1: Write failing tests:** `encodeOpt` of defaults with `alwaysOn: true` gives `{ a: 1 }`; with false gives `undefined`;
  `decodeOpt({ a: 1 })` gives `alwaysOn: true`; `{}`-less link (no `a`) gives false; `{ a: 0 }`, `{ a: 2 }`, `{ a: '1' }` give null;
  `toRequest` with `alwaysOn` and window 12 has `alwaysOnOnly: true, rampWindowSeconds: 12`, without it has neither key;
  `draftFor` of an on request has the view's conditions (no `global.target_parried` even when the user set it);
  `resultLabel` proven + alwaysOn → detail `for always-on effects`.
- [ ] **Step 2: Run** `pnpm --filter web test share optimiser` — expected FAIL.
- [ ] **Step 3: Implement.** `draftFor` and `measureApprox` apply `scoringView(dataset, req)` (draft conditions from the view's
  req; engine run on the view's dataset); `details` applies it before `buildProblem`. `stateFor` (Open) is unchanged.
- [ ] **Step 4: Run** `pnpm --filter web test` and `pnpm --filter web typecheck` — expected PASS.
- [ ] **Step 5: Commit** `web: always-on-only setting, request and share link`.

### Task 3: SettingsBar, ResultCard and docs

**Files:**
- Modify: `apps/web/src/optimiser/SettingsBar.tsx`, `apps/web/src/optimiser/ResultCard.tsx`, `apps/web/src/optimiser/OptimiserPanel.tsx`
  (pass `alwaysOn` to `resultLabel`/`ResultCard`), `docs/assumptions.md` (A124), `docs/specs/build-optimiser.md` §6.2 and §7 (one line
  each pointing to docs/specs/always-on-only.md), `docs/progress.md`
- Test: `apps/web/src/test/optimiser-ui.test.tsx`

**Interfaces:** Consumes `OptSettings.alwaysOn`, `resultLabel`'s `alwaysOn` (Task 2). `ResultCard` reads `req.alwaysOnOnly`.

- [ ] **Step 1: Write failing UI tests:** the Conditions group has chips "As set" (selected by default) and "Always-on only";
  clicking "Always-on only" calls `onChange` with `alwaysOn: true`; with measure weapon and the option on, a "Ramp window (s)" field
  shows (hidden when off); `ResultCard` with `req.alwaysOnOnly` shows "Counts always-on effects only" and the note that Open uses
  your Build-tab settings, and no "This result assumes" list.
- [ ] **Step 2: Run** `pnpm --filter web test optimiser-ui` — expected FAIL.
- [ ] **Step 3: Implement** the chips (same `Chip` group pattern as Measure), the window field condition, the result card text,
  A124 ("Always-on only: every toggle off, every stack 0 except ramps, every distance/health check false; ramps average from 0 over
  the fight window (non-fight measures: the window setting); active items' own damage still counts"), spec lines and progress note.
- [ ] **Step 4: Run** `pnpm release` — expected: typecheck, all tests and the build pass.
- [ ] **Step 5: Commit** `web: always-on-only controls and result text; docs`.
