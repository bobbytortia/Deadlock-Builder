# Ability pass, batch 2: Seven, Lady Geist, McGinnis, Sinclair, Vyper, Shiv

Curations: `packages/ingest/src/curation/abilities/batch2.ts`. Tests: `packages/ingest/test/curation/abilities-batch2.test.ts`.
Page revids: Seven 246824, Lady_Geist 245403, McGinnis 244415, Sinclair 246829, Vyper 244464, Shiv 244423.

All rows are spirit damage, no falloff, no crit, additive amps apply. Ticked DoTs cite A5 (tick rounding). The proposed
shared assumptions AP1–AP6 are named in comments and modelNotes; integration gives them their A numbers (R11). Every
curated profile here is `approximate: true` because each ability leaves some part out.

| key | status | profiles | not counted |
|---|---|---|---|
| citadel_ability_lightning_ball | curated (partial) | `ball` dot, zone | T1 charge (AE6) |
| ability_power_surge | unmodelled | none | timed bullet proc (AE4), T3 resist cut (AE5) |
| citadel_ability_storm_cloud | curated (partial) | `cloud` dot | lightning strike (R5) |
| ability_life_drain | curated (partial) | `drain` dot | T3 charges (AE6) |
| ability_blood_shards | curated (partial) | `shards` instant × shards | Malice amp stacks (AE5) |
| citadel_ability_shieldedsentry | curated (partial) | `turret` dot, continuous, zone | T2 charges (AE6), T3 fire rate (AE7), falloff |
| citadel_ability_rocket_barrage | unmodelled | none | rockets (AE7) |
| ability_magician_magicbolt | curated (partial) | `bolt` instant (minimum) | travel growth (R5), assistant copy (AE7) |
| ability_viper_debuffdagger | curated (partial) | `dagger` instant | charges (AE6), stack damage (AE6, AE7), T2 shred (AE5) |
| ability_viper_venom | curated (partial) | `venom` instant (full-health value) | missing-health growth (AE8), T3 build-up (AE8, AE9) |
| ability_viper_petrifybola | curated (partial) | `explosion` instant | PetrifyDamage (R5, open question) |
| citadel_ability_shiv_dagger | curated (partial) | `bleed` dot | extra stacks from charges (AE6), rage % (R5) |

## Gate rulings applied

- **Stationary summons are zones (amends R7; review of batch 2).** A stationary summon that damages targets inside its
  range, such as McGinnis's Mini Turret, counts as an area the target can walk out of. Its damage row gets `zone: true`,
  and M42's time in ground effects (`combat.groundStaySeconds`, default 1.5 s) limits each use. The reason: the target can
  leave the turret's range, the turret retargets, and it can be destroyed, so counting the full lifetime per use is too
  generous.

## Per ability

### Lightning Ball (Seven, slot 1)
- **Counted:** a spirit DoT of `DPS` per second over `MaxLifetime`, ticking every `TickRate`. The page says each tick deals
  that fraction of the listed figure, which confirms `DPS` is per second.
- **Zone:** `zone: true`. The ball is a slow-moving area that slows further when it touches enemies; the target can step
  out of it, so it is treated as a ground area (M42), as the classification table proposed. It does not travel with the
  target, so R7's "moving effect" exclusion does not apply in my reading. Flag for review if the gate reads R7 otherwise.
- **Left out:** the T1 extra charge (AE6, R8). T2's slow is utility.
- **Assumptions:** A5; A134 (ground stay).

### Power Surge (Seven, slot 3): unmodelled
- The damage is a shock added to each shot for `AbilityDuration` after the cast. That is a bullet proc in a timed window
  (AE4, Stage 3). R2 lists the shapes curated now, and a proc window is not one of them, so the whole ability stays R3.
- Also waiting: the T3 spirit-resist reduction (AE5). The bounce shocks hit other targets only (A121).
- AE4 notes a no-engine fallback (an `on_hit_proc` behind a default-on toggle) that overstates the fight total; I did not
  use it, as R1 puts AE4 in Stage 3.
- **Data oddity:** `BonusPerChain` has unit `unknown`; it is flat damage (the page shows it with a spirit scale).

### Storm Cloud (Seven, slot 4)
- **Counted:** a channelled spirit DoT (R6) of `DPS` per second over `AbilityChannelTime`, ticking every
  `DamageInterval`. The page confirms each tick deals that fraction of the per-second figure.
