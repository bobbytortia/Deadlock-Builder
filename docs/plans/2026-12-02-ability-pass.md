# Ability Pass Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every one of the 72 `unmodelled` abilities a curated damage model, a `no_damage` ruling or a documented exception, so ability damage counts in the calculator and in Best build.

**Architecture:** Same pipeline as the item pass: fetch wiki pages into the ingest cache, classify every ability in a table with an architect gate, add the engine pieces the table needs, curate in per-batch modules through the existing curation registry, then re-ingest and verify.

**Tech Stack:** TypeScript strict, zod, vitest; `packages/ingest` (curation, pipeline), `packages/schema`, `packages/engine`, `packages/optimiser` (bound).

**Spec:** `docs/specs/ability-pass.md`. Template to follow: `docs/plans/2026-12-01-item-effects.md` and `docs/item-effects.md`.

## Global Constraints

- Never disable TLS verification; never work around a Cloudflare challenge (the fetcher stops on one). Network only through the ingest's own `HttpClient`.
- Wiki page text stays in `packages/ingest/.cache`; nothing copied into the repo. Summaries in our own words.
- No invented numbers: every value is a `ValueRef` to a prop that exists on the ability in `data/dataset.json`, or a literal that the wiki page states (cited, with revid).
- Every curated ability records `source: { page, url, revid }`.
- New mechanics: sections from **M44**; new assumptions from **A136** (M43/A135 are the latest on main).
- The optimiser bound must stay ≥ every real value (soundness and bound-property tests extended for each new profile shape).
- Ground-area abilities carry `zone: true`.
- Batches write only their own files: `packages/ingest/src/curation/abilities/batchN.ts` (exporting `Record<string, Curation>`) and `packages/ingest/test/curation/abilities-batchN.test.ts`. Only the integration task edits `curation/index.ts`.

## Review Focus

- An ability whose damage prop is per-tick or per-second being read as per-hit (or the reverse): units checked against the page.
- Upgrade tiers (T1–T3) that change the damage prop or add a new effect: `minTier` on profiles.
- Abilities with charges: one cast per charge, not one per cooldown, only where the engine supports it; otherwise stated as an assumption.
- A partial auto row left in place next to a curated row (double counting).
- Heroes whose abilities deal weapon damage (bullet-type): `damageType` and crit/falloff flags.

---

### Task 1: Fetch ability pages (`--ability-pages`)

**Owner:** scraper. **Files:** create `packages/ingest/src/ability-pages.ts`; modify `cli.ts`, `pipeline.ts` as `item-pages.ts` did; test `packages/ingest/test/ability-pages.test.ts`; output `data/ability-pages.json`.

**Interfaces (produces):** `runAbilityPagesOnly(paths, log, opts: { offline: boolean; force: boolean }): Promise<{ fetched: number; missing: string[] }>`. For every ability with `modelStatus === 'unmodelled'` it resolves and fetches the wiki page that documents it (the ability's own page if the wiki has one, else its hero's page; decide from the wiki and document the rule), using the existing `getRevisions`/`getRawPage`. Writes `data/ability-pages.json`: `{ fetchedAt, pages: Array<{ key, name, heroKey, page, revid }> }`. A missing page is listed, not fatal. Also fetches, for each of the 37 heroes involved, the pages of that hero's `auto` abilities (same index, flagged `status: 'auto'`) so Task 2 can sanity-check them.

- [ ] Tests first (fake `HttpClient`, as `item-pages.test.ts`): index for unmodelled abilities; missing page listed; offline reads cache with no network.
- [ ] Implement; run tests; run `pnpm ingest --ability-pages` live once (expected ~72 unmodelled pages plus the auto ones; `missing` reported). If a Cloudflare challenge or TLS error appears, stop and report it: do not work around it.
- [ ] Commit `ingest: fetch ability wiki pages for curation`.

### Task 2: Classification table (research, architect gate)

**Owner:** scraper (reads cached page text through a small helper; no network). **Files:** create `docs/ability-effects.md`, `packages/ingest/scripts/show-ability-page.ts`.

