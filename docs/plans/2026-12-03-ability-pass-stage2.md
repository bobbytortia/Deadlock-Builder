# Ability Pass Stage 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the five engine pieces Stage 1 deferred (AE2 weapon and melee scales, AE6 charges, AE7 products and percent bonuses, AE8 damage that grows as the target loses health, AE10 one-off percent-of-health hits and executes) and curate every ability part that waits for them.

**Architecture:** Schema and engine additions first, each with the optimiser bound kept sound, then curation in the existing per-batch modules, then re-ingest and verification. Research (Task 1) settles the formulas the wiki gives for the scale types and for charges before the two tasks that depend on them.

**Tech Stack:** TypeScript strict, zod, vitest; `packages/schema`, `packages/engine`, `packages/optimiser` (bound), `packages/ingest` (curation), `apps/web` (row display only).

**Spec:** `docs/specs/ability-pass.md`. Classification, AE definitions and gate rulings R1–R12: `docs/ability-effects.md`. Stage 1 plan: `docs/plans/2026-12-02-ability-pass.md`.

**Branch and worktree:** branch `ability-stage2`, worktree `.claude/worktrees/ability-pass` (the directory kept its Stage 1 name).

## Global Constraints

- Stay inside the worktree folder: no files or commands outside it (no `~`, no `/tmp`, no scratchpad), no `npx` for tools that are not installed. Never switch branches in the shared checkout.
- Never disable TLS verification; never work around a Cloudflare challenge. Network only through the ingest's own `HttpClient`.
- Wiki page text stays in `packages/ingest/.cache`; nothing copied into the repo. Summaries in our own words.
- No invented numbers: every value is a `ValueRef` to a prop on the ability in `data/dataset.json`, or a literal the wiki page states (cited, with revid). Where page and props do not settle a unit or mechanic, the part stays "Not counted" with the reason (R5).
- New mechanics sections from **M50**; new assumptions from **A158** (M49 / A157 are the latest on main).
- The optimiser bound must stay ≥ every real value: `packages/optimiser/test/soundness.test.ts` and `bound-property.test.ts` are extended for every new shape, and M40's preconditions in `docs/mechanics.md` are updated in the same task as the code.
- New schema forms (`product`, `multipliers`, `healthScaling`, `amountPctOfHealth`) are allowed on **ability rows only**; the ingest validation test (`packages/ingest/test/curation/abilities-validate.test.ts`) fails on an item row that uses one. This keeps the bound's item preconditions (M40.1) unchanged.
- Builds with none of the new forms and no charged ability give exactly the same numbers as before (regression pins).
- Commits end with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- Known load flakes: `packages/ingest` tests can time out when all packages run at once; re-run that package alone before calling it a failure.

## Review Focus

- A weapon- or melee-scaled ability amount double-counting the weapon % (once in the scale, once more through an amp or a "weapon damage" modifier scope).
- Charges giving extra casts to an ability whose `AbilityCharges` is 0 or absent, or to item actives; casts closer together than the gap between charges.
- A charged channel ability (Bashdown T2): each cast locks the weapon; the "cast only when it helps" choice still applies to the ability as a whole.
- A charged zone ability (Mini Turret T2): each cast counts at most the ground-stay time, and coverage intervals merge.
- Percent bonuses below a health threshold switching on at the default target health (100%): they must be off there.
- An execute counted when the target is above the threshold, or counted more than once per cast.
- The bound: a negative scale coefficient (Puddle Punch T3) must fail the precondition (bound = +∞, nothing proven) rather than produce a wrong proof.
- The optimiser's item relevance filter: weapon and melee items are now relevant to a hero whose ability rows carry weapon or melee scales, in every build type.

---

### Task 1: Research and curation worklist (gate)

**Owner:** scraper. **Files:** create `docs/ability-pass/stage2-research.md`; may extend `packages/ingest/scripts/show-ability-page.ts` or add `packages/ingest/scripts/show-wiki-page.ts` (prints one cached page by title; fetches through `HttpClient` when not cached). No commits to shared docs.

