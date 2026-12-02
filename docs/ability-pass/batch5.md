# Ability pass, batch 5: Venator, Rat King, Deadman Danny, Paradox, Wraith

Curation: `packages/ingest/src/curation/abilities/batch5.ts`. Tests: `packages/ingest/test/curation/abilities-batch5.test.ts`.
Pages read from the ingest cache: Venator rev 246620, Rat_King rev 247406, Deadman_Danny rev 246578, Paradox rev 244420,
Wraith rev 244433.

Batch rule used throughout: a damage prop of the form `base + coef × weapon damage` (scale types `weapon_damage`,
`weapon_damage_increase`, `weapon_power`) is never curated as its flat base alone, since the engine skips those scales
today (A16) and the number would silently drop the larger part. Where the ability has a separate spirit prop, that prop is
curated with `approximate: true` and "Not counted: weapon-scaled part … (AE2)". Where it has none, the ability is
`unmodelled`.

## Summary

| key | name | status | rows | not counted |
|---|---|---|---|---|
| ability_priest_knockback | Gutshot | unmodelled | — | all (AE2; T3 reads Ira Domini, AE10) |
| ability_priest_weaponswap | Ira Domini | unmodelled | — | all (AE2; execute AE10) |
| ability_ratking_scrap_grenade | Scrap Grenade | unmodelled | — | all (AE2) |
| ability_ratking_ratnibble | Rat Swarm | unmodelled | — | all (R5 open question; AE7, AE6, AE5) |
| ability_deadpack_chargeblast | Strix Salvo | curated | `missile`, `marked` (toggle) | — |
| ability_deadpack_rocketeer | Chimera Mk1 | curated, approximate | `explosion` | ExplosionBulletDamage (AE2); T3 lockout cut |
| ability_deadpack_flamethrower | Jettison Fuel | curated, approximate | `backblast` | weapon DPS spray (AE2); shred and T2 fire rate (AE5) |
| ability_deadpack_ultimate | Close The Deal | curated, approximate | `impact` | fall damage (AE7); low-health bonus (AE7) |
| citadel_ability_chrono_time_wall | Time Wall | unmodelled (R4) | — | ally weapon buff (AE5), charges (AE6) |
| citadel_ability_chrono_kinetic_carbine | Kinetic Carbine | unmodelled | — | all (AE2) |
| citadel_ability_chrono_swap | Paradoxical Swap | curated, approximate | `swap` | T3 max-health hit (AE10) |
| citadel_ability_card_toss | Card Trick | unmodelled (R5) | — | all (AE6 and a card rate) |
| citadel_ability_wraith_rapidfire | Full Auto | unmodelled (R4) | — | proc window (AE4), fire rate (AE5) |

## Per ability

### Gutshot (Venator)
- Counted: nothing.
- Left out: both damage props are weapon damage with a `weapon_damage_increase` scale (`Damage` 60 + 0.7×, near-wall
  `BonusDamage` 30 + 0.8×). Neither has a spirit part. The old auto row counted the flat 60 alone; it is removed. The T3
  blessed heavy melee uses Ira Domini's `BonusDamage` and execute: another ability's props, and the execute needs AE10.
- For AE2: the wall bonus wants a toggle "target near a wall", default off (AP2); falloff on (shotgun blast).

### Ira Domini (Venator)
- Counted: nothing.
- Left out: stake `Damage` 120 + 1.5 × `weapon_damage_increase`; blessed `BonusDamage` (pure) 95 + 3.6 × boons + 1 ×
  `weapon_damage`; the execute (`ExecuteThreshold` % of max health when a hit takes the target below that %, page) needs
  AE10. The 95 + boons part of `BonusDamage` is the same prop as its weapon part, so it is not a part of its own.
- For AE2: `StakeCount` stakes all hit (AP3); `critBonusPct` const 30 (the page states 30% headshot crit, rev 246620);
  T3 `AllStakesBlessed` makes every stake carry `BonusDamage`.

