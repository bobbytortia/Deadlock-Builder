# Build type (Any / Gun / Spirit) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let Best build score only gun-delivered or only spirit-delivered fight damage.

**Architecture:** The engine's fight classifies each row by delivery and reports class totals; `MeasureSpec.damage` selects which total `measure` returns. The optimiser's bound applies the same 0/1 weights to its row terms. The web app adds the selector, share field and result text.

**Tech Stack:** TypeScript strict, zod, vitest, React 19.

**Spec:** `docs/specs/build-type.md` (and docs/reviews/2026-12-02-best-build-scoring.md §5 for evidence, the prototype and "What the bound needs").

## Global Constraints

- `MeasureSpec.damage?: 'any' | 'gun' | 'spirit'`; absent or `'any'` = today's behaviour, bit-for-bit.
- `FightResult` gains `gun: number`, `spirit: number`, `abilities: number`; `gun + spirit === total` (within float tolerance); `abilities ≤ spirit`.
- Classes by delivery: gun = weapon row + bullet-triggered rows (and their nested rows, magazine-limited procs) whatever their damage type; spirit = ability rows, item actives, pulses, ability-triggered procs (and nested), extra casts. `abilities` = ability rows only.
- Only the fight measure honours `damage`; `weapon` and `combo` ignore it (and the web never sends it for them).
- Bound: same weights as the measure on every row term; must stay ≥ every real value for each build type.
- Share: `o.b` = `'g' | 's'`, absent = Any; existing `s` rule unchanged.
- Result text: "Spirit damage (10 s): 8,114 of 9,200 total · abilities 1,999 (25%)"; "Gun damage (10 s): 14,442 of 15,031 total"; Any unchanged. Numbers use the app's existing number formatting.
- Selector label "Build type", options "Any", "Gun", "Spirit"; shown only when the measure is Fight.
- Mechanics M43, assumption A135.

## Review Focus

- A bullet proc that deals spirit damage (Tesla/Toxic Bullets) is gun; an ability-triggered proc is spirit; a nested row follows its parent's delivery.
- Zone conditions (M42 blending) with a build type: class totals still sum to the blended total.
- Always-on only + Spirit: both apply.
- A hero with no ability damage and Spirit: score from items only, no crash, no NaN, no infeasible.
- Old share links (no `b`) are Any; `b` with a non-fight measure is ignored on read and not written.

---

### Task 1: Engine and schema — class totals and `MeasureSpec.damage`

**Files:** `packages/schema/src/engine-api.ts`, `packages/engine/src/fight.ts`, `packages/engine/src/measures.ts`, docs/mechanics.md (M43), docs/assumptions.md (A135). Tests: `packages/engine/test/` (new `build-type.test.ts`).

- [ ] Tests (hand-computed, W-style): a weapon-only build → gun = total, spirit = 0; Infernus with an ability → abilities row in spirit and in `abilities`; Tesla or Toxic Bullets → its proc in gun; an ability-triggered proc (e.g. Mystic Reverb or Spirit Burn) → spirit, not in `abilities`; an item active (Alchemical Fire) → spirit; Alchemical Fire's zone toggle on → gun + spirit equals the blended total; `measure(fight, damage:'spirit')` equals `fightDamage().spirit`; `damage` absent equals today's total exactly; `weapon`/`combo` ignore `damage`.
- [ ] Implement; `pnpm -r typecheck`; engine tests; commit `engine: fight damage by delivery class (M43, A135)`.

### Task 2: Optimiser — weighted bound and result totals

**Files:** `packages/optimiser/src/bound.ts`, `optimise.ts`/`types.ts` (result carries the best build's `{ total, gun, spirit, abilities }` for the fight measure), tests: phase2/brute-force and bound-property once per build type, soundness.

**Interfaces — Consumes:** Task 1's `MeasureSpec.damage` and `FightResult` fields. **Produces:** `OptimiseResult.best.fight?: { total: number; gun: number; spirit: number; abilities: number }` (present for the fight measure), same on each top-5 entry if cheap.

- [ ] Tests: on small restricted problems "proven" equals brute force for gun and for spirit; bound-property holds for gun and spirit (seeded, same harness); Spirit on a hero with no ability damage returns a legal build; always-on + spirit runs and is sound.
- [ ] Implement the weights in the bound's row terms (weapon term, ability tier maximisation on weighted sums, item profiles, proc + nested, extra casts); fill `best.fight`; run the optimiser suite and `DBM_SLOW=1` acceptance once; commit `optimiser: build type in the bound and result`.

### Task 3: Web — selector, share field, result text

**Files:** `apps/web/src/optimiser/settings.ts` (OptSettings `buildType: 'any'|'gun'|'spirit'`, default any; request builder; ShareOpt `b`), `SettingsBar.tsx` (chips, only for Fight), `OptimiserPanel.tsx` / result card text, stale handling. Tests: `optimiser-ui.test.tsx`, settings/share tests.

- [ ] Tests: selector visible only for Fight; choosing Spirit sends `measure.damage: 'spirit'`; switching measure to Weapon DPS hides it and sends no `damage`; share round-trip of `b`; old link → Any; result card text for Spirit and Gun from a stubbed result; changing Build type marks the result stale.
- [ ] Implement; web tests + typecheck; commit `web: Build type selector for Best build`.