- [ ] Fetch (through the ingest client, cached) the wiki pages that define ability scaling and charges: the Scaling page, Weapon Damage (§ Weapon Damage Scaling), Melee, and whichever page documents ability charges. Record title and revid of each.
- [ ] **Scale types.** For each of `melee`, `heavy_melee`, `weapon_damage`, `weapon_damage_increase`, `weapon_power`: state the formula the wiki gives, in our own words, in terms of quantities the engine already has (light and heavy melee damage before and after weapon % and melee %, base bullet damage with boons, `weapon_damage_pct`, `flat_weapon_damage`, pellets). Say which quantities are included and which are not (boons, weapon %, melee %, flat weapon damage, pellets, crit). Verify each formula against at least two abilities whose wiki page shows a worked number or a tooltip value at stated stats; show the arithmetic. If the wiki does not settle a type, say so and list the candidate readings with the evidence for each.
- [ ] **Charges.** State what the wiki says about how charges are used and regained: whether charges recharge one at a time, what timer each recharge uses (`AbilityCooldown` or another prop), what `AbilityCooldownBetweenCharge` means, how `ability_charges` items and the `max_charges` / `charge_cooldown` scale types enter. List every ability in the dataset with `AbilityCharges` > 0 at any tier (key, hero, charges per tier, the two cooldown props, status curated/auto/unmodelled).
- [ ] **Worklist.** One row per ability whose `modelNotes` names AE2, AE6, AE7, AE8 or AE10 (grep `packages/ingest/src/curation/abilities/batch*.ts`), plus the bracketed auto fixes in `docs/ability-effects.md` (Grapple Arm, Consecrating Grenade, Rule, Ratannia!, Splatter, Rake): key, hero, batch file, the part not counted, the props it needs (must exist in `data/dataset.json`; give their values, scales and units per tier), the damage type the page gives, whether it can crit or falls off, and what is still unsettled after reading the page (R5). Flag data errors (R10) such as Puddle Punch's negative T3 coefficient.
- [ ] A self-check script (run, output pasted in the doc, script not kept unless under `packages/ingest/scripts/`) confirms every prop named in the worklist exists on its ability.
- [ ] **Gate:** the controller reads the doc, rules on every unsettled item, and amends Tasks 2, 3 and 5–7 below before they start.

### Task 2: AE7, AE8, AE10 — products, percent bonuses, health scaling, percent-of-health hits

**Owner:** engine. Independent of Task 1. **Files:** `packages/schema/src/common.ts`, `packages/schema/src/effects.ts`, schema tests; `packages/engine/src/resolve/index.ts`, `packages/engine/src/sources/profiles.ts`, new `packages/engine/test/ability-forms.test.ts`; `packages/optimiser/src/bound.ts` and its tests; `packages/ingest` prop-reference validation and `abilities-validate.test.ts`; `docs/mechanics.md` (M50–M52, M40.1 text), `docs/assumptions.md` if needed; `apps/web` only if a row does not render.

**Interfaces (produces):**

```ts
// common.ts: third ValueRef form. Factors are prop or const refs (no nesting). Resolves to the product of the resolved factors;
// approximate and assumptions are the union; the trace shows each factor.
z.object({ product: z.array(z.union([PropRef, ConstRef])).min(2) }).strict()

// effects.ts, DamageCommon (all row kinds): percent bonuses on the row's own amount.
// Each active entry (tier reached, condition on) multiplies the row's scaled amount (after spirit and other scales, before amps
// and mitigation) by (1 + pct / 100). Entries multiply together. A `stacks` condition is not allowed here (toggle or context only).
multipliers: z.array(z.object({ pct: ValueRef, condition: z.string().nullable(), minTier: z.number().int().min(0).max(3) }).strict()).optional()

// effects.ts, `instant` only (AE8): the amount grows as the target loses health.
// amount at target health % ≥ fromPct = `amount`; at ≤ toPct = `maxAmount`; linear in between (fromPct > toPct).
// Target health % is input.target.currentHealthPct.
healthScaling: z.object({ maxAmount: ValueRef, fromPct: ValueRef, toPct: ValueRef }).strict().optional()

// effects.ts, `instant` only (AE10): the hit is a percentage of the target's health instead of `amount` (which is then ignored;
// curations set it to { const: 0 }). `current` = maxHealth × currentHealthPct / 100. hits still multiplies.
amountPctOfHealth: z.object({ percent: ValueRef, of: z.enum(['max', 'current']) }).strict().optional()
```

