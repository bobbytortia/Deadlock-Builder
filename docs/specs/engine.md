# Spec: `packages/engine` (step 4)

**Owner:** engine subagent (sonnet). **Reviewer:** architect. **The user approves at the end of this step.**
**Goal:** implement `computeBuild` and `sweep` exactly as typed in `packages/schema/src/engine-api.ts`. Every formula comes from
`docs/mechanics.md` (M1–M13), or from an assumption in `docs/assumptions.md` (A1–A17).

This step has two phases:
- **Phase A (now):** all mechanics, weapon, melee, item stats, and every generic profile kind. Test against synthetic fixtures and the real dataset.
- **Phase B (later, after ingest curation lands):** hand-checked cases for the curated abilities and proc items of Haze, Seven and Infernus.
  The architect adds those cases to this file when the curated data exists.

## 1. Files you own
```
packages/engine/
  src/index.ts           exports computeBuild, sweep (signatures fixed by EngineApi)
  src/resolve/           value resolution: props + upgrades (A6) + scaling (M1, A14–A16)
  src/stats.ts           ResolvedStats: boons (M10), investment (M11), item modifiers, spirit power (M2), hero spirit scaling (A8)
  src/mitigation.ts      falloff (M6), crit (M7, A9, A12), resist + shred (M8), amps (M9)
  src/sources/           weapon.ts (M3, M4, A10), melee.ts (M5, A17), profiles.ts (instant, dot, pulse, percent_health, on_hit_proc, build_up)
  src/trace.ts           helpers that build TraceStep[] with citation and assumption ids
  src/validate.ts        BuildWarning generation
  test/                  vitest
```
Don't add runtime dependencies. `@dbm/schema` (types and zod) is the only one.

## 2. Data you get
- `Dataset` (see `packages/schema/src`). Real data is in `data/dataset.json` once ingest has written it. The scraper is producing it now, from cached wiki data.
  Until it exists, use the schema fixture `packages/schema/src/__tests__/fixture.ts` and your own synthetic fixtures.
- Tests that need the real dataset must **skip** (not fail) when `data/dataset.json` is missing. Load it with `fs` in the test only, never in `src`.