One row per unmodelled ability: `key`, `name`, hero, `revid`; **pattern** (one or more of: `instant`, `multi_hit`, `dot`, `channel`, `pulse`, `ground_zone`, `per_target_bounce`, `charges`, `weapon_damage_ability` (bullet-type damage), `self_weapon_buff` (modifier), `summon_or_turret`, `melee`, `percent_health`, `ramping`, `conditional_bonus`, `no_damage`, `escalate`); **props used** (must exist on the ability); **tier changes** (what T1–T3 alter); **summary** (own words); **engine need** (`none`, or what is missing); **assumptions needed**; **current auto row** (keep / replace / none); **reason** for `no_damage` and `escalate`. A second, short table lists `auto` abilities of the same heroes whose current single-hit model is clearly wrong per the page (multi-hit, DoT, charges), with the fix needed.

Ends with: "Engine additions required" (each with the abilities that need it, and whether the optimiser bound is affected), and "Proposed batches" (by hero, 5–6 batches, every ability in exactly one).

- [ ] Helper prints one cached page by ability key; fill the table; self-check script confirms every `props used` key exists in the dataset and every ability is in exactly one batch (output in the report).
- [ ] Commit `docs: ability effects classification`.
- [ ] **Architect gate:** the controller reviews the table, rules on every `escalate` row and engine need, decides the scope of `self_weapon_buff` (bound precondition M40.1), and amends this plan with Tasks 3+ (engine additions, curation batches, integration, re-ingest and verification) before any curation starts.

### Tasks 3+: defined at the gate

Engine additions; curation batches (parallel where they do not share files); integration into `curation/index.ts`; `pnpm ingest --offline`; data QA (`data-qa` agent); optimiser soundness; before/after Best build table for Seven, Lady Geist, Celeste, Infernus, Kelvin, Haze (Any and Spirit); docs (mechanics, assumptions, progress, README).

---

## Amendments at the Task 2 gate (2026-12-02)

Rulings R1–R12 are in docs/ability-effects.md ("Gate rulings") and bind every task below. Stage 1 only; Stages 2 and 3 get their own plans.

### Task 3: AE1 and the batch scaffolding

**Owner:** scraper. **Files:** `packages/ingest/src/curation/types.ts` (ability curations may set `modelStatus: 'no_damage' | 'unmodelled'`), the normaliser that applies ability curations (keeps that status instead of `curated`; a curation replaces the ability's auto damage rows entirely), create `packages/ingest/src/curation/abilities/index.ts` exporting `ABILITY_CURATIONS` as the merge of `batch1.ts` … `batch7.ts` (each created now as an empty `Record<string, Curation>`), register it in `curation/index.ts`, a duplicate-key check across batches, tests.

- [ ] Tests: an ability curation with `modelStatus: 'unmodelled'` and no rows yields an unmodelled ability with its `modelNotes` and no damage; `no_damage` likewise; a curated ability's auto rows are replaced, not appended; duplicate keys across batches fail a test.
- [ ] Implement; `pnpm ingest --offline` produces an unchanged dataset (apart from `meta.pulledAt`); commit `ingest: ability curation status and batch scaffolding`.

### Tasks 4–10: Curation batches 1–7 (parallel, one worktree each)

Batches 1–6 as proposed in docs/ability-effects.md; batch 7 is the mis-modelled `auto` abilities (R9). Each batch edits only `packages/ingest/src/curation/abilities/batchN.ts` and `packages/ingest/test/curation/abilities-batchN.test.ts`, and may append to a per-batch notes file `docs/ability-pass/batchN.md` (proposed mechanics and assumption text, data observations). No batch edits `docs/mechanics.md`, `docs/assumptions.md`, `data/dataset.json` or any shared file.

Per ability: read the cached page (`scripts/show-ability-page.ts`), apply R2–R8, write the curation with `source`, profiles (`minTier` for upgrade-added effects, `zone` per R7, `approximate` per R2), conditions, `modelNotes`; write a test that pins each profile's props and one hand-computed number at a stated tier and spirit power.

### Task 11: Integrate and verify

Merge the batch branches; assign M and A numbers from the batch notes into `docs/mechanics.md` / `docs/assumptions.md`; `pnpm ingest --offline`; data-qa; optimiser soundness and bound-property with the new rows (zone dots, hits); before/after Best build table (Any and Spirit, Full, min green 3) for Seven, Lady Geist, Celeste, Infernus, Kelvin, Haze, Dynamo, Mo & Krill; update the "Not counted yet" wording if buff-only abilities remain; docs (progress, README).
