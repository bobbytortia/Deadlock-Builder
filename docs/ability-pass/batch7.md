# Ability pass, batch 7: mis-modelled `auto` abilities (R9)

The eleven rows of "Auto abilities of the same heroes whose single-hit model is clearly wrong" in
docs/ability-effects.md. R9: fix only where today's engine can express the fix. Three are curated; eight keep their
automatic row. Pages were read from the ingest cache (`scripts/show-ability-page.ts <key> --props`), revids as in
data/ability-pages.json.

| ability | hero | decision |
|---|---|---|
| Pulse Grenade | Paradox | curated: zone `pulse` |
| Nox Nostra | Mina | auto row kept (understates) |
| Jar of Dead | Graves | auto row kept (understates) |
| Baba's Brew | Baba | curated: burn DoT behind a toggle, default on |
| Radiant Daggers | Celeste | auto row kept (amp needs AE5) |
| Rake | Mina | auto row kept (missing-health part needs AE10/AE8) |
| Crow Familiar | Vindicta | curated: impact hit plus a compounding current-health bleed |
| Consecrating Grenade | Venator | auto row kept (weapon scales need AE2) |
| Grapple Arm | Bebop | auto row kept, reads 0 (melee scale needs AE2) |
| Rule, Ratannia! | Rat King | auto row kept (weapon scale needs AE2) |
| Splatter | Viscous | auto row kept (bounce percentages need AE7) |

## Curated

### Pulse Grenade (`citadel_ability_chrono_pulse_grenade`, Paradox rev 244420)

- **Was:** one `PulseDamage` hit per cast.
- **Now:** a `pulse` profile: `PulseDamage` every `PulseInterval` for `AbilityDuration`, `zone: true`, `approximate: true`.
  At base that is 3.2 ÷ 0.8 = 4 pulses, and with T3 (+1.6 s) 6 pulses. This matches the page's duration note, which
  counts 4 at base. With the default 1.5 s in the area (M42) a cast counts 2 pulses.
- **Zone:** the grenade stops where it lands, or in mid-air where it first touches an enemy, and pulses there. The target
  can walk out of it, so it is a ground area under R7.
- **Not counted:** each pulse stacks a damage amp for Paradox on the target (`DamageAmplificationPerStack` per pulse for
  `DebuffDuration`; T3 +4 per stack). This needs AE5.
- **Known understatement:** the page says any ability-duration bonus at all adds one pulse, so the first pulse lands on
  contact and another lands on each later interval while the duration is still running. The engine counts
  floor(duration ÷ interval), so a duration bonus adds a pulse only once it reaches a whole interval. Left as is (A5).
- **Proposed assumption:** "Pulse Grenade's pulses are a ground area: the target takes the pulses that land while it
  stays inside (M42), counted as floor(duration ÷ interval) at most. The page's extra pulse from any small duration bonus
  is not counted."

### Baba's Brew (`ability_baba_hexing_brew`, Baba rev 245406)

