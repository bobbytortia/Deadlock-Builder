# Ability pass Stage 2, Task 5: batches 2 and 3

Branch `s2-b23`. Files: `packages/ingest/src/curation/abilities/batch2.ts`, `batch3.ts` and their tests. Rulings applied:
S11–S15 (plan `docs/plans/2026-12-03-ability-pass-stage2.md`), M50–M53. Numbers below are at 100 spirit power, default
settings (1.5 s ground stay, target at 100% health), unless stated.

## Per ability

### Lightning Ball (Seven), Seven rev 246824
- Changed: the "T1 extra charge (AE6, R8)" clause is gone; the engine casts both charges (M53: 2 charges from T1,
  `AbilityCooldownBetweenCharge` 6 s apart, cooldown 26 s). Nothing else was left out (the T2 slow is utility), so the row is
  now `approximate: false` and the notes have no "Not counted".
- Test: T1 casts at 0 and 6 s in a 10 s fight (cast times and fight damage ÷ per use = 2); T0 one cast.
- Per use unchanged (T3: 293.6 at the 1.5 s stay). Casts in 10 s at T1+: 1 → 2.

### Mini Turret (McGinnis), McGinnis rev 244415
- Changed: dps = product [`TurretDPS`, `AttackSpeedMult`, const 0.01] (S13). The card's T3 text is "+25% Turret Fire Rate",
  and the T3 delta raises `AttackSpeedMult` from 100 to 125, so the prop reads as a percent of the base rate. At T0–T2 the
  factor is exactly 1 (100 × 0.01; checked: 66, 24 and 34 come out exact in floating point). Charges clause removed (T2: 3
  charges, 3 s apart, cooldown 18 s; each turret its own zone cast). Still not counted: the falloff measured from the turret.
- Tests: T2 76 per second / 114 per use (as before); T3 95 per second, 142.5 per use, 2850 at the 30 s stay; T2 casts at 0,
  3 and 6 s in a 10 s fight.
- T3 per use: 114 → 142.5.

### Heavy Barrage (McGinnis), McGinnis rev 244415
- Changed: `unmodelled` → curated (S14). One zone `dot`, dps = product [`DamagePerRocket`, `GrenadesPerSecond`] (card
  labels "Damage Per Rocket", "Rockets per second"), continuous (no tick interval: the per-rocket interval would be
  1 ÷ rate, which no form expresses, and the page states none), for `AbilityDuration` (T2 +6 s). The rockets home on a
  targeted location, so it is a ground area the target can leave (R7, M42). Every rocket that falls while the target is in
  the area hits it (A138). `ExplosionFalloffDisabled` is 1, so no falloff.
- Not a channel: the card says McGinnis is slowed and can still use stamina; neither card nor page says she cannot shoot,
  so under M49's rule (a statement, not a guess) `channel` is not set.
- Not counted: the fire-rate ramp at the start (`IntervalRampUpStart` 0.35, `IntervalRampUpTime` 0.3 s; unexplained), an
  over-count; the spread (`MaxSpread`) around the aimed spot. `approximate: true`.
- Tests: T0 246 per second, 369 per use, 1968 over the full 8 s; T3 (72 per rocket) 432 per second, 648 per use, 6048 over
  14 s.
- T3 per use: 0 (unmodelled) → 648.

### Vexing Bolt (Sinclair), Sinclair rev 246829
- Changed: a second `instant` `assistant_bolt`, amount = product [`MinDamage`, `CloneDamagePercentage`, const 0.01] (S15),
  behind the toggle `ability.ability_magician_magicbolt.assistant_out` "Spectral Assistant out", default off. The card says
  the assistant also casts the bolt at reduced damage, and labels `CloneDamagePercentage` "Assistant Damage" (50, T3 +50).
  It uses the main bolt's low end (A144), as the main row does.
- Charges: `AbilityCharges` is 1 (one charge), so nothing changes without bonus-charge items; the notes now say so.
- Still not counted: the growth to `MaxDamage` with flight time (R5).
- Tests: default off (one row); on, T0 76.5, T3 153.
- T3 per use: 153 → 153 (306 with the toggle on).

### Screwjab Dagger (Vyper), Vyper rev 244464
- Changed: charges clause removed (2 charges, T1 3; gap 4 s, T3 2 s; cooldown 10 s). The per-stack bonus of later daggers
  stays out (S12): the k-th dagger's bonus depends on how many hit before, which no form expresses; every dagger counts as
  the first (under-count). The T3 refund of `CooldownRefundPercent` (55%) of the charge cooldown on hit stays out (M53 does
  not model refunds; under-count). T2 shred stays out (AE5).
- Test: T3 casts at 0, 2 and 4 s in a 10 s fight.
- Per use unchanged (130). Casts in 10 s at T3: 1 → 3.

### Lethal Venom (Vyper), Vyper rev 244464 — not changed (needs a ruling)
- The card says only that the damage "is increased by the target's missing health", with a minimum (`VenomMinDamage` at
  `VenomMinDamageHealthPercentage` 100%) and a maximum (`VenomMaxDamage` at `VenomMaxDamageHealthPercentage` 30%). The
  page's ability notes cover targeting and the T3 build-up only. Neither states a linear shape between the two points, and
  M51 allows `healthScaling` only where the page does, so the row is left at the full-health value (A144) and the notes now
  give that reason instead of "AE8". A test pins that target health does not change it.
