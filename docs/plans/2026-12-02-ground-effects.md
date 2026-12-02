# Uncounted-abilities warning and time in ground effects: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Warn when a hero's abilities aren't counted, and count ground-area damage (Alchemical Fire) only for the time the enemy stays in it (default 1.5 s).

**Architecture:** Piece 1 is web-only (Best build panel note). Piece 2 adds `zone` flags to the schema, a `groundStaySeconds` combat input, an engine rule for zone profiles and zone conditions in the fight measure, curation for Alchemical Fire, and the web setting + share field.

**Tech Stack:** TypeScript strict, zod, vitest, React 19.

**Spec:** `docs/specs/ground-effects.md`

## Global Constraints

- Default `groundStaySeconds` = 1.5; allowed 0–30; UI slider 0–10 step 0.5; label "Time in ground effects: {n} s"; hint "Raise it if they're stunned, rooted or slowed."
- Share field `gs`, written only when ≠ 1.5; missing = 1.5.
- Warning copy: "Not counted yet: {A, B and C}. Their damage isn't modelled, so spirit items score lower than they should for this hero." Singular: "Not counted yet: {A}. Its damage isn't modelled, so spirit items score lower than they should for this hero."
- New assumption and mechanics section: next free numbers on main that don't clash with lane-mode (lane-mode holds A125–A133). Use A134 unless told otherwise; mechanics: next free M number after the highest on main and lane-mode (use M42; lane-mode holds M41).
- Every mechanic cites its source like the rest of mechanics.md; new numbers get rows in docs/assumptions.md.
- The optimiser upper bound must stay ≥ every real value.

## Review Focus

- `groundStaySeconds` = 0: zone damage is 0 (no tick on contact? — the first tick lands at t = 0 on contact, so 0 s means the contact tick only; pin this: 0 s → first tick only, matching "first on contact").
- Stay time longer than the duration: full duration, identical to today's numbers.
- Alchemical Fire's ramp over 1.5 s counts only the ticks in 1.5 s (no cap reached).
- Fight measure with the flask toggle off: no partial-coverage blending at all.
- Old share links (no `gs`) open at 1.5 s; a link with `gs` round-trips.

---

### Task 1: Uncounted-abilities warning (web)

**Files:** Modify `apps/web/src/optimiser/OptimiserPanel.tsx` (near the existing unmodelled-items note, ~line 101/141). Test: `apps/web/src/test/optimiser-ui.test.tsx`.

- [ ] Tests: fixture hero with two `unmodelled` abilities and one `no_damage` → note lists exactly the two, joined "A and B", plural copy; one unmodelled → singular copy; none → no note.
- [ ] Run, see FAIL; implement; run web tests + typecheck; commit `web: Best build notes abilities that aren't counted`.

### Task 2: Ground effects in schema, engine, curation and optimiser

**Files:** `packages/schema/src/effects.ts` (`zone?: true` on dot and pulse profiles and on toggle conditions), `packages/schema/src/engine-api.ts` (`combat.groundStaySeconds` default 1.5), engine (where dot/pulse `perUse` is computed; `packages/engine/src/fight.ts` for zone-condition coverage), `packages/ingest/src/curation/items/upgrade_thermal_detonator.ts` (mark the flask profile and the flask toggle `zone: true`), regenerate `data/dataset.json` offline (`pnpm ingest --offline`), `packages/optimiser/src/bound.ts` if the bound needs it, docs/mechanics.md (M42), docs/assumptions.md (A134). Tests in engine, ingest, optimiser.

**Interfaces — Produces:** `BuildInput.combat.groundStaySeconds: number` (default 1.5); `zone?: true` on `dot`/`pulse` profiles and toggle conditions.

- [ ] Engine tests (hand-computed, W-style): Alchemical Fire with stay 1.5 s vs today's full-duration number; stay ≥ duration equals today's number exactly; stay 0 → first tick only; a non-zone DoT is unchanged; fight measure with the flask toggle on: weapon damage = on for covered seconds + off for the rest (hand-computed for one cast in a 10 s window); toggle off → no blending.
- [ ] Optimiser tests: soundness/bound-property cases include Alchemical Fire with stay 1.5 s and the zone toggle on.
- [ ] Ingest test: Alchemical Fire's flask profile and toggle carry `zone: true` in the built dataset; data QA unchanged otherwise.
- [ ] Implement; `pnpm ingest --offline`; run `pnpm -r typecheck` and all tests; commit `engine: time in ground effects (M42, A134)`.

### Task 3: Ground-effect setting in the web app

**Files:** `apps/web/src/components/TargetPanel.tsx` (slider), `apps/web/src/state/build.ts` (setCombat already patches combat), `apps/web/src/state/share.ts` + `packages/schema/src/share.ts` (`gs`), `packages/optimiser/src/optimise.ts` `conditionsRelied` (mention when a zone profile is in the best build). Tests: share.test.ts, components/target tests, optimiser-ui or optimiser tests.

- [ ] Tests: slider shows "Time in ground effects: 1.5 s" and dispatches; share omits `gs` at 1.5, writes and reads `gs: 3`; a link without `gs` loads 1.5; Best build relied-on list contains the 1.5 s line when Alchemical Fire is in the best build and not otherwise; TargetPanel summary unchanged apart from nothing (don't add it to the summary line).
- [ ] Implement; run all tests + typecheck; commit `web: time in ground effects setting`.