- `healthScaling` and `amountPctOfHealth` are mutually exclusive (schema refine).
- A percent-of-health instant goes through the same amps, resist, `ignoresResist` and `ignoresAmps` handling as `percent_health` rows do today (read `profiles.ts` around the `percent_health` case and match it; state the choice in M52).
- **Executes (controller ruling):** an execute is curated as an `instant` with `amountPctOfHealth: { percent: { const: 100 }, of: 'current' }`, `damageType: 'pure'`, `ignoresResist: true`, `ignoresAmps: true`, gated by a `context` condition (`source: 'targetHealthPct'`, `op: 'lte'`, threshold = the ability's threshold prop). It needs no engine code beyond the above; M52 documents the pattern and that it is off at the default target health of 100%.
- **Bound:** these forms are on ability rows only (validated). M40.1 gains: every factor of a `product` and every `multipliers.pct` is ≥ 0 at zero stats and has only non-negative scale coefficients, else the bound is +∞. Target health is a fixed input, so `healthScaling` and `amountPctOfHealth` are monotone exactly as their props are. Extend `soundness.test.ts` and `bound-property.test.ts` with synthetic abilities using each form.

- [ ] Schema tests first: each form parses; nesting a product inside a product fails; both health forms together fail; a `stacks` condition in `multipliers` fails where the ingest can check it (condition kind is checked at ingest validation, not in zod).
- [ ] Engine tests first (synthetic dataset, hand-computed): product of two props with spirit scaling on one; a multiplier gated by a context condition is off at 100% health and on at 20%; a `minTier: 3` multiplier is off at tier 2; `healthScaling` at 100%, at the midpoint, and below `toPct`; `amountPctOfHealth` max and current at a stated health, with spirit resist applied; an execute pattern off at 100% and equal to current health at 10%.
- [ ] Implement; ingest prop-reference validation covers the new refs (a missing prop inside `product`, `multipliers`, `healthScaling`, `amountPctOfHealth` fails the ingest); `abilities-validate.test.ts` rejects the forms on item rows.
- [ ] Bound preconditions and tests; `pnpm -r typecheck`, `pnpm -r test`; `data/dataset.json` unchanged by `pnpm ingest --offline` (apart from `meta.pulledAt`).
- [ ] Docs: M50 (products), M51 (percent bonuses and health scaling), M52 (percent-of-health hits and executes), M40.1 addendum. Commit `engine: products, percent bonuses, health scaling, percent-of-health hits (M50–M52)`.

### Task 3: AE6 — charges (amended at the gate)

**Owner:** engine. After Task 1's gate and Task 2. **Files:** `packages/engine/src/fight.ts` (`castTimes`), `compute.ts` (`fullComboDamage`), `sources/profiles.ts` if rows need a charges field, `packages/schema/src/engine-api.ts` if `DamageSourceResult` gains fields, `packages/optimiser/src/bound.ts` (M40.5 / M40.7 cast envelope), tests in `packages/engine/test/charges.test.ts` and the optimiser soundness tests; `docs/mechanics.md` (M53).

**Intended model (confirmed or replaced at the gate from Task 1's findings):** an ability with N = `AbilityCharges` resolved at its tier (including the `ability_charges` stat through the `max_charges` scale, A14) holds N charges at the start of a fight. It casts whenever a charge is available and at least `AbilityCooldownBetweenCharge` seconds (0 if absent) have passed since its last cast. Charges recharge one at a time; each recharge takes the ability's cooldown. With N ≤ 1 nothing changes. The combo (`fullComboDamage`) counts N casts. The long-run rate (`sustainedPerSecond`) stays one cast per cooldown. Item actives are unaffected.

- Channel locks, zone coverage, ability-triggered procs and extra casts (M31, `extraCastShares`) all read the same cast times.
- **Bound:** the cast envelope uses the charge count at the ability's highest reachable tier and the node's `ability_charges` ceiling; casts are non-decreasing in charges and in cooldown reduction.

- [ ] Tests first: cast times for N = 1 (unchanged), N = 2 with a gap, N = 3 with a cooldown shorter than the gap, N from a tier upgrade, N raised by an `ability_charges` item; a charged dot's overlapping casts stack; a charged channel locks per cast; a charged zone row counts min(duration, stay) per cast; combo casts = N; sustained unchanged.
- [ ] Implement; bound envelope and soundness/property tests with a charged synthetic ability; regression pins for three heroes without charges.
- [ ] M53; commit `engine: ability charges in the fight and combo (M53)`.

### Task 4: AE2 — weapon and melee scale types (amended at the gate)

**Owner:** engine. After Task 3. **Files:** `packages/engine/src/resolve/index.ts`, `packages/engine/src/types.ts` (`ResolveCtx`), `stats.ts` / `compute.ts` (context construction, the scale-type relevance cache near `scaleTypesOf`), `sources/melee.ts` and `sources/weapon.ts` (shared helpers so the scale reads the same figure the melee and weapon rows show), `packages/optimiser/src/bound.ts`, `relevance.ts`; tests `packages/engine/test/weapon-scales.test.ts`, optimiser soundness; `docs/mechanics.md` (M54), `docs/assumptions.md` (A16 narrowed to the types still unapplied).

**Formulas:** from Task 1, ruled at the gate; this task implements exactly what the gate writes here. Types the gate leaves unsettled stay under A16.

- An ability amount with a now-resolved scale is no longer marked approximate for A16.
- Ordering: the weapon and melee figures used by a scale must not themselves depend on ability props (no cycle).
- **Bound:** M40.1 requires non-negative coefficients on these scale types (a negative one, as Puddle Punch T3 has, makes the bound +∞ for that hero unless the ability is left `unmodelled`); M40.4 states that light melee, heavy melee and bullet damage are non-decreasing in the boosters (weapon %, melee %, flat weapon damage, boons, spirit power for heavy melee).
- **Relevance:** weapon and melee items count as relevant for a hero whose rows carry these scales, in every build type; the build-type delivery class of an ability row stays "spirit" (M43: delivery is by how the damage is delivered, not by damage type).

- [ ] Tests first, hand-computed from the gate's formulas for at least: a `melee` scale with weapon % and melee %, a `heavy_melee` scale, each weapon scale type the gate settled, an upgrade that appends a scale, an unsettled type still flagged A16.
- [ ] Implement; bound, relevance and soundness tests; regression pins for three heroes with no such scales.
- [ ] M54, A16 text; commit `engine: weapon and melee scale types on ability values (M54)`.

### Tasks 5–7: Curation (parallel, one worktree each; file sets do not overlap)

**Owner:** scraper. After Task 4. Worklist rows from Task 1, as ruled at the gate.

- **Task 5:** `batch2.ts`, `batch3.ts` and their tests (Seven, Lady Geist, McGinnis, Sinclair, Vyper, Shiv; Celeste, Victor, Apollo, Rem, Graves, Nurse Harrow, Mirage, Baba).
- **Task 6:** `batch4.ts`, `batch5.ts` and their tests (Bebop, Drifter, Billy, Viscous, Yamato, Silver; Venator, Rat King, Danny, Paradox, Wraith).
- **Task 7:** `batch6.ts`, `batch7.ts` and their tests (Violet, Abrams, Haze, Vindicta, Grey Talon, Lash, Mina, Warden, Ivy; the auto fixes, adding entries for Grapple Arm, Consecrating Grenade, Rule, Ratannia!, Splatter, Rake where the gate rules them in).

Each edits only its two batch modules, their two test files, and `docs/ability-pass/stage2-batchN.md` (proposed mechanics and assumption text, data observations). Per ability: read the cached page (`scripts/show-ability-page.ts`), add the rows or forms the worklist names, update `modelNotes` (remove the "Not counted" clause that is now counted; keep the rest), set `approximate` to false only when nothing is left out, move an ability from `unmodelled` to curated when it gains a row. Each changed ability gets a test that pins the new row's props and one hand-computed number at a stated tier, spirit power and (for weapon or melee scales) weapon stats.

### Task 8: Integrate and verify

**Owner:** controller with scraper / data-qa / engine as needed.

- [ ] Merge the batch branches; assign M and A numbers from the batch notes; `pnpm ingest --offline`; data-qa agent on the dataset.
- [ ] Data checks as in Stage 1 (every curated ability's rows are exactly its curation's; no NaN, infinite or negative figure for all heroes at T3 with 0 and 100 spirit power, default conditions and every toggle on, at target health 100% and 20%).
- [ ] Optimiser soundness and bound-property over the real dataset; note every hero whose bound is +∞ (nothing proven) and why.
- [ ] Before/after Best build table (Any, Gun and Spirit; Full; fight 10 s; min green 3) for Seven, Lady Geist, Celeste, Bebop, Billy, Viscous, Yamato, Venator, Vyper, McGinnis, Shiv, Paradox.
- [ ] Update `docs/ability-effects.md` ("Stage 2 outcome", the still-unmodelled list), `docs/progress.md`, README counts.
- [ ] Whole-branch review (fresh reviewer), one fix wave, browser check of two heroes.

---

## Amendments at the Task 1 gate (2026-12-03)

Evidence: `docs/ability-pass/stage2-research.md` (sections 2, 3, 5, 6). These rulings bind Tasks 3–8. Order of work: Task 2 → Task 3 → Task 3b → Task 4 → Tasks 5–7 → Task 8.

### Rulings (S1–S16)

- **S1 `melee`, `heavy_melee` (settled).** amount = base + coef × L, or base + coef × H, where L and H are the hero's light and heavy melee before mitigation exactly as `sources/melee.ts` computes them (boons, weapon % at 50%, melee %, and for heavy the hero's spirit scaling and heavy melee %). No flat weapon damage, no crit, no falloff inside the scale.
- **S2 `weapon_damage_increase`: reading W1, as an assumption.** amount = base + coef × weapon_damage_pct (percent points: items, investment, active conditional weapon items). No boons, no flat weapon damage. No wiki page shows a worked number, so every value resolved through this scale is `approximate` and carries a new assumption (A158).
- **S3 `weapon_power`: reading P1, as an assumption.** A prop with a `weapon_power` scale resolves to B × burst × (1 + Σcoef / 100): B = per-bullet damage without flat weapon damage, burst = the weapon's bullets per burst; the prop's own base is not added. It matches the wiki card's rendered numbers; the patch-note wording disagrees, so it is `approximate` with its own assumption (A159).
- **S4 `weapon_damage` (coefficient 1 beside boon scaling): reading D1.** A category marker with no numeric effect. The value stays `approximate` with A16 noted. Ira Domini's `BonusDamage` is curated as base + boon scaling (an exception to M47). Consecrating Grenade's burn stays out (it hits the burning target's allies).
- **S5 Charges rule (settled).** As the intended model in Task 3, with two corrections: `AbilityCooldownBetweenCharge` is **not** reduced by cooldown reduction (the `charge_cooldown` scale resolves to the base value; A14 narrowed); and bonus charges (`ability_charges`) apply to every ability whose `AbilityCharges` at its tier, before bonuses, is ≥ 1, with or without a `max_charges` scale on the prop, and never to one with 0. No double counting where the scale is present. Rapid Recharge's 30% gap cut is not modelled (an under-count; noted in M53).
- **S6 Event-charged abilities are outside AE6.** An ability with `AbilityCooldown` ≤ 0 or an `AbilityChargesConditionally` prop (Card Trick, Jar of Dead, Healing Needles) casts as today.
- **S7 Charges are automatic.** They come from the props for every ability, curated or auto; 13 auto abilities change. Regression pins use heroes with no charged ability at any tier (not Holliday, Paige, The Doorman, Dynamo, Rem, Infernus, Kelvin, Grey Talon, Venator, Ivy, Celeste, nor any worklist hero).
- **S8 Scale-only `Multiply` (R10) is fixed in this stage (Task 3b).** Ingest: a delta whose `Multiply` is only on its Scale keeps `op: 'add'` and the scale keeps `multiply: true`. Engine A6: under `op: 'add'`, a delta scale with `multiply: true` multiplies the existing coefficient of the same scale type instead of appending. Entry-level `Multiply` is unchanged.
- **S9 Executes.** The ruled pattern stands (gate on the input target health before the hit; the page checks after the hit, so it under-counts; said in M52). Ira Domini's execute is not a kill: an `instant` with `amountPctOfHealth: { percent: { prop: 'ExecuteThreshold' }, of: 'max' }`, pure, gated by the context condition `targetHealthPct lte ExecuteThreshold`.
- **S10 Missing-health hits.** `amountPctOfHealth.of` gains `'missing'` = maxHealth × (1 − currentHealthPct / 100) (added in Task 3). Rake's missing-health part is curated with it.
- **S11 Percent-of-health parts with no stated damage type** (Paradoxical Swap T3, Borrowed Decree T3): curated only if the prop's `cardType` or the page names the type; otherwise still "Not counted" (R5).
- **S12 Left out, with a note:** Screwjab Dagger's per-stack bonus (depends on the cast index); Serrated Knives' shared refreshed bleed (separate overlapping dots are counted, an under-count); Slam Fire (AE3, Stage 3); Close The Deal's fall damage (no height); Assassinate's low-health bonus, Boot Kick's `BonusDamage`, Rat Swarm, Card Trick, Time Wall, Fixation (still R5 or Stage 3); Splatter's bounces (whether they land on the same hero is not stated).
- **S13 Mini Turret T3:** dps = product [`TurretDPS`, `AttackSpeedMult`, const 0.01] (DPS proportional to fire rate, stated as an assumption).
- **S14 Heavy Barrage:** a zone `dot`, dps = product [`DamagePerRocket`, `GrenadesPerSecond`] for `AbilityDuration`; the ramp-up is ignored (slight over-count, `approximate`, assumption). Marked `channel` only if the page or card says McGinnis cannot shoot (M49 rule).
- **S15 Vexing Bolt copy:** a second `instant`, amount = product [`MinDamage`, `CloneDamagePercentage`, const 0.01], behind a toggle "Spectral Assistant out", default off.
- **S16 Scrap Grenade:** the lower reading. Shrapnel row `hits: { const: 3 }` (the base `Detonations`), plus one `BigExplosionDamage` row with `minTier: 3`; curated only if the page supports one target taking each detonation, otherwise R5.

### Task 3 (charges) — amended

As written, with S5–S7. Also in this task: `amountPctOfHealth.of: 'missing'` (S10) in schema, engine, validation and M52, with a test. The cast timeline: N charges at t = 0; cast when a charge is held and the gap since the last cast has passed; a recharge timer of one cooldown runs whenever below N (one charge at a time). Docs: M53; A14 text.

### Task 3b: Scale-only `Multiply` (new)

**Owner:** engine (touches ingest too). **Files:** the ingest's value parser (`parseValue` in `packages/ingest/src`), `packages/engine/src/resolve/index.ts` (`applyUpgrades`), tests in both packages, `data/dataset.json` regenerated with `pnpm ingest --offline`, `docs/mechanics.md` / `docs/assumptions.md` (A6 text), `docs/progress.md` (remove the fixed R10 items).

- [ ] Tests first: ingest, a delta with `Multiply` only on its scale parses to `op: 'add'` with `multiply: true` on the scale, and entry-level `Multiply` still gives `op: 'multiply'`; engine, Puddle Punch-shaped props (base 20 + melee 0.6, T1 +20, T3 −40 with melee scale 0 multiply) resolve `Damage` to base 0 with a melee coefficient of 0 at T3, and a Flawless Advance-shaped delta (+65, spirit ×1.15) gives +65 with the spirit coefficient × 1.15.
- [ ] Implement; regenerate the dataset; list every ability prop whose resolved value changes at any tier (a script run, output in the report) and confirm each against its wiki card text.
- [ ] Commit `ingest, engine: scale-only Multiply on upgrade deltas (A6)`.

### Task 4 (weapon and melee scales) — amended

Implements S1–S4 exactly. Values through S2 and S3 carry A158 / A159 and `approximate`; S4 keeps A16. The scales apply to every ability, curated or auto (Hook, Rule, Ratannia! and Consecrating Grenade's impact change without curation). Bound: non-negative coefficients on `melee`, `heavy_melee`, `weapon_damage_increase`, `weapon_power` are an M40.1 precondition; L, H, B and weapon_damage_pct are non-decreasing in the boosters.

### Tasks 5–7 (curation) — amended

Worklist: `docs/ability-pass/stage2-research.md` section 4, as ruled by S9–S16. Task 7 also checks the four auto abilities that change through Task 4 (Hook, Consecrating Grenade, Rule, Ratannia!, plus Rake's missing-health part): curate an entry only where the auto row is wrong after Task 4 (damage type, falloff, crit); otherwise leave it auto and say so.