- Per use unchanged (85.1 at T0; T3 also 85.1).

### Serrated Knives (Shiv), Shiv rev 244423
- Changed: charges clause removed (2 charges, T2 4; gap 2 s; cooldown 16 s); each knife is its own bleed. The card says each
  further hit adds a stack and refreshes the bleed's duration; separate bleeds end on their own timers, so earlier stacks
  end sooner than in the game (under-count, S12), stated in the notes. `FullRageCurrentHealthDamagePct` stays out (R5).
- Test: T2 casts at 0, 2, 4 and 6 s in a 10 s fight (cast times only: the later bleeds run past 10 s).
- Per use unchanged (T3: 294). Casts in 10 s at T2+: 1 → 4.

### Threadsap (Baba), Baba rev 245406
- Changed: the "T3 extra charge (AE6, R8)" clause replaced by the charge count (T3: 2 charges, 6 s apart, cooldown 14 s from
  T2). AE4 and AE5 parts stay out.
- Test: T3 casts at 0 and 6 s, fight damage ÷ per use = 2; T2 one cast.
- Per use unchanged (50). Casts in 10 s at T3: 1 → 2.

### Itani Lo Sahn (Apollo), Apollo rev 247416
- Changed: the delayed hit carries `multipliers: [{ pct: BonusDamagePercent, condition: low_health, minTier: 0 }]` with the
  context condition `ability.ability_fencer_ultimate.low_health` (`targetHealthPct lte LowHealthEnemyThresholdPct`). The card
  says the delayed damage deals bonus damage "against half-health enemies"; the prop is labelled "Low Health Threshold" (50).
  I chose `lte` because a target at exactly half health is a half-health enemy; the choice matters only at exactly 50%.
  Off at the default 100%. T3 raises `BonusDamagePercent` 60 → 120 (data; the T3 text is a placeholder, Stage 1 ruling).
- Nothing on the delayed hit is left out any more, so it is `approximate: false` (the impact already was). The time slow's
  damage reduction on other damage stays unmodelled, as before.
- Tests: 460 at 100% and 51%; 736 at 50% and 40% (T0); 1012 at 40% (T3); the impact never takes the bonus.
- T3 per use of the delayed hit: 460 → 460 at default health (1012 at ≤ 50% health).

### Borrowed Decree (Graves), Graves rev 245407 — not changed (S11)
- `CurrentHealthDamagePercentage` exists only as a T3 delta, so it has no `cardType`; the T3 text says "+5% Current Health as
  Damage" on death and the page names no damage type (its notes are about ghoul behaviour). Per S11 it stays "Not counted";
  the note now cites S11 instead of AE10.

### Life Drain (Lady Geist)
- Left as it is (S17, `chargesStack: false`).

## Proposed assumption text (ids at integration)
- **Mini Turret fire rate (S13):** "Mini Turret's damage per second rises in proportion to its fire rate: T3's +25% fire rate
  (`AttackSpeedMult` 100 → 125) is TurretDPS × AttackSpeedMult / 100." Why: the card states the fire rate, not the DPS; each
  shot's damage is not given. Affects: Mini Turret T3. Could join A143.
- **Heavy Barrage ramp (S14):** "Heavy Barrage fires at its full `GrenadesPerSecond` from the start; the slower first rockets
  (`IntervalRampUpStart`, `IntervalRampUpTime`, not explained by page or card) are ignored, a slight over-count. Every rocket
  that falls while the target stands in the area hits it (A138); the target stays the ground-stay time (A134)." The row cites
  A138 now; the ramp part needs its own id.

## Data observations
- `AttackSpeedMult` (Mini Turret) has unit `unknown`; it behaves as a percent of the base fire rate (100 base, +25 at T3).
- `GrenadesPerSecond` (Heavy Barrage) is rockets per second (card label), as its unit `per_second` says.
- `IntervalRampUpStart` (0.35) has unit `unknown`; with `IntervalRampUpTime` 0.3 s it looks like a starting interval and a
  ramp time, but nothing documents it.
- Vexing Bolt's `AbilityCharges` is 1: bonus-charge items (Extra Charge, Rapid Recharge) give it a second cast.
- Borrowed Decree's T3 `CurrentHealthDamagePercentage` has no base prop (delta only), hence no card type.

## Open questions
1. **Lethal Venom shape.** Accept a straight line between 100% and 30% health (the card's "increased by missing health" plus
   two end points) as an assumption, so `healthScaling` can be used? Until then it stays at the full-health value.
2. **Itani Lo Sahn `lte` vs `lt`** at exactly 50% (I used `lte`). Other batches' low-health conditions (Close The Deal,
   Assassinate) should use the same.
3. **Heavy Barrage channel.** In the game McGinnis may not be able to shoot while the barrage runs; neither card nor page
   says so, so it is not a channel. If a source is found, it should become `channel: true` (M49).