- **Was:** the burn DoT (`DamagePerSecond` for `BurnDuration`) counted on every cast.
- **Now:** the same continuous DoT, gated by the toggle `ability.ability_baba_hexing_brew.burn_brew` ("Brew thrown while
  it is on the burn"), default on. `approximate: true`.
- **Why a toggle:** the brew cycles in a random order between a barrier, a silence and a burn, a new effect each
  `BarrierWindow`/`SilenceWindow`/`FireWindow` (1.6 s). Only the burn deals damage. The page says Baba can pause and
  resume the brewing (and lock the recipe), so a player who wants damage can hold it on the burn. That is why the
  default is on. Turning it off covers the casts used for the barrier or the silence.
- **Not a zone:** the throw applies its effect in an area once. The burn, like the silence and the barrier, then lasts its
  own duration on whoever was hit. It is a debuff, not a puddle.
- **Tick rate:** none in the props or on the page, so it stays continuous (as the auto row).
- **Not counted:** the burn's spirit-resist reduction (`SpiritResistReduction`, −15%, ×1.3333 at T3). This needs AE5.
- **Data note:** the T3 upgrade multiplies `DamagePerSecond` by 1.3333 (a `multiply` delta). The engine applies it
  (24.67 DPS at 50 spirit power and T3). Nothing else is changed.
- **Proposed assumption:** "Baba's Brew is counted as the burn brew (toggle, default on), because Baba can hold the
  cycle on the burn. With the toggle off the ability deals no damage. The burn is a debuff applied by the throw, not a
  ground area."

### Crow Familiar (`citadel_ability_hornet_sting`, Vindicta rev 244428)

- **Was:** the impact hit only.
- **Now:**
  - The impact row as before (`ImpactDamage`, one hit).
  - A `percent_health` bleed: `DotHealthPercent` of **current** health every `TickRate` for `DebuffDuration`,
    `compounding: true` (M25), `approximate: true`.
  - At base that is 2.2% × 5 ticks; T2 adds +0.5% and T3 adds +2 s.
- **Units:** the card labels `DotHealthPercent` "Bleed Damage", and the description says the bleed is based on current
  health. `TickRate` is 1 s and no upgrade changes it, so the per-tick % and the per-second % the profile takes are the
  same number. If `TickRate` ever changes, this profile must be revisited.
- **Compounding:** I read "current health" as the health left at each tick, as Decay does (M25). The page does not state
  the formula. Compounding is the smaller of the two readings: 263.2 against 275 at base on 2500 health.
- **Base:** the bleed starts from the target's health before the impact hit, so it overstates by about 2.2% × 5 of the
  impact (A28 already says the base is the health when the DoT starts).
- **Not counted:** the bullet- and spirit-resist reductions (`BulletResistReduction`, `TechArmorDamageReduction`; T3
  −8% more each). These need AE5.
- **Proposed assumption:** "Crow Familiar's bleed takes `DotHealthPercent` of the target's current health once per
  `TickRate` (1 s), each tick from the health left (compounding, M25). Its base is the health before the impact hit."

## Left as is

### Nox Nostra (`ability_vampirebat_batswarm`, Mina rev 245411)

- **Today:** one hit of `Damage` (4.6 + 0.094 × spirit power).
- **Why it is wrong:** the ultimate releases `BatCount` (75) bats at `BatPerSecond` (30), and each bat is a hit. Love Bites
  adds more bats permanently (`BonusBatsPerProc`, up to `BonusBatsMax`). T3 adds `CurrentHealthPercent` 0.5% on hit.
- **Why it is left:** neither the props nor the page say how many bats reach one target. `MaxBatTargets` is 2 and
  `MaxLockonStacks` is 1, so the bats spread over up to 12 targets. Any count would be a guess. The single hit
  understates, so it does not inflate results.
- **Waits for:** a ruling on the bats per target (with the other count questions), then an `instant` with `hits`; the T3
  current-health part needs AE10.

### Jar of Dead (`ability_necro_hauntingskull`, Graves rev 245407)

- **Today:** one hit of `Damage` (16 + 0.25 × spirit power).
- **Why it is wrong:** `SkullCount` Deadheads (4; T3 +2) attack repeatedly for `SkullLifetime` (10 s; T3 +4 s). Charges
  (`AbilityCharges` 4) are refilled by deaths nearby, not by a cooldown.
- **Why it is left:** the page gives no attack rate. `TickRate` 0.2 and the `TargetSearchDelay*` props describe target
  searching, not the bite interval. Charges are AE6. The single hit understates.
- **Waits for:** an attack rate (page or data), then a `pulse` per Deadhead, plus AE6.

### Radiant Daggers (`ability_unicorn_luminousstrike`, Celeste rev 246748)

- **Today:** one `ImpactDamage` hit per cast. That is right for the explosion.
- **Not counted:** the stacking spirit amp on Celeste each time it hits a hero (`MagicIncreasePerStack`, up to
  `BuffMaxStacks`, for `BuffDuration`; T3 +5 per stack and `FireRatePerStack`) needs AE5. The T1 +2 charges need AE6.

### Rake (`ability_vampirebat_steallife`, Mina rev 245411)

- **Today:** one `Damage` hit. That is right for the base slash.
- **Not counted:** the `MissingHealthDamagePercentage` part (6%; T3 +7) needs AE10/AE8. At the default target, at full
  health, this part is 0 anyway, so the row is right there.

### Consecrating Grenade (`ability_priest_flashbang`, Venator rev 246620)

- **Today:** `Damage` reads 35 because its `weapon_damage_increase` scale (coef 1) is not resolved. The real hit is
  larger, so the row understates.
- **The burn:** the description says burning targets deal damage to enemies around them, so a single target likely takes
  none of it. `DPS` also carries a `weapon_damage` scale.
- **Waits for:** AE2, plus a ruling on whether the burn ever hits the single target.

### Grapple Arm (`citadel_ability_hook`, Bebop rev 247426)

- **Today:** `Damage` is 0 + 0.7 × melee, so the row reads 0 until AE2 resolves the `melee` scale (AP1). Leaving 0 is
  acceptable: it inflates nothing.
- **Not counted:** the T1 +20% weapon damage against the target for 6 s (`BulletAmp`, `BulletAmpDuration`) needs AE5.

### Rule, Ratannia! (`ability_ratking_standard_bearer`, Rat King rev 247406)

- **Today:** `Damage` reads 200 (T3 +150) without its 1.2 `weapon_damage_increase` scale. This understates.
- **The slam:** it hits only enemies in Rat King's line of sight when the flag lands, once per cast. The single-hit shape
  is right; only the scale is missing.
- **Waits for:** AE2.

### Splatter (`viscous_goo_grenade`, Viscous rev 244430)

- **Today:** one `Damage` hit.
- **What the page says:** the ball can hit once per bounce, and later hits deal `SecondHitDamagePercentage`,
  `ThirdHitDamagePercentage` and `FourthHitDamagePercentage` of the damage. These are stored as fractions (0.5, 0.38,
  0.26) under the unit `percent`, which is a data observation for R10. There are `MaxBounces` bounces (2; T3 +1).
- **Why it is left:** each bounce needs a product of `Damage` and a percentage (AE7). Whether every bounce lands on the
  same target needs AP3 or a ruling. The single hit understates.

## Rulings I needed and did not have

- **Nox Nostra:** bats per target. Same open question as the other count questions.
- **Crow Familiar:** whether the bleed compounds. I chose compounding, the lower reading, by analogy with Decay. The
  page does not say.
- **Baba's Brew:** the default for the toggle. The brief asked for on, and the pause/lock mechanic supports it.