- **Not a zone:** the cloud is centred on Seven while he channels (an aura on the caster, R7). The target stays in it and
  in line of sight for the full channel (AP4, AP5).
- **Left out:** `LightningStrikeDamage`. The data does have `LightningStrikes` = 1 (unit unknown) and
  `LightningStrikeDelay` 0.25 s, and the strike has its own `LightningStrikeRadius`. But nothing states when in the
  channel the strike falls or where it lands, so whether it hits the target is unknown and it is not counted (R5).
- **Data oddity:** 7 s ÷ 0.3 s is not a whole number, so A5 gives 23 ticks (6.9 s of damage) at base and 46 at T2 (14 s).

### Life Drain (Lady Geist, slot 2)
- **Counted:** a spirit DoT of `LifeDrainPerSecond` per second over `AbilityDuration`, ticking every `TickRate`. It is a
  tether, not a ground area.
- **Assumption (AP5), not page-stated:** the target stays in line of sight and within range for the whole duration. The
  card drains only while both hold. The page says only that the tether stays attached outside them, not that it keeps
  draining.
- **Left out:** the T3 charges (AE6, R8). T3's spirit-scale increase is counted: the engine adds the delta's 0.45 scale
  (the test checks this at T3).
- **Data oddity:** the T3 text says "+2 charges" while the delta is `AbilityCharges` +3 on an ability with no base
  `AbilityCharges` prop. This matters only once AE6 lands.

### Malice (Lady Geist, slot 3)
- **Counted:** `NumBloodShards` spirit hits of `HealthToDamage` each. All shards land on the one target (AP3, close range).
- **Left out:** each shard's Malice stack, which amplifies Geist's damage on the target (`VulnerabilityPerStack`% per
  stack, up to `MaxStacks`, for `DebuffDuration`). That needs an ability modifier with stacks (AE5). The health cost and
  the slow are out of scope.
- **AP3 is weaker at T2:** T2 raises the shard count from 3 to 7 and widens the spread from 6° to 28°
  (`SpreadAngleDegrees` +22). So the assumption that every shard hits one target holds less well at T2 than at base.
- **Data oddity:** `NumBloodShards` and `VulnerabilityPerStack` have unit `unknown` (a count and a percent). At T2 there
  are 7 shards but at most 5 stacks; this matters only for AE5.

### Mini Turret (McGinnis, slot 1)
- **Counted:** one turret per cooldown shoots the target at `TurretDPS` per second (the card calls the figure DPS). The
  DoT is continuous (`tickInterval: null`) because the page does not say what `TickRate` is, and the turret's shots may
  not follow it. By the gate ruling above, the row is a zone (M42). Each use counts `TurretDPS` × min(`TurretLifetime`,
  stay): 99 at 100 spirit power with the default 1.5 s stay, and 1980 at the 30 s maximum stay (the stay setting cannot
  reach the 35 s lifetime).
- **Left out:** the T2 charges (AE6); the T3 +25% turret fire rate (`AttackSpeedMult` 100 → 125, a percent on the DPS,
  AE7); the falloff between `TurretAttackFalloffStart` and `TurretAttackFalloffEnd`. That falloff is measured from the
  turret, not from McGinnis, so the hero falloff flag would be wrong. The target is assumed within 20 m of the turret.
- **Proposed assumption:** "A Mini Turret damages the enemy hero continuously while the target stays in its range (the
  ground stay, A134), from within its full-damage range (20 m)." (new, A136+)

### Heavy Barrage (McGinnis, slot 4): unmodelled
- Rockets fall at `GrenadesPerSecond` per second for `AbilityDuration`, each `DamagePerRocket`, on a chosen spot. A pulse
  needs the interval 1 ÷ `GrenadesPerSecond`, and an instant needs the count `GrenadesPerSecond` × `AbilityDuration`.
  Both are products (AE7). The page states neither, so writing the literal 1/6 s would be a derived number, not a stated
  one.
- When AE7 lands: a `pulse` with `zone: true` (M42) and interval 1 ÷ `GrenadesPerSecond`.
- **Data oddity:** `IntervalRampUpStart` 0.35 (unit unknown) and `IntervalRampUpTime` 0.3 s suggest the rocket rate
  ramps up at the start. Neither page nor card explains them. `MaxSpread` 5 and `ExplosionRadius` 4.5 m also mean not
  every rocket need hit a target standing at the aim point (AP3 would say they all do).

### Vexing Bolt (Sinclair, slot 1)
- **Counted:** one bolt at `MinDamage`, the damage on contact with no travel time. This is the floor of the min-to-max
  range.