### Scrap Grenade (Rat King)
- Counted: nothing.
- Left out: `DamagePerShrapnel` (60 + 0.6 × `weapon_damage_increase`) per detonation and the T3 `BigExplosionDamage`
  (275 + 1×), all bullet damage. The page says the grenade gets the range and health-conditional weapon-item bonuses
  (Long Range, Close Quarters, Opening Rounds, etc.), which also belong with AE2.
- Data oddity: `Detonations` is a count (dataset unit `unknown`); the base 3 rises to 4 at T3 while the T3 big
  detonation is a separate prop. Whether the "+1 detonation" is the big one or an extra small one is not said.

### Rat Swarm (Rat King)
- Counted: nothing (R5).
- Left out: the bites. `DamagePerBite` (8 + 0.08 SP, T3 +8) per bite every `BiteInterval` (1 s) per rat is clean, but the
  per-target count is not: neither page nor card gives how many rats latch onto one target (up to `MaxRats` 5; the card
  says more rats bite faster; `RatsAttached` 2 has no label) nor whether they stay for `AbilityDuration` (6 s) or the
  refreshed `DebuffDuration`. Even with a ruling it is a product of props (AE7), plus charges (AE6) and a per-bite
  bullet-resist cut (AE5).
- Open question for the gate (unchanged from the table): rats per target and attachment time.

### Strix Salvo (Deadman Danny)
- Counted: `missile`, one `Damage` hit per cast (spirit, 27 + 0.62 SP; T2 +30; T3 +0.322 SP); `marked`, one
  `CoatedDamage` hit per cast (spirit, 45 + 1.012 SP; T2 +45; T3 +0.322 SP) behind the toggle
  `ability.ability_deadpack_chargeblast.spend_mark` ("Charged shot spends the Strix Salvo mark", default on).
- Left out: the extra missiles (`MarksTotal` 3, T3 +2) as hits on the same target; the fading slow.
- Proposed assumption (B5-1): one missile reaches a single target per cast; the others land along the 21 m line for
  other targets. The page says a target that triggers several mines stacks their marks, so the single-target figure
  could be higher; this is the conservative reading. AP3 is set aside here because the mines are placed apart on the
  ground and each triggers on proximity, unlike a volley aimed at one target.
- Proposed assumption (AP2 applied): the charged shot that spends the mark is Danny's own action, so on by default.
- Data oddity: `MarksTotal` is the missile count (page: "fires MarksTotal rockets"), dataset unit `unknown`.

### Chimera Mk1 (Deadman Danny)
- Counted: `explosion`, one `ExplosionDamage` hit per cooldown (spirit, 70 + 1.5 SP). T3 adds +120 to the prop "on hero
  hit"; the row is a hero hit, so the delta applies as the data has it.
- Left out: `ExplosionBulletDamage` (70 + 1.4 × `weapon_damage_increase`, AE2); the T3 −50% lockout on a hero hit
  (`OverheatLockoutDurationReductionOnPlayerHitPercent`, a conditional cooldown cut; no AE covers it yet); self damage
  and the T2 heal.
- Proposed assumption: one overheat explosion per cooldown reaches the target (the explosion follows a flight that
  overheats; the cooldown starts after it).

### Jettison Fuel (Deadman Danny)
- Counted: `backblast`, one `ScorchDamage` hit per cast (spirit, 35 + 0.95 SP; T2 +60).
- Left out: the spray's weapon DPS (`DPS` 30 + 0.8 × `weapon_damage_increase` over `AbilityDuration`, ticking every
  `TickRate`; the page says it applies on-hit and build-up effects; AE2). The old auto row counted its flat 30 as a
  bullet DoT; it is removed. The `BulletResistReduction` shred and the T2 fire-rate buff on a backblast hit (AE5).
- Proposed assumption: the backblast fires once per cast and hits the target (the card: the spray builds up to it).