## 3. Pipeline (`computeBuild`)
1. `BuildInput.parse(input)` applies defaults. Look up the hero; an unknown hero → return a report with the `unknown_hero` warning and empty sources (don't throw).
2. **Validate** and emit `BuildWarning`s; never throw for user mistakes:
   - unknown or duplicate items (dedupe);
   - more than 12 items;
   - unknown condition ids;
   - ability points: the sum of tier costs (1/2/5) of bought tiers > `levels[level].abilityPoints`;
   - unlocks: the count of non-`locked` abilities > `abilityUnlocks`.

   Level = the highest level whose `boons` ≤ input boons.
3. **Resolve stats** (`ResolvedStats`, each a `TracedNumber`):
   - **Investment (M11):** spend per item slot = Σ cost of owned items in that slot. Bonus = the last step with `threshold ≤ spend`. Weapon → `weapon_damage_pct`; spirit → `spirit_power` (flat); vitality → `max_health_pct`. (A4)
   - **Modifiers:** every `target:'self'` modifier from owned items, and from abilities at tier ≥ `minTier` whose ability isn't locked, whose condition (if any) is on. `stacks` conditions multiply by the stack count.
     Percent stats sum (A1 for weapon damage). Exception: `spirit_power_pct` multiplies per M2.
   - **Spirit power (M2):** `(perBoon.spiritPower × boons + Σflat + investment + extra.spiritPower) × Π(1 + pctᵢ/100)`.
   - **Hero spirit scaling (A8):** `base stat += spiritScaling.<stat> × totalSP`. Applies to bulletDamage, roundsPerSecond, fireRatePct, clipSize, bulletResist, spiritResist and heavyMelee. Mark these sources approximate.
   - `bulletDamage` (M3, without amps, falloff, resist or crit), `roundsPerSecond` (A10), `clipSize` (A10, floor), `maxHealth` (base + perBoon + flat, then × (1 + max_health_pct/100)).
   - `extra.weaponDamagePct` adds to `weapon_damage_pct`.
4. **Resolve values** (`resolveValue(owner, ValueRef, state, stats)`):
   - `{const}` → the value.
   - `{prop}` → start from the base prop (or 0 if it first appears in an upgrade), then apply the upgrade deltas of tiers 1..state in order (A6: `add` adds value and appends scales; `multiply` multiplies the value and every scale coef).
   - Then scaling: `spirit` (M1), the A14 types and `power_increase` (A15).
   - Types listed in A16 aren't applied: mark approximate and add a trace note.
5. **Enemy-side modifiers** (`target:'enemy'`, conditions on): shred per scope (M8, combined multiplicatively); amps per scope (M9).
   `global.target_parried` on → one multiplicative +25% amp, scope all (M9; Damage Amplification lists parry as multiplicative).
6. **Sources:**
   - **weapon** (always), **alt_fire** (when `hero.altFire`), **melee_light** and **melee_heavy**.
   - Each **non-locked** ability's damage profiles with `minTier ≤ state` and condition on.
   - Each owned item's damage profiles.
7. **Mitigation** for each hit, in this order (M3, M9, M6, M7, M8):
   - raw;
   - × (1 + additive pool) — skipped where `additiveAmpsApply` is false;
   - × multiplicative × instance amps → `afterAmps`;
   - × falloff (if `falloff`; at `combat.distanceMeters`);
   - × crit blend (A9, if `canCrit` and headshotRate > 0);
   - × (1 − finalResist/100) for the damage type → `final`.

   Pure damage: additive amps only, and no resist.
8. Per profile kind:
   - **instant:** `perUse = final × hits`; `cooldownSeconds` from the owner's `AbilityCooldown` (A14); `sustainedPerSecond = perUse / cooldown` (A13).
   - **dot:** ticks = `floor(duration / tickInterval)` (A5), or continuous when null. `perSecond = final dps`; `perUse = final dps × ticks × tickInterval` (or × duration).
   - **pulse:** `floor(duration / interval)` pulses × final per pulse.
   - **percent_health:** amount = `percentPerSecond/100 × (max ? target.maxHealth : target.maxHealth × currentHealthPct/100)`, then as dot (A2 where relevant).
   - **on_hit_proc:** `perSecond` per A11 using the weapon's hits per second (bullets × pellets / s; melee uses no rate, so perSecond is null). `extraTargets` filled from the ref.
   - **build_up:** `shotsToTrigger = ceil(100 / (perHitPct × falloffScale))`; the result links to the `onTrigger` profile (report the trigger's damage on its own source).
   - **weapon:** M4 for `perSecond` and `sustainedPerSecond`; `perUse` = one magazine; `hitsPerUse = clipSize × bulletsPerShot`.
9. `summary`:
   - `weaponDps` / `weaponSustainedDps` from the weapon source;
   - `fullComboDamage` = Σ `perUse` of every ability source + Σ one proc (`final` amount) of each item `on_hit_proc` source + Σ `perUse` of item `instant`, `dot`, `pulse` and `percent_health` rows. Rows reached through an `onTrigger` are not added on their own (their `perUse` is scaled by the trigger count, M26), and build-ups add nothing (M15, Task 13). A combo second cast (`extraCast`, M31) adds one more cast of each matching ability to `fullComboDamage` and has its own `<item>.extra_cast` row;
   - `procDps` = Σ `perSecond` of item bullet/headshot procs and build-ups (while firing, the base of `weaponDps`); `procSustainedDps` = Σ their `sustainedPerSecond` (a row without one carries its `perSecond`), the base of `weaponSustainedDps` (M15).
10. `unmodelled`: for each non-locked ability and owned item with `modelStatus: 'unmodelled'`, list its props resolved at the current state (value per §3.4).
11. `approximate` = any source approximate, or any `auto` / `unmodelled` status among sources.
    **Which assumptions set a source's `approximate` flag (architect ruling 2026-11-27):** only those that change `perHit` or `perUse`.
    A13 only changes `sustainedPerSecond`, and A3 only matters when falloff < 1, so both are **listed** in `assumptions` but don't set the flag.
    Every other assumption, when applied, sets it.

**Purity:** no I/O, no Date, no Math.random, no mutation of the inputs. `computeBuild` on a typical build (6 items, all abilities) takes **< 5 ms**; there's a benchmark test.

`sweep`: for each x, clone the input, set the parameter, and run `computeBuild`:
- `boons` sets boons;
- `extraSpiritPower` / `extraWeaponDamagePct` set `extra`;
- `distanceMeters` sets combat distance;
- the target resist sweeps set target resists;
- `abilityTier` sets that slot's state.

`bySource[id]` = `perSecond ?? perUse ?? 0`.

## 4. Tests (write these first)

### 4.1 Mechanics, from the wiki's own worked examples (synthetic fixtures)
| Id | Case | Expected | Source |
|---|---|---|---|
| W1 | Spirit damage: base 65, coef 0.8, SP 20 | 81 | Spirit Power (Flog example) |
| W2 | Spirit damage: base 33, coef 0.19, SP 76 | 47.44 | Spirit Power (Tesla example) |
| W3 | Resist 40% and 20% | total 52% | Damage Resistance example |
| W4 | Shred 25% and 20% vs 52% | shred 40%, final 12% → damage × 0.88 | Damage Resistance example |
| W5 | Shred > resist: resist 30%, shred 50% | final −20% → × 1.2 | Damage Resistance § Negative Resistance |
| W6 | 100 base, additive −30% → 70; add +20% additive → 90; parry ×1.25 → 112.5 | 70 / 90 / 112.5 | Damage Amplification example |
| W7 | Crit mult with critBonusScale −20 | 1.52 | M7 |
| W8 | Falloff: start 19.99, end 46, endScale 0.1 at 33 m / 10 m / 50 m | 0.549827 / 1 / 0.1 | M6 |
| W9 | Upgrade deltas (A6): base 10 + T1 add 5 + T2 `{Value 0, Scale spirit 0.4}` at SP 10 | 19 at T2 | A6 |
| W10 | Levels table as in SoulUnlockData (level 3 = 3 boons, 2 unlocks (levels 0 and 2), 2 points (levels 1 and 3)). At boons 3: abilities `[1, 0, 'locked', 'locked']` → no warning (2 unlocks, 1 point). `[2, 0, 'locked', 'locked']` → `ability_points_exceeded` (1 + 2 = 3 > 2). `[0, 0, 0, 'locked']` → `ability_unlocks_exceeded` (3 > 2). | as stated | M10 |

### 4.2 Oracle: every hero in the real dataset (skip if missing)
With 0 boons, no items, distance 0, headshot 0 and target resist 0, weapon `perSecond` must match `hero.weapon.oracle.dps`, and `sustainedPerSecond` must match `oracle.sustainedDps`, both within 0.5%.

Also at 10 and 35 boons: compare against `oracle + perBoon.oracleDps × boons` (and the sustained equivalent) within 0.5%. **Exception:** heroes with a non-zero `spiritScaling` on clipSize, roundsPerSecond or fireRatePct (A8 changes their sustained value). For them, assert only the non-sustained DPS, and list them.

Any hero that fails → a test entry listing the hero and the reason. Don't loosen the tolerance. (Verified by hand: Haze, Seven with its 3-round burst, Infernus and Violet all satisfy `dps = bulletDamage × bulletsPerShot × roundsPerSecond` and `sustained = clip × dmg / (clip/rps + reload)`.)

### 4.3 Hand-checked real-data cases (computed by the architect from the 2026-11-26 data; skip if the dataset is missing)
Expected values are to 4 decimal places; assert within 0.01%. "Abilities" here are **auto-classified** profiles; once Phase B curation lands, the architect will move these to curated versions.

| Id | Build | Expected |
|---|---|---|
| R1 | Haze, 0 boons, no items | weapon dps 50.095, sustained 26.432 (oracle) |
| R2 | Infernus (`hero_inferno`), 10 boons, no items | bullet 6.38; weapon dps 60.7618; sustained 33.8761; SP 11; Napalm (`ability_incendiary_projectile`, state 0) instant 46.6; Concussive Combustion (state 0) 135.7243; Flame Dash (state 0) dot 37.7/s, 6 ticks (A5), perUse 113.1 |
| R3 | R2 + Extended Magazine (`upgrade_clip_size`) + Extra Spirit (`upgrade_improved_spirit`) | weapon investment 800 → +9%; weapon dmg % 8 + 9 = 17 (A1); bullet 7.4646; dps 71.0914; clip floor(27 × 1.3) = 35; sustained 44.0947; spirit investment 800 → +7; SP 11 + 10 + 7 = 28; Napalm 56.8; Flame Dash perUse 148.8 |
| R4 | R3, target bullet resist 30%, spirit resist 20% | bullet final 5.2252; Napalm final 45.44 |
| R5 | R4 + `global.target_parried` on | Napalm final 56.8 (56.8 × 1.25 × 0.8) |
| R6 | Seven (`hero_gigawatt`), 0 boons, headshotRate 1 | bullet final 17.82; dps 103.9066. With headshotRate 0.5: dps 83.4402 (A9) |
| R7 | Violet (`hero_artist`), 0 boons, headshotRate 1 | crit mult 1.52; bullet 45.6 |
| R8 | Haze, 0 boons, distance 33 m | bullet 2.8921; at 50 m: 0.526 |
| R9 | Seven, 20 boons, Boundless Spirit (`upgrade_boundless_spirit`) | spirit investment 6400 → 45; flat SP 22 + 30 + 45 = 97; total 111.55 (× 1.15, M2); Static Charge (`citadel_ability_static_charge`, state 0) 123.3629 |
| R10 | Seven, 20 boons, Boundless Spirit + Extended Magazine + Rapid Rounds (`upgrade_rapid_rounds`) + Extra Spirit | weapon spend 1600 → +12%; weapon dmg % 20; bullet (10.8 + 4.8) × 1.2 = 18.72; rps 5.8309 × 1.09 = 6.3557 (A10); dps 118.9783; clip floor(29 × 1.3) = 37; sustained 84.7622; spirit spend 7200 → 45; SP (22 + 30 + 10 + 45) × 1.15 = 123.05; Static Charge 132.4725. Lightning Ball (`citadel_ability_lightning_ball`, state 0) is `unmodelled` in the auto data (DPS without a duration prop), so it must appear in `report.unmodelled` with its `DPS` value resolved to 136.525 (75 + 0.5 × 123.05), and **not** as a source |

If a real-data case disagrees with your implementation, **don't change the expected value**. Report the disagreement with your reasoning; the architect decides.

### 4.4 Behaviour
- A locked ability produces no sources.
- An effect with `minTier` 2 is absent at state 1 and present at state 2.
- An unknown item → warning, and the rest still computes.
- `sweep` over boons 0..35 returns 36 points with monotonically non-decreasing weapon dps for Haze.
- Purity: `computeBuild` twice on the same input gives deep-equal results; the input object isn't mutated (freeze it in the test).
- Every `TraceStep` that applies a formula has a non-null `citation` or `assumption`.
- Benchmark: 200 runs of R10 average < 5 ms.

## 5. Definition of done (Phase A)
1. `pnpm --filter @dbm/engine test` and `typecheck` pass. 4.1 and 4.4 run always. 4.2 and 4.3 run when `data/dataset.json` exists. Say which ran.
2. Every formula line has a `// M<n>` or `// ASSUMPTION(A<n>)` comment.
3. Report: real test output, the oracle table (heroes that pass, plus failures with reasons), any disagreement with 4.3, and any place the spec was unclear.