- **Left out:** the growth to `MaxDamage` over `MaxDamageTime` of flight. Choosing a flight time is the same open
  question as Flow State's, which has no ruling, and a profile cannot be switched off by a toggle (no negated
  conditions), so a "max" option would add to the minimum, not replace it. As a result T3's +126 `MaxDamage` changes
  nothing yet. Also left out: the Spectral Assistant's copy at `CloneDamagePercentage`% (AE7), and T1's fire-rate slow
  (lane only).
- **Ruling needed:** a flight-time assumption (shared with Flow State), or AE7/AE8-style interpolation on a travel-time
  input.

### Screwjab Dagger (Vyper, slot 1)
- **Counted:** one dagger of `Damage` per cooldown (the auto row, re-added).
- **Left out:** the charges (AE6, R8); the extra `DamagePerStack` per stack that later daggers on the same target add, up
  to `MaxStacks` (AE6 for several daggers per cycle, AE7 for stacks × per-stack); the T2 bullet-resist reduction (AE5).
- A `stacks` condition (value × stacks) could express "this dagger hits a target with n stacks". I did not use it, because
  the page does not say whether `MaxStacks` caps the stack count or the bonus count. Picking one would be a guess.

### Lethal Venom (Vyper, slot 2)
- **Counted:** one venom hit at `VenomMinDamage`. That is its value at `VenomMinDamageHealthPercentage` (100%) target
  health, which matches the engine's default full-health target.
- **Left out:** the rise to `VenomMaxDamage` at `VenomMaxDamageHealthPercentage` (30%) health (AE8), so T1's +31.5 max
  damage changes nothing yet. Also left out: T3's bullet build-up (`BuildUpPerShot` 4.5% per bullet with falloff, per the
  page), which triggers further venom; the `build_up` kind exists, but the venom it fires needs AE8 too. T2's anti-heal is
  out of scope; its cooldown cut counts.
- **Proposed mechanics text (for AE8, later):** linear interpolation between the two health points, per the card's "increased
  by missing health".
- **Data oddity:** both `VenomBuildupPerShot` (base, 1, unit unknown) and `BuildUpPerShot` (the T3 delta, 4.5) exist. The
  page quotes the T3 delta.

### Petrifying Bola (Vyper, slot 4)
- **Counted:** the explosion's `Damage` (the auto row, re-added).
- **Left out:** `PetrifyDamage` on a direct hit. The open question from the classification table still stands: is it
  added to `Damage` or does it replace it? And does the petrify block (`PetrifyDamageBreakThreshold`) absorb other damage
  in the combo? The card's wording suggests a direct hit deals extra damage on top of the explosion, with the petrify taking the place
  of the slow. But the gate did not rule, so per R5 it is not counted.
- **Ruling needed:** if the gate accepts "added", this becomes a second `instant` (`PetrifyDamage`) behind a toggle
  "Direct hit", default off (an aim outcome, AP2), from tier 0 (T1 +49.5).

### Serrated Knives (Shiv, slot 1)
- **Counted:** one knife per cooldown gives one bleed stack: `BleedDPSPerStack` per second, ticking every `BleedTickRate`
  (1 s) for `BleedDuration`. The page says it ticks once per second for the listed per-stack DPS.
- **Replaced:** the auto row read `ImpactDamage`, which is 0 with a 0 scale. It is dropped.
- **Data oddity:** `BleedDPSPerStack` has unit `flat` in the dataset, but the page (and its card label "Bleed DPS Per
  Knife") makes it a per-second figure. The row reads it as per second.
- **Left out:** extra stacks from the other charges (AE6, R8). `FullRageCurrentHealthDamagePct` is also out, because
  neither page nor card says when it applies (R5; the classification table proposed the same). Once ruled, it is AE10 or
  a `percent_health` of current.

## Proposed assumption text
- AP3 (every shard hits): Malice.
- AP4 and AP5 (full channel, target stays inside): Storm Cloud; AP5 (tether): Life Drain.
- New (Mini Turret): see above.
- New, if the gate wants a stated floor convention: "Where damage grows with a quantity the calculator does not model
  (flight time, target missing health), the curated row counts the value at the low end (no travel, full health) until
  the engine can express the growth." This covers Vexing Bolt and Lethal Venom.

## Mechanics
No new mechanic. Every row uses existing `instant` and `dot` shapes. Lightning Ball and Mini Turret use M42 (the turret
by the gate ruling above).