### Close The Deal (Deadman Danny)
- Counted: `impact`, one `Damage` hit per cast (spirit, 70 + 1 SP; T1 +90).
- Left out: the fall (`DamagePerMeter` 3 + 0.09 SP, T3 +8, times the metres fallen; the card calls it DPS while falling).
  The only height in the data is `MaxHeight` 43.18 m; it needs a product of two props (AE7) and a ruling that the fall is
  the full `MaxHeight`. I did not write it as `hits: MaxHeight`: the engine would count 43 hits for per-hit procs. The
  `BonusDamagePercent` (+55%) against targets below `LowHealthEnemyThresholdPct` (50%) needs a percent multiplier on the
  rows (AE7).
- Page notes: only the impact can kill; fall damage is non-lethal.

### Time Wall (Paradox)
- Counted: nothing (R4, buff-only).
- Left out: `FriendlyBulletDamageBonus` for bullets fired through the wall, `AbilityDuration`; T3 charges (AE6).
- Data oddity (already in the table): the dataset unit is `flat` but the T2 text "+35% Weapon Damage" makes it a
  percent. The page adds that only weapon-scaled abilities gain it, and a projectile is boosted by one wall at most.

### Kinetic Carbine (Paradox)
- Counted: nothing.
- Left out: `MaxBonusBulletDamage` 5 + 110 × `weapon_power` (T3 +40 coefficient), spirit damage sized by a full burst's
  weapon damage (page). The flat 5 is almost none of it. For AE2: full charge (AP4), `critBonusPct` = `HeadshotBonus`.

### Paradoxical Swap (Paradox)
- Counted: `swap`, one `SwapDamage` hit per cast (spirit, 150 + 1.1 SP), applied when the swap ends (page).
- Left out: the T3 `MaxHealthDamage` +10 (10% of max health, one-off, AE10). The profile is `approximate: true` for that
  reason; below T3 the row is exact. The T3 multi-swap only adds other targets.

### Card Trick (Wraith)
- Counted: nothing (gate ruling R5). The auto row counted a card every 0.6 s cooldown; it is removed.
- Left out: the cards. They are produced by landing weapon and melee hits (the page gives a charge per bodyshot,
  headshot, light and heavy melee, scaled by `CardResourceGenPctScale`), so the rate needs charges (AE6) and a model of
  hits per second feeding a resource.
- Data oddity: the table's "Missing props" note is out of date for this dataset. `CardResourcePerBulletHit` 4,
  `CardResourcePerBulletCrit` 6, `CardResourcePerLightMelee` 10, `CardResourcePerHeavyMelee` 25,
  `NonPlayerCardResourceScale` 0.35, `CardResourceGenPctScale` 68 (unit says seconds; it is a percent scale with a
  cooldown scale of −1) and `ResourcePerCard` 100 are all in `props`. The rate is therefore computable once the engine
  has a hit-fed resource; the ruling still stands because that model does not exist.

### Full Auto (Wraith)
- Counted: nothing (R4).
- Left out: `MagicDamagePerBullet` (2 + 0.045 SP, T3 +0.03 SP) on each bullet for `AbilityDuration` after a cast, which
  needs a timed proc window (AE4); `BonusFireRate` (AE5); T3 unlimited ammo.

## Proposed assumption text

- **B5-1 (Strix Salvo).** One Strix Salvo missile explodes on a single target per cast, and the charged shot spends that
  one mark. The page lets one target set off several mines and stack their marks, but the mines lie apart along a line
  and trigger on proximity; one is the conservative count.
- **B5-2 (one-off spirit parts next to weapon-scaled ones).** Where an ability has both a spirit damage prop and a
  weapon-scaled prop (Chimera Mk1, Jettison Fuel), only the spirit prop is counted until AE2; the weapon-scaled prop is not
  counted as its flat base.
- AP2 is reused for the Strix Salvo mark toggle (default on, Danny's own action).

## Proposed mechanics text

None new: every curated row is an existing `instant` spirit hit, and the one condition is an existing toggle.
