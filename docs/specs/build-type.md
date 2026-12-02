# Build type: Any / Gun / Spirit

Approved by the user on 2026-12-02 ("Yes, build it"). Evidence and prototype: docs/reviews/2026-12-02-best-build-scoring.md §5.

## Why

Best build recommends gun builds for spirit heroes (Celeste, Seven, Lady Geist). The user asked for a toggle "if you want to build a spirit build or a gun build … that way the characters who are spirit based you can select that and it can work properly."

## What it is

A **Build type** choice in the Best build tab with three options:

- **Any** (default): as today, all fight damage counts.
- **Spirit**: only damage delivered by abilities and item effects counts toward the score.
- **Gun**: only damage delivered by the weapon and by bullet-triggered effects counts.

## Decided

- **Classified by delivery, not by damage type** (review §5 problem 1). Each row of the fight is one of two classes:
  - **gun**: the weapon row, and every row a bullet triggers (bullet procs and their nested rows, magazine-limited procs), whatever its damage type (Tesla Bullets, Toxic Bullets, Mystic Shot, Siphon Bullets are gun).
  - **spirit**: ability rows, item actives, pulses, ability-triggered procs and their nested rows, extra casts.
  - Rows the fight already excludes (melee, alt fire) are in neither.
- **Strict filter**: the other class has weight 0. (A partial weight for the other class is a possible follow-up; not now.)
- **Fight measure only.** The selector shows only when the measure is Fight. With Weapon DPS or Full combo it is hidden and the request is Any.
- **Lives in the engine's measure**: `MeasureSpec` gains `damage?: 'any' | 'gun' | 'spirit'` (absent = any). `fightDamage` reports the split so every consumer uses one definition: `FightResult` gains `gun`, `spirit` (class totals, `gun + spirit === total`) and `abilities` (the part of `spirit` from the hero's ability rows and procs their casts trigger are NOT included: ability rows only).
- **The search follows automatically** (phase 1, phase 2, tiers, top 5, buy order, item breakdown all pass `req.measure` to `measure`).
- **The upper bound applies the same weights** to its row terms (review §5 "What the bound needs"), so "proven" stays truthful per build type. Brute-force and bound-property tests run once per build type.
- **Result card** for Gun or Spirit shows the scored number and the total, and for Spirit the abilities' share:
  - "Spirit damage (10 s): 8,114 of 9,200 total · abilities 1,999 (25%)"
  - "Gun damage (10 s): 14,442 of 15,031 total"
  - Any is unchanged ("Fight damage (10 s)").
- **Share link**: `o.b` = `'g'` or `'s'`; absent = Any. The existing rule holds (once any `o` field is written, `s` is written too).
- **Always-on only** composes with it (independent axes).
- **Stale result**: changing Build type marks a shown result stale like the other settings.
- New mechanics section **M43** and assumption **A135** (the delivery classification).

## Non-goals

- Not changing what Any returns.
- Not for Weapon DPS or Full combo.
- No hero-based default (the user picks).
- The fuller ability model (curating the 72 unmodelled abilities) is separate; until then a Spirit build for heroes with uncounted abilities leans on damaging items, and the existing "Not counted yet" note explains why.

## Approaches considered

1. **Engine measure option, by delivery, weighted bound** (picked).
2. By damage type: rejected, bullet-fed spirit procs would pull magazine and fire-rate items into Spirit builds and drop out of Gun builds.
3. Filter in the optimiser only: rejected, duplicates the row classification outside the engine and the calculator could not show the same number.
4. Item-colour rule ("at least N spirit items"): rejected, crude and not what the score means.
