# Ability effects: classification of the 72 unmodelled abilities

Status: **draft for the architect gate (Task 2 of [the plan](plans/2026-12-02-ability-pass.md)).** Written 2026-12-02.
Spec: [specs/ability-pass.md](specs/ability-pass.md). Template: [item-effects.md](item-effects.md).

## How this table was made

- **Pages.** deadlock.wiki has no standalone ability pages. Each ability title is either a redirect into its hero's page
  (`#REDIRECT [[Seven#Lightning Ball]]`, 107 of the 121 fetched) or doesn't exist (14). The hero page documents each
  ability in a `{{AbilitySection | hero_name = … | ability_num = N | notes = … }}` block, where N is the slot. So the
  index `data/ability-pages.json` (fetched 2026-12-02) points every ability at its hero page and revid, with
  `section` (the ability name) and `abilityNum` (the slot). The text was read from the ingest cache with
  `packages/ingest/scripts/show-ability-page.ts <ability_key> --props`.
- **Values, card text and upgrade text** come from `data/dataset.json` (Data:AbilityData and Data:AbilityCards). The
  hero page's AbilitySection holds only notes: tick rates, units, what a prop means, interactions. The card itself is
  rendered from the Data pages.
- **Rule used** (as the item pass): the page decides *how* an effect works, the data decides the *values*. Where
  neither settles a detail, the row proposes an assumption. A row is `escalate` when the page and the data disagree,
  when a number the model needs is in neither, or when the meaning is open. Effects with clear semantics that the
  engine can't express get an engine need (AE1–AE10, at the end) instead.
- **Scope:** only the build owner's own damage and the stats that feed it. Healing, barriers, resists, slows, stuns,
  movement and ally buffs are left out of "props used". Enemy debuffs that raise your damage (shred, amp) are in;
  enemy-output cuts (their weapon damage, fire rate) are noted, as they matter only to lane mode.
- **Units checked against the page** where the page says: Lightning Ball and Storm Cloud tick every `TickRate` /
  `DamageInterval` for that fraction of the listed figure, so `DPS` is per second. Serrated Knives' bleed ticks once per
  second for the listed DPS. Hyper Beam damages every `Interval`. Elsewhere, a `per_second` prop is read as per second
  and a `flat` damage prop as per hit, per the card label.

### Pattern vocabulary: two proposed additions

The brief's list has no label for two common shapes, so these rows use two extra ones. Both are flagged for the gate:
- **`on_hit_proc`:** spirit damage added to each bullet for a window (Power Surge, Flight, Full Auto) or always (Love
  Bites). The engine already has the `on_hit_proc` profile kind.
- **`enemy_debuff`:** a debuff the ability puts on the target that raises your damage (resist shred, damage amp), or an
  enemy-output cut (lane mode only). It is an ability `modifier`, which M40.1 forbade until Stage 3 (AE5; M56).

`build_up` (Love Bites) is also used: it is an existing profile kind from the item pass.

### Proposed shared assumptions (AP1–AP6, referenced in the rows)

| Id | Proposed text |
|---|---|
| AP1 | The `melee` scale type is the hero's light melee damage and `heavy_melee` is heavy melee damage. The Drifter, Billy and Viscous pages size the T3 swap from `melee` to `heavy_melee` by "heavy melee is about 2.3× light melee", which only holds with this reading. |
| AP2 | A self buff you trigger by casting (fire rate, weapon damage, spirit power for a few seconds) is on by default; one that needs an enemy action, a positioning choice or your death is off. Same rule as the item pass's PA4. |
| AP3 | Every hit of a multi-hit ability lands on the single target unless the page says a target is hit once (Rain of Arrows' multishot, Bebop's landing damage). |
| AP4 | A channel or charge-up runs to completion at full charge (Power Slash 1.4 s, Feed The Birds 8 bread ticks, Kinetic Carbine `MaxChargeDuration`, Still Life `AbilityChannelTime`). |
| AP5 | A target stays in an area the ability keeps on it (a channel centred on the caster, a tether) for the whole duration. Ground areas the target can walk out of are `zone: true` and use M42 instead. |
| AP6 | Permanent per-kill or per-pickup stacks (Bloodscent, Assassinate, Guided Owl, Still Life, Leech Therapy, Mo & Krill Combo) default to 0 stacks. |

### Data observations (for the ingest owner; nothing here was changed)

- **Upgrade key mismatch:** Aura of Suffering T2 adds to `MinDps`, but the base prop is `MinDPS`, so the T2 "+6 Min
  DPS" never reaches the prop the engine reads.
- **`multiply` deltas that read like additions** (corrected in Stage 2, Task 3b, ruling S8; see the "A6 note" in
  docs/mechanics.md): in Flawless Advance T3 and Puddle Punch T3 the `Multiply` sits only on the delta's Scale. The ingest
  now keeps those as additions whose scale multiplies the existing coefficient: Flawless Advance T3 adds +30 / +45 / +65 to
  `BaseDamage`, `MaxDamageBeforePerfect` and `PerfectDamage` with the spirit coefficient ×1.15 (the card's "+65 Perfect Damage
  with improved Spirit scaling"); Puddle Punch T3 adds −40 to `Damage` and multiplies its `melee` coefficient by 0, so
  `Damage` is 0 from T3 (the heavy-melee `DamageHeavyMelee` takes over) and no coefficient is negative (Viscous's bound is
  finite). Still open: Ground Strike T3 multiplies the per-meter props ×2.2 at entry level and its own 0.04 spirit scale is
  not appended, while the page gives a +0.03255 per meter scale (the stomp only is counted, so no row reads it).
- **Units:** Time Wall `FriendlyBulletDamageBonus` is a percent (its T2 text says "+35% Weapon Damage"), not flat.
  `MaxShots` (Living Ink, Slam Fire), `SkullCount` (Jar of Dead), `BatCount` and `BonusBatsPerProc` (Nox Nostra) are
  counts, not seconds. `MarksTotal`, `NumBloodShards`, `Detonations`, `MaxRats`, `MaxStabs` are counts (dataset says
  unknown). `TargetsPerTick` (Bullet Dance) is a count, not meters.
- **Card text placeholders:** Itani Lo Sahn T3 text is "IGNORED[]% Max Health Damage" while its delta is
  `BonusDamagePercent` +60.
- **Missing props:** the Card Trick page computes card generation from `CardResourcePerBulletHit`,
  `CardResourcePerBulletCrit`, `CardResourcePerLightMelee`, `CardResourcePerHeavyMelee` and `NonPlayerCardResourceScale`;
  none is in the dataset's `props`.

## Classification table

Columns:
- **Pattern** may hold several labels.
- **Props used** are keys on the ability in `data/dataset.json` (base props or an upgrade delta); "—" means none.
- **Tiers** says what T1–T3 change for damage (tiers that only touch utility are "utility").
- **Engine need** refers to AE1–AE10 below; "none" means the existing profile kinds and conditions express it.
- **Auto row:** what to do with the ability's current partial auto row (keep / replace / none).
- **Reason** is required for `escalate` (the question for the gate) and `no_damage`.

| key | name | hero | revid | pattern | props used | tiers | summary | engine need | assumptions needed | auto row | reason | batch |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ability_artist_homingbrush | Living Ink | Violet | 245413 | escalate, weapon_damage_ability, instant, charges, self_weapon_buff | BulletDamageMultiplier, MaxShots, Damage, AbilityCharges, AbilityCooldownBetweenCharge, BonusFireRatePerStack, MaxStacks, StackDuration | T1 utility (−4 s cooldown). T2: on Empower +10% fire rate per stack, 5 stacks, 10 s each. T3: +45 to `BulletDamageMultiplier`, +0.4 spirit scale on `Damage`. | Empower turns your next 3 shots into steerable bullets that hit harder (weapon damage, no headshots, no falloff) and splash spirit damage; 2 charges. | AE3, AE6, AE5 (T2) | Spirit splash once per empowered bullet (the card: "the bullets … splash"); all 3 hit (AP3). **Weapon buff (T2):** `fire_rate_pct` +`BonusFireRatePerStack` per stack, up to `MaxStacks`, each for `StackDuration` (10 s) after an Empower. The −20% `FireRateSlow` while empowered is left out. | replace (×1 → ×`MaxShots`) | **Question:** the page calls the extra bullet damage "a flat 1.2x multiplier on top of the weapon damage after all other bonuses". Is an empowered bullet 1.2× its weapon damage, or the weapon damage plus 1.2× (2.2×)? The card shows "Bullet Damage 120". | 6 |
| ability_artist_rollingprojectile | Flow State | Violet | 245413 | escalate, instant, ramping | MinDamage, MaxDamage, MaxDamageTime, OutgoingDamagePercent, DamageAmpBuildDuration, DamageAmpDuration | T1 utility. T2 utility (−6 s, flick range, trail time). T3: sliding builds a self damage amp up to +20% over 4 s, lasting 6 s. | A brush travels ahead leaving a slowing trail that damages enemies it passes, more the longer it has travelled (min to max over 2 s); recasting flicks it for spirit damage in a wider area. | AE5 (T3 self amp) | Travel time before contact (min or max damage); T3 amp on while sliding (AP2). | none | **Question:** does a target crossed by the trail and then caught by the flick take two hits, or is the flick the only hit? And which figure: `MinDamage` (0 s of travel), `MaxDamage` (≥ `MaxDamageTime`), or a toggle between them? | 6 |
| ability_artist_tether | Still Life | Violet | 245413 | channel, dot, instant | DPS, AbilityChannelTime, TickInterval, Damage | T1 utility (regen). T2 lane only (subjects deal −35%). T3 utility (−11 s, stun). | Lock on to a hero and deal spirit damage over time while you keep them in view; completing the sketch adds a spirit hit and a stun and drops a sketch that gives permanent stats. | none | AP4 (full channel); DoT ticks every `TickInterval` for `AbilityChannelTime`; sketch stats AP6. | keep (`Damage`), add the channel DoT | — | 6 |
| citadel_ability_bull_charge | Shoulder Charge | Abrams | 244399 | instant, self_weapon_buff | Damage, WeaponDamageBonus, WeaponPowerIncreaseDuration | T1/T2 utility. T3: on hero collide +1.5 weapon damage for 6 s, −18 s cooldown. | Charge forward dragging enemies; spirit damage on hit. | AE5 (T3) | **Weapon buff (T3):** `flat_weapon_damage` +`WeaponDamageBonus` per bullet (the page: applies to every pellet, 1.5 × 9 = 13.5 per spread shot, not to melee), for `WeaponPowerIncreaseDuration` (6 s); on when a hero was hit (AP2). | keep | — | 6 |
| ability_baba_bubbling_brew | Threadsap | Baba | 245406 | instant, on_hit_proc, charges, conditional_bonus | Damage, MagicDamagePerBullet, DebuffDuration, TechPowerGain, StolenSpiritEffectiveness, MaxStacks, AbilityCharges | T1 +8 `MagicDamagePerBullet`. T2 −12 s, +6 s `DebuffDuration`. T3 +1 charge (and a pull). | A thread bursts for flat spirit damage (no spirit scaling) and steals spirit; while Baba holds stolen spirit, each of her bullets adds spirit damage. | AE4, AE5, AE6 (T3) | Bullet proc for `DebuffDuration` after each cast (AE4; or a toggle, default on); stolen spirit = `TechPowerGain` × `StolenSpiritEffectiveness`% per hit, capped at `MaxStacks`, as self `spirit_power` (one hit per cast). | keep | — | 3 |
| ability_baba_bench_run | Granny Long Legs | Baba | 245406 | melee, instant | HeavyMeleeSpiritDamage, MeleeSpiritDamage, AbilityDuration | utility only (move speed, −7 s, resists). | While active, light melee becomes a kick and heavy melee a ground pound, each dealing spirit damage. | none | One heavy-melee ground pound per cast (no melee rate in the engine, as PA6). | none | — | 3 |
| ability_baba_ultimate_2 | Feed The Birds | Baba | 245406 | channel, ramping, instant | BarrageMaxDamage, AbilityChannelTime | T1/T2 utility. T3 +125 and +1.5 spirit scale on `BarrageMaxDamage`. | Channel to cover targets in bread; at the end pigeons hit for damage that grows with the bread count. The page tabulates the share per tick: 100% after 8 ticks. | none | AP4: full channel, 8 ticks, so 100% of `BarrageMaxDamage`. | none | — | 3 |
| citadel_ability_uppercut | Exploding Uppercut | Bebop | 247426 | melee, instant, self_weapon_buff, enemy_debuff | UppercutDamage, BuffBaseWeaponPct, UppercutBuffOnHit, BonusFireRate, ExplodeDebuffDuration | T1 −11 s. T2: on hero hit +30% weapon damage (and fast spin-up, double range) for 9 s. T3 utility. | A melee hit launches the target. The landing damage (`LandingDamage`) hits only *other* enemies near the landing (page), so it is out for one target. The target's fire rate is slowed (lane only). | AE2 (`melee`), AE5 | AP1: `UppercutDamage` = 0.01 + 1 × light melee. **Weapon buff (T2):** `weapon_damage_pct` +`BuffBaseWeaponPct` for `UppercutBuffOnHit` (9 s), on (AP2). | none | — | 4 |
| citadel_ability_bebop_laser_beam | Hyper Beam | Bebop | 247426 | channel, dot | DPS, AbilityChannelTime, Interval, BeamCloseDamagePercent | T1 −20 s. T2 +108 DPS. T3 utility (lifesteal). | A channelled beam that deals its DPS in `Interval` steps; damage within about 9 m of Bebop's arm is reduced to 75%. | none | AP5; target beyond the 9 m close zone (full DPS; the 9 m is page-only, so not modelled). | none | — | 4 |
| citadel_ability_chrono_time_wall | Time Wall | Paradox | 244420 | no_damage, self_weapon_buff, charges | FriendlyBulletDamageBonus, AbilityDuration, AbilityCharges | T1 +3.5 s. T2 +35% to the bonus (and silence). T3 +3 charges (text: "+2"). | A wall that freezes enemy projectiles; friendly bullets that pass through it gain weapon damage. | AE5, AE6 (T3) | **Weapon buff:** `weapon_damage_pct` +`FriendlyBulletDamageBonus` (a percent, see Data observations) on bullets through the wall, for `AbilityDuration`; a toggle "shooting through your Time Wall", default off (a positioning choice, AP2). | none | No damage of its own. | 5 |
| citadel_ability_chrono_kinetic_carbine | Kinetic Carbine | Paradox | 244420 | instant, weapon_damage_ability | MaxBonusBulletDamage, MaxChargeDuration, HeadshotBonus | T1 utility. T2 −12 s. T3 +40 `weapon_power` coefficient on `MaxBonusBulletDamage`. | A charged shot of spirit damage that scales with the weapon damage of a full burst (page), including boons and weapon-damage items; ignores evasion. | AE2 (`weapon_power`) | AP4: full charge, so `MaxBonusBulletDamage`. `HeadshotBonus` is the shot's crit bonus % (the schema's `critBonusPct` comment names Kinetic Carbine). | none | — | 5 |
| citadel_ability_chrono_swap | Paradoxical Swap | Paradox | 244420 | instant, percent_health | SwapDamage, MaxHealthDamage | T1 utility (barrier). T2 −30 s. T3 +10% max-health damage (and multi-swap). | A projectile swaps places with the target; the damage lands when the swap ends. | AE10 (T3) | — | none | — | 5 |
| ability_deadpack_chargeblast | Strix Salvo | Deadman Danny | 246578 | instant, multi_hit, conditional_bonus | Damage, MarksTotal, CoatedDamage | T1 −12 s. T2 +30 `Damage`, +45 `CoatedDamage`. T3 +2 missiles, +0.322 spirit scale on both. | A line of mines explodes for spirit damage and marks whoever they hit; a charged shot on a marked target spends a mark for bonus spirit damage and a slow. | none | One missile reaches the target per cast; one mark spent by a charged shot (toggle "spend the mark", default on, AP2). | keep, add `CoatedDamage` | — | 5 |
| ability_deadpack_rocketeer | Chimera Mk1 | Deadman Danny | 246578 | instant, weapon_damage_ability | ExplosionDamage, ExplosionBulletDamage | T1/T2 utility. T3 +120 `ExplosionDamage` on hero hit. | The jetpack's overheat dive ends in an explosion with a spirit part and a weapon-scaled part. | AE2 (`weapon_damage_increase`) | One explosion per cooldown hits the target; `ExplosionBulletDamage` is bullet damage (its key). | keep (spirit), add bullet row | — | 5 |
| ability_deadpack_flamethrower | Jettison Fuel | Deadman Danny | 246578 | dot, weapon_damage_ability, instant, enemy_debuff, self_weapon_buff | DPS, AbilityDuration, TickRate, ScorchDamage, BulletResistReduction, DebuffDuration, BonusFireRate, BuffDuration | T1 −8 s. T2 +60 `ScorchDamage`; on backblast hit +18% fire rate for 7 s. T3 −10 more bullet-resist shred. | Sprays fuel for weapon DPS (it procs on-hit and build-up items, per the page) and a bullet-resist shred, then ends in a spirit backblast. | AE2, AE5 | Target in the spray for `AbilityDuration`; backblast hits once. **Weapon buff (T2):** `fire_rate_pct` +`BonusFireRate` for `BuffDuration` (7 s), on (AP2). | replace (its weapon scale is not applied today; add `ScorchDamage`) | — | 5 |
| ability_deadpack_ultimate | Close The Deal | Deadman Danny | 246578 | instant, conditional_bonus | Damage, DamagePerMeter, MaxHeight, BonusDamagePercent, LowHealthEnemyThresholdPct | T1 +90 `Damage`. T2 −35 s. T3 +8 `DamagePerMeter`. | Grab a target, fly up and crash: spirit damage per meter fallen plus an impact; both deal more to targets below the health threshold. | AE7 (percent bonus on the rows, context on target health) | The fall is `MaxHeight` meters (data); the bonus applies to both parts. | keep (impact), add the fall row | — | 5 |
| ability_doorman_luggage_cart | Luggage Cart | The Doorman | 244438 | instant, conditional_bonus | CartDamage, WallImpactDamage | T1 +80 `CartDamage`. T2: +90 (+0.6 spirit) on wall impact. T3 utility (stun, −18 s). | A cart rolls out, hits and drags enemies; from T2, slamming them into a wall adds damage. | none | One cart hit per cast; wall impact a toggle, default off (positioning, AP2). | none | — | 1 |
| ability_doorman_hotel | Hotel Guest | The Doorman | 244438 | instant, conditional_bonus | Damage, LateCheckoutDamage | T1 −20 s. T2 +150 to both. T3 utility. | Sends the target to the hotel for spirit damage; failing to get out in time costs more. | none | Late checkout a toggle, default off (needs the enemy to fail, AP2). | keep, add late checkout | — | 1 |
| drifter_blood_blast | Rend | Drifter | 244405 | instant, melee, conditional_bonus | BonusDamage, Damage, DamageHeavyMelee, RangeForBonusDamage | T1 +40 `BonusDamage`. T2 −8 s. T3: the melee part becomes 55% of heavy melee (`Damage` ×0), plus a silence. | A cone swipe of spirit damage; within close range it adds melee damage (1.2 × light melee; T3 0.55 × heavy). | AE2 (`melee`, `heavy_melee`) | AP1; the melee part uses a `context` distance ≤ `RangeForBonusDamage` (existing). | replace (today it reads `Damage` = 0) | — | 4 |
| ability_drifter_hunger | Bloodscent | Drifter | 244405 | no_damage, enemy_debuff, conditional_bonus | AmpDamagePercent, LowHealthThreshold, WeaponDmgPerIsolationKill | T1/T2 utility. T3 +12 to the amp. | Passive: you deal amplified damage to heroes below the health threshold; isolated kills give permanent weapon damage. | AE5 | Amp in the additive pool (the card says "Amplified Damage"), gated by a `context` target health < `LowHealthThreshold`; kill stacks AP6. | none | No damage of its own. | 4 |
| citadel_ability_self_vacuum | Singularity | Dynamo | 244406 | channel, dot, percent_health | DPS, AbilityChannelTime, TickRate, DPSPercentHealth | T1 radius. T2 +0.75 s channel. T3 +6% max health per second (page: each 0.25 s tick deals 1.5% max health). | Channel a pull that stuns and deals spirit DPS; T3 adds max-health damage per tick. | none | AP5. | none | — | 1 |
| ability_familiar_attach | Tag Along | Rem | 247424 | no_damage, conditional_bonus | TechPowerPercent, BonusSpiritPower, HopOffEffecDuration | T1/T2 utility. T3: +15% and +35 spirit power while napping and for 10 s after. | Rem attaches to an ally for heals and regen. | AE5 (T3) | T3 buff on for `HopOffEffecDuration` after napping (AP2). | none | No damage; heals only. | 3 |
| ability_familiar_helpinghands | Lil Helpers | Rem | 247424 | escalate | Damage | utility only (helpers, resists). | Helpers collect crates, follow troopers (heal, damage, resists) or heroes (resist, speed). | none | — | replace (remove) | **Question:** neither page nor card says what the flat `Damage` 20 hits. The only hero damage on the page is 1 damage per helper when Rem dies. Rule it `no_damage` and drop the auto row (proposed)? | 3 |
| ability_familiar_ability01 | Naptime | Rem | 247424 | instant | AwakeDamage | T1/T2 utility. T3 −55 s. | Channel a gaze that slows; enemies fall asleep and take spirit damage when they wake. | none | One wake hit per cast. | none | — | 3 |
| ability_fencer_lunge | Flawless Advance | Apollo | 247416 | escalate, multi_hit | BaseDamage, MaxDamageBeforePerfect, PerfectDamage, MaxStabs | T1 utility. T2 −12 s. T3: see question. | Up to `MaxStabs` (3) lunging stabs; each deals more the longer you hold, most in the perfect window. | none (AE6-like recasts are `MaxStabs` hits) | Three perfect stabs (a toggle for perfect timing?). | replace (×1 `BaseDamage`) | **Question:** T3's deltas are `multiply` ×30, ×45, ×65 (spirit scales ×1.15), but the text says "+65 Perfect Damage". With A6 that makes `PerfectDamage` 65 × 65. Treat them as additions (+30/+45/+65 and +0.15 scale), or keep A6? | 3 |
| ability_fencer_ultimate | Itani Lo Sahn | Apollo | 247416 | escalate, instant, conditional_bonus | ImpactDamage, DelayedDamage, BonusDamagePercent, LowHealthEnemyThresholdPct | T1 range. T2 −35 s. T3: see question. | A long slash hits and time-slows targets; when the slow ends they take a large delayed hit, more against targets below half health. | AE7 | Both hits land; bonus via `context` target health < threshold. | keep (impact), add delayed | **Question:** T3's text is "IGNORED[]% Max Health Damage" but its delta is +60 `BonusDamagePercent`. Is T3 a bigger low-health bonus (data) or a max-health hit (text)? | 3 |
| citadel_ability_shieldedsentry | Mini Turret | McGinnis | 244415 | summon_or_turret, dot, charges | TurretDPS, TurretLifetime, TickRate, AbilityCharges, AttackSpeedMult | T1 +10 DPS (and range). T2 +2 charges. T3 +25% turret fire rate, +12 s lifetime. | Deploy a turret that shoots spirit damage until it expires; damage falls off from 20 m to 30 m. | AE6, AE7 (T3 rate) | The turret shoots the target for its whole lifetime (overlaps stack, M38). | none | — | 2 |
| citadel_ability_rocket_barrage | Heavy Barrage | McGinnis | 244415 | pulse, ground_zone, multi_hit | DamagePerRocket, GrenadesPerSecond, AbilityDuration | T1 utility. T2 −45 s, +6 s. T3 +15 and +0.16 spirit per rocket. | Rockets rain on a chosen spot for the duration, `GrenadesPerSecond` per second, each a spirit hit. | AE7 (interval = 1 ÷ `GrenadesPerSecond`) | Every rocket hits while the target is in the area; `zone: true` (M42). | none | — | 2 |
| ability_frank_painaura | Aura of Suffering | Victor | 244427 | escalate, dot, ramping, enemy_debuff | MinDPS, MaxDPS, TickRate, AbilityDuration, IncomingDamagePercent | T1 slow. T2 +6 min (see Data observations) and +34 max DPS. T3 +16% damage taken by enemies in the aura. | A toggled aura damages enemies (and Victor) every tick, climbing from a minimum to a maximum DPS. | AE5 (T3); ramp shape | — | replace (reads `Damage`) | **Question:** how long does the climb from `MinDPS` to `MaxDPS` take? Neither page nor card says; `AbilityDuration` (8 s, no duration scale) may be it. What is `Damage` (0 + 1.1 × SP), which the auto row counts? | 3 |
| ability_frank_revive | Shocking Reanimation | Victor | 244427 | escalate, instant, on_hit_proc, self_weapon_buff | Damage, BonusDamagePerBullet, BonusFireRate | T1: while on cooldown +15% fire rate and spirit damage per bullet. T2 utility. T3 +175 `Damage`, −95 s. | After lethal damage Victor revives and releases a stunning spirit blast. | AE5 (T1) | **Weapon buff (T1):** `fire_rate_pct` +`BonusFireRate` and a bullet proc of `BonusDamagePerBullet`, for as long as the ability is on cooldown after a revive (`AbilityCooldown`). | replace | **Question:** it only fires when Victor dies, yet the auto row counts it every cooldown from t = 0. Gate it on a toggle "Victor revived", default off? And T1's buff (on while the ability is on cooldown, which follows that death): default off too? | 3 |
| ability_life_drain | Life Drain | Lady Geist | 245403 | dot, charges | LifeDrainPerSecond, AbilityDuration, TickRate, AbilityCharges, AbilityCooldownBetweenCharge | T1 +13 DPS. T2 +2.5 s. T3: 3 charges (text "+2" over the base one), +0.45 spirit scale. | A tether drains spirit damage per second for its duration and heals Geist. | AE6 (T3) | AP5 (stays tethered: the page says the tether holds even out of sight). | none | — | 2 |
| ability_blood_shards | Malice | Lady Geist | 245403 | multi_hit, enemy_debuff | HealthToDamage, NumBloodShards, VulnerabilityPerStack, MaxStacks, DebuffDuration | T1 −3 s. T2 +25.2 damage, +4 shards. T3 +8% amp per stack. | Spend health to fire shards; each shard hits for spirit damage and adds a Malice stack that slows and amplifies Geist's damage on the target. | AE5 (amp from Geist only, per stack) | `HealthToDamage` per shard; all shards hit at close range (AP3); stacks capped at `MaxStacks`. | none | — | 2 |
| citadel_ability_lightning_ball | Lightning Ball | Seven | 246824 | dot, ground_zone, charges | DPS, MaxLifetime, TickRate, AbilityCharges | T1 +1 charge. T2 +1 s lifetime (and slow). T3 +58.5 DPS, radius. | A slow ball of lightning damages everything in its radius; the page: ticks every `TickRate`, each for that share of the listed per-second figure. | AE6 (T1) | `zone: true` (the target can walk out, M42). | none | — | 2 |
| ability_power_surge | Power Surge | Seven | 246824 | on_hit_proc, per_target_bounce, enemy_debuff | DamagePerChain, BonusPerChain, ChainCount, AbilityDuration, TechResistDebuff, DebuffDuration | T1 −18 s. T2 +8 and +0.23 spirit to both shocks. T3 +10 s, −15% spirit resist. | For the duration, each shot procs a spirit shock on the target (falloff applies, page) that bounces to others for more. | AE4, AE5 (T3) | One proc per shot as the engine counts shots (the card says "once per burst shot"); bounces excluded (A121). | none | — | 2 |
| citadel_ability_storm_cloud | Storm Cloud | Seven | 246824 | escalate, channel, dot | DPS, AbilityChannelTime, DamageInterval, LightningStrikeDamage | T1 utility. T2 +7 s channel, radius. T3 +65 DPS. | Channel an expanding cloud that damages enemies in line of sight every `DamageInterval` (per-second `DPS`, page). | none | AP5. | none | **Question (strike part only):** `LightningStrikeDamage` (75 + 0.5 SP) exists, but neither page nor card says when strikes fall or how many. Model the DoT and leave the strike out (proposed)? | 2 |
| ability_stacking_damage | Fixation | Haze | 244409 | self_weapon_buff, ramping, on_hit_proc | DamageBonusFixedPerStack, MaxStacks, HeadshotStacks, AbilityDuration, ProcDamage, ProcDamageStackCount | T1: every 20 stacks a 40 + 0.8 SP spirit hit (no falloff, page) and a slow. T2 +40 stacks, +5 s. T3 +0.11 per stack and a `weapon_damage_increase` scale. | Each bullet on a target adds a stack (3 on a headshot); each stack adds flat weapon damage against that target (falloff applies, page). | AE9, AE5, AE2 (T3) | **Weapon buff:** `flat_weapon_damage` +`DamageBonusFixedPerStack` per stack against the fixated target (bullets only, with falloff), up to `MaxStacks`; stacks last `AbilityDuration` (6 s, T2 11 s) after the last hit. Full stacks by default (as PA10), or the AE9 ramp from fire rate. | none | — | 6 |
| ability_bullet_flurry | Bullet Dance | Haze | 244409 | channel, weapon_damage_ability, self_weapon_buff | WeaponDamageBonus, BonusFireRate, AbilityDuration, MinRoundsPerSecond | T1 +7 bullet damage. T2 +10% fire rate. T3 utility (evasion, −65 s). | For the duration Haze auto-fires at nearby enemies with perfect accuracy, faster and with bonus bullet damage; it procs on-hit items (page). | AE3, AE5 | Every shot hits the target. **Weapon buff:** `fire_rate_pct` +`BonusFireRate` and `flat_weapon_damage` +`WeaponDamageBonus` for `AbilityDuration`. | none | — | 6 |
| citadel_ability_hornet_leap | Flight | Vindicta | 244428 | on_hit_proc | MagicDamagePerBullet, AbilityDuration | T1 ammo. T2 +10 s. T3 +10 and +0.1 SP per bullet. | While flying, each bullet adds spirit damage; the page says that bonus falls off like weapon damage. | AE4 | Proc window `AbilityDuration` (or a toggle, default on); `falloff: true`. | none | — | 6 |
| citadel_ability_hornet_snipe | Assassinate | Vindicta | 244428 | escalate, instant, charges, conditional_bonus | Damage, LowHealthEnemyDamageBonus, LowHealthEnemyThresholdPct, MinChargeDamagePercent, TimeToFullCharge, HeadshotBonus, AbilityCharges, WeaponDamageBonusPerKill | T1 −15 s. T2 +80 low-health bonus. T3 +4 weapon damage per kill. | A hitscan scoped shot (no falloff, page) at full damage after 1 s scoped, with extra damage below half health; kills give weapon damage stacks. | AE6, AE8 (if the bonus scales) | AP4 (fully scoped), AP6. | keep | **Question:** (a) bullet or spirit damage? Neither page nor card says (the auto row says spirit). (b) The bonus's label is "Max Bonus Damage": flat below 50%, or scaling with missing health? (c) Is `HeadshotBonus` 20 a crit % for this shot? | 6 |
| ability_burrow | Burrow | Mo & Krill | 245412 | dot | DPS, SpinDuration, TickRate | T1 +45 DPS. T2 +4 s burrow, radius. T3 −20 s. | Burrow for speed and resists; jumping out spins for spirit DPS around you. | none | AP5 for `SpinDuration`. | none | — | 1 |
| ability_ult_combo | Combo | Mo & Krill | 245412 | channel, dot | DPS, AbilityChannelTime | T1 utility (lifesteal). T2 −30 s. T3 +0.7 s, +35 and +0.36 SP DPS. | Hold and stun the target, dealing spirit DPS for the channel; kills give permanent health. | none | AP4; continuous (no tick prop: `tickInterval: null`). | none | — | 1 |
| citadel_ability_lash_down_strike | Ground Strike | Lash | 244414 | escalate, instant, conditional_bonus | StompDamage, StompDamagePerMeterPrimary, StompDamagePerMeterSecondary, StompDamagePrimaryRange | T1 −10 s. T2 utility. T3: see question. | Slam the ground in a wedge; diving from height adds damage per meter (less beyond 25 m). | none | — | keep (stomp) | **Question:** the per-meter bonus needs a fall height that neither page nor data gives; and the T3 page note (+0.03255 SP per meter) disagrees with the data (×2.2 and an added 0.04 scale). Keep the stomp only (proposed) and leave the height part unmodelled? | 6 |
| citadel_ability_lash | Grapple | Lash | 244414 | no_damage, self_weapon_buff | WeaponDamageBonus, WeaponDamageBonusDuration | T1 −17 s. T2 +7 weapon damage for 6 s. T3 +1 charge (utility). | Pull yourself to a target. | AE5 (T2) | **Weapon buff (T2):** `flat_weapon_damage` +`WeaponDamageBonus` for `WeaponDamageBonusDuration` (6 s), on (AP2); flat per bullet, as Shoulder Charge's page shows for the same key. | none | No damage of its own. | 6 |
| ability_magician_magicbolt | Vexing Bolt | Sinclair | 246829 | instant, ramping, conditional_bonus | MinDamage, MaxDamage, MaxDamageTime, CloneDamagePercentage | T1 fire-rate slow (lane). T2 −13 s. T3 +126 `MaxDamage`, +50% assistant damage. | A bolt that hits harder the longer it flies (min to max over 2 s); a Spectral Assistant fires a copy at reduced damage. | AE7 (the copy is a % of the bolt) | Flight time before contact (same choice as Flow State); copy a toggle "assistant out", default off. | none | — | 2 |
| mirage_sand_phantom | Djinn's Mark | Mirage | 244417 | escalate, ramping, conditional_bonus | ProcDamageBase, DMarkMultiplierPerStack, MaxStacks, ProcCooldown, VictimStackDuration | T1 slow. T2 +20 base, +3 s. T3 +1 max mark, −0.75 s. | Marks on a target multiply in damage (page: 1/2/4/8/16× base at 1–5 marks); the active consumes them all at once. | AE9 | — | none | **Question:** what applies a mark and how often (bullets, at most once per `ProcCooldown` per target?), and when do marks deal damage without the active? Neither page nor card says. Document as an exception until then (proposed)? | 3 |
| ability_necro_fear | Essence Theft | Graves | 245407 | self_weapon_buff, ramping, enemy_debuff | MaxStolenAttackDamage, MaxStolenSpiritResist, ShootDurationForMax | T1 +5 spirit resist stolen. T2 +20 weapon damage stolen. T3 +1 target, summons apply it. | Shooting a target steals weapon damage and spirit resist over time, up to a cap per target. | AE5 (+ the stored stacks ramp) | **Weapon buff:** `weapon_damage_pct` + `MaxStolenAttackDamage` (the page: a reduction of the Weapon Damage stat, added to Graves's weapon damage), reached after `ShootDurationForMax` of shooting; full by default (as PA10); one target. `spirit_resist_shred` `MaxStolenSpiritResist`. | none | — | 3 |
| ability_necro_gravestone | Borrowed Decree | Graves | 245407 | escalate, summon_or_turret | Damage, SummonFrequency, SummonBurstCount, AbilityDuration, CurrentHealthDamagePercentage | T1 −15 s. T2 +10 s. T3 +5% current health on ghoul death, faster summons. | A gravestone summons ghouls in bursts for its duration; ghouls explode near heroes for spirit damage (they only melee troopers, page). | AE10 (T3) | — | keep (one explosion) | **Question:** how many ghouls reach and explode on one target per cast? Neither page nor card says. One (the auto row), or `SummonBurstCount` × casts-per-duration? | 3 |
| ability_nurse_leech_therapy | Leech Therapy | Nurse Harrow | 245216 | escalate, dot | DPS, AbilityDuration, TickRate, LeechCount | T1 stamina. T2 −10 s, spirit power per leech stack. T3 +0.3 spirit scale (and stacks). | A jar of leeches that attach to enemies for spirit DPS and eat their buffs; picked-up leeches give lasting stacks. | none | AP6 for leech stacks. | keep (pending) | **Question:** is `DPS` per leech or for the whole jar, and how many of the `LeechCount` leeches attach to one target? | 3 |
| ability_power_jump | Rain of Arrows | Grey Talon | 247463 | self_weapon_buff | WeaponDamageBonus, AbilityDuration | T1 +3 weapon damage (and slow). T2 −12 s. T3 utility. | Launch up and glide; while airborne your weapon gains damage and multishot. The page: a target is hit once per multishot, so multishot adds nothing against one target. | AE5 | **Weapon buff:** `flat_weapon_damage` +`WeaponDamageBonus` for `AbilityDuration` (4 s), on (AP2). | none | — | 6 |
| ability_guided_arrow | Guided Owl | Grey Talon | 247463 | instant, conditional_bonus | Damage, LowHealthEnemyThresholdPct | T1 +85. T2 −40 s. T3 executes targets left below 22% (pure). | A steerable owl that explodes for spirit damage and stuns. | AE10 (T3 execute) | AP6 (kill stacks). | keep | — | 6 |
| ability_priest_knockback | Gutshot | Venator | 246620 | instant, weapon_damage_ability, conditional_bonus | Damage, BonusDamage, WallStunDistance | T1 +25. T2 −10 s (stun). T3 next heavy melee is "blessed" with Ira Domini's bonus (another ability's prop). | A shotgun blast of weapon damage; near a wall the target is stunned and takes bonus weapon damage. | AE2 | Wall bonus a toggle, default off (AP2). T3 not modelled (it reads Ira Domini's props). | replace (its weapon scale is not applied today) | — | 5 |
| ability_priest_weaponswap | Ira Domini | Venator | 246620 | multi_hit, weapon_damage_ability, conditional_bonus | Damage, StakeCount, BonusDamage, ExecuteThreshold, AllStakesBlessed | T1 utility. T2 +65 `BonusDamage`, −15 s. T3 all stakes blessed. | Three hitscan stakes of heavy weapon damage (30% crit on headshot, page); the last is blessed for pure bonus damage, and executes targets pushed below the threshold for extra % max health. | AE2, AE10 (execute) | All stakes hit (AP3); `critBonusPct` const 30 (page). | replace | — | 5 |
| ability_punkgoat_ult | Bashdown | Billy | 246716 | instant, melee, charges | Damage, MeleeDamage, HeavyMeleeDamage, AbilityCharges | T1 −10 s. T2 +1 charge. T3: melee part becomes 50% heavy melee, −3 s charge time. | A bat slam pulls enemies down for melee damage; the shockwave deals spirit damage. | AE2, AE6 | AP1. | keep (spirit), add melee | — | 4 |
| ability_punkgoat_blasted | Blasted | Billy | 246716 | no_damage, enemy_debuff | BulletDamageAmp, BulletDamageAmpDuration | T1 utility. T2 +7% amp (and a Bashdown charge). T3 utility. | While active, melee hits wreck the target so it takes more bullet damage for a while. | AE5 | Amp on bullet damage for `BulletDamageAmpDuration`, on after a melee hit (AP2). | none | No damage of its own. | 4 |
| ability_ratking_scrap_grenade | Scrap Grenade | Rat King | 247406 | multi_hit, weapon_damage_ability | DamagePerShrapnel, Detonations, BigExplosionDamage | T1 −8 s. T2 +60 per detonation. T3 +1 detonation and a final big detonation. | A grenade detonates several times for bullet damage; the page: it gets conditional weapon-damage item bonuses (range, target health). | AE2 | All detonations hit (AP3). | none | — | 5 |
| ability_ratking_ratnibble | Rat Swarm | Rat King | 247406 | escalate, pulse, charges, enemy_debuff | DamagePerBite, BiteInterval, MaxRats, AbilityDuration, ArmorReductionPerBite, DebuffDuration, AbilityCharges | T1 +1 charge. T2 swarm size, +4 s debuff. T3 +8 per bite, −1% more shred per bite. | Rats leap on enemies; each attached rat bites every `BiteInterval` for spirit damage and stacks a bullet-resist cut. | AE6, AE7 (rats × bites), AE5 | — | none | **Question:** how many rats attach to one target (up to `MaxRats`), and how long do they stay (`AbilityDuration` or the refreshed `DebuffDuration`)? | 5 |
| citadel_ability_shiv_dagger | Serrated Knives | Shiv | 244423 | escalate, dot, charges, ramping | BleedDPSPerStack, BleedDuration, BleedTickRate, AbilityCharges, FullRageCurrentHealthDamagePct | T1 +2 s bleed. T2 +2 charges. T3 +12 and +0.07 SP per stack. | Knives make a bleed; each knife adds a stack and refreshes it. The page: it ticks once per second for the listed per-stack DPS. | AE6 (stacks = knives that hit) | One stack per charge thrown. | replace (reads `ImpactDamage` = 0) | **Question (rage part only):** when does `FullRageCurrentHealthDamagePct` apply (per knife at full rage?) Neither page nor card says. Leave it out (proposed)? | 2 |
| citadel_ability_tengu_airlift | Air Drop | Ivy | 244439 | instant, conditional_bonus | ExplodeDamage, AirDropOutgoingDamagePercent, BuffDuration | T1 slow. T2 barrier. T3 +1.5 spirit scale (and silence). | Fly with an ally or a bomb and drop it for a spirit explosion; afterwards you and the ally deal more damage for a while. | AE5 | Buff on for `BuffDuration` (AP2), as an additive amp. | none | — | 6 |
| ability_unicorn_radiantblast | Light Eater | Celeste | 246748 | escalate, instant, on_hit_proc | Damage, FlareDamage, TickRate, AbilityDuration | T1 lifesteal. T2 −10 s. T3 +22 and +0.2 SP on `Damage`. | A cone flare marks enemies; Celeste's attacks on them then deal extra spirit damage (melee detonates it in full, page). | AE4 (if per hit) | — | keep (pending) | **Question:** which prop is the blast and which the follow-up? Is the follow-up spent on the first attack (the page: melee "detonates" the full bonus) or repeated per attack, at most every `TickRate` (0.5 s), for `AbilityDuration`? | 3 |
| ability_vampirebat_lovebites | Love Bites | Mina | 245411 | on_hit_proc, build_up, self_weapon_buff | MagicDamagePerBullet, BonusDamage, BuildUpPerShot, PerTargetCooldown, BonusFireRate, BuffDuration | T1 slow. T2 +3 per bullet, +45 and +0.35 SP burst. T3 −5 s per-target cooldown; on proc +25% fire rate for 5 s. | Passive: bullets add spirit damage; weapon shots build up (falloff applies, page) to a burst of spirit damage, once per target cooldown. | AE9 (build-up with a cooldown), AE5 (T3) | The page wins over the card (the card says abilities build it; the page lists per-shot rates). **Weapon buff (T3):** `fire_rate_pct` +`BonusFireRate` for `BuffDuration` (5 s) after each burst, on (AP2). | none | — | 6 |
| ability_viper_debuffdagger | Screwjab Dagger | Vyper | 244464 | instant, charges, ramping, enemy_debuff | Damage, DamagePerStack, MaxStacks, AbilityCharges, BulletResistReduction, BulletResistReductionPerStack | T1 +1 charge. T2 −8% bullet resist and −6% per stack. T3 +2 max stacks. | A dagger for spirit damage and a slow; each later dagger on the same target adds a stack of extra damage. | AE6, AE7, AE5 (T2) | The k-th dagger adds (k − 1) × `DamagePerStack`, k ≤ `MaxStacks`. | keep, add stacks | — | 2 |
| ability_viper_venom | Lethal Venom | Vyper | 244464 | instant, conditional_bonus | VenomMinDamage, VenomMaxDamage, VenomMinDamageHealthPercentage, VenomMaxDamageHealthPercentage, VenomDuration, BuildUpPerShot | T1 +31.5 max. T2 −12 s (anti-heal). T3 bullets also build it up. | After a delay, venom deals spirit damage that grows with the target's missing health, from the minimum at full health to the maximum at 30%. | AE8 | Linear between the two health points. | none | — | 2 |
| ability_viper_petrifybola | Petrifying Bola | Vyper | 244464 | escalate, instant | Damage, PetrifyDamage, PetrifyDamageBreakThreshold | T1 +49.5 petrify damage. T2 −20 s. T3 +1 s, petrify all. | An exploding bola damages and slows an area; a direct hit petrifies instead, which blocks damage on the target. | none | — | keep | **Question:** is `PetrifyDamage` added to `Damage` on a direct hit, or instead of it? And since a petrified target blocks damage (up to `PetrifyDamageBreakThreshold`), should the combo count other damage during the petrify? | 2 |
| viscous_telepunch | Puddle Punch | Viscous | 244430 | instant, melee, charges | Damage, DamageHeavyMelee, AbilityCharges | T1 +1 charge, +20. T2 utility. T3 heavy melee version, −14 s. | A fist from the ground knocks up and punches for melee damage (20 + 0.6 × light melee); T3 uses heavy melee. | AE2, AE6 | AP1. T3 needs the Data observation fix (the `Damage` multiply). | replace | — | 4 |
| ability_warden_crowd_control | Alchemical Flask | Warden | 244432 | instant, enemy_debuff | Damage, WeaponPowerDebuff, DebuffDuration, FireRateSlow | T1 utility. T2 +35 damage, −25% more weapon damage. T3 −30% fire rate, −7 s. | A thrown flask deals spirit damage and cuts the target's weapon damage and speed. | AE5 (lane only) | — | keep | — | 6 |
| ability_warden_riot_protocol | Last Stand | Warden | 244432 | dot, pulse | PulseDPS, PulseInterval, AbilityDuration | T1 radius. T2 +40 DPS. T3 +4 s. | After a 2 s wind-up, pulses around Warden damage enemies and heal him. | none | `PulseDPS` is per second, dealt in `PulseInterval` steps over `AbilityDuration` (the wind-up comes first); AP5. | none | — | 6 |
| ability_werewolf_unloadgun | Slam Fire | Silver | 245338 | escalate, weapon_damage_ability, percent_health, self_weapon_buff | CurrentHealthDamagePercentage, Damage, MaxShots, BonusFireRate, BaseAttackDamagePercent, BonusCurrentHealthDamagePercentage | T1 +15% weapon damage while active. T2 −10 s. T3 +7% current health if all shots hit. | Instant reload; the next few shots fire much faster and add weapon damage based on the target's health. | AE3, AE10, AE5 | **Weapon buff:** `fire_rate_pct` +`BonusFireRate` (300%) and, from T1, `weapon_damage_pct` +`BaseAttackDamagePercent`, for the next `MaxShots` shots or `AbilityDuration` (5 s), whichever ends first. | none | **Question:** what is `Damage` 40 (no scaling)? A flat bonus per shot, a minimum, or a cap on the current-health bonus? | 4 |
| ability_werewolf_kickflip | Boot Kick | Silver | 245338 | escalate, melee, conditional_bonus | Damage, BonusDamage, MarkDuration | T1 −6 s. T2 utility. T3 +80 bonus (and −35% enemy damage). | Dash and kick for melee damage (0.9 × light melee) and mark the target; the page: only the marked-target bonus is spirit. | AE2 | AP1. | replace | **Question:** what triggers `BonusDamage` on the marked target: the kick itself, or Silver's next hit within `MarkDuration`? | 4 |
| citadel_ability_card_toss | Card Trick | Wraith | 244433 | escalate, instant, charges | Damage, SpadeDamageBonus, AbilityCharges | T1 +2 charges. T2 +40 and +0.4 SP. T3 suits improved. | Weapon and melee hits build cards; each thrown card deals spirit damage plus a random suit effect. | AE6 | — | replace | **Question:** cards come from hits, not the 0.6 s cooldown, so the auto row counts a card every 0.6 s in the fight. The page's rate needs five props the dataset lacks (Data observations). Document as an exception (proposed), or model one cast of `AbilityCharges` cards per fight? | 5 |
| citadel_ability_wraith_rapidfire | Full Auto | Wraith | 244433 | on_hit_proc, self_weapon_buff | MagicDamagePerBullet, BonusFireRate, AbilityDuration | T1 −20 s. T2 +10% fire rate, +3 s. T3 +0.03 SP per bullet, no reload while active. | For a few seconds, faster fire and extra spirit damage per bullet. | AE4, AE5 | **Weapon buff:** `fire_rate_pct` +`BonusFireRate` for `AbilityDuration`, on (AP2). | none | — | 5 |
| citadel_ability_power_slash | Power Slash | Yamato | 244434 | channel, instant | FullChargeDamage | T1 slow. T2 −4 s. T3 +150 and +0.53 SP. | Charge up to 1.4 s (page: 30%, 50%, 100% stages) and release a long piercing slash. | none | AP4: full charge, 100%. | none | — | 4 |
| citadel_ability_flying_strike | Flying Slash | Yamato | 244434 | instant, melee, charges, conditional_bonus | Damage, SpiritBonus, BuffDuration, AbilityCharges | T1 −18 s. T2 +35 spirit power for 6 s. T3 2 charges (text "1 extra"). | Grapple to an enemy and slash for melee damage (1.2 × light melee) on arrival. | AE2, AE6 (T3), AE5 (T2) | AP1; T2 buff on (AP2). | replace | — | 4 |

### Auto abilities of the same heroes whose single-hit model is clearly wrong

Read in passing on the same hero pages (spec non-goal: no full re-curation). Fix proposed for the gate:

| key | name | hero | what is wrong | fix needed |
|---|---|---|---|---|
| citadel_ability_chrono_pulse_grenade | Pulse Grenade | Paradox | One hit; the card and page say it pulses every `PulseInterval` for `AbilityDuration` (4 pulses, more with duration), each stacking an amp. | `pulse` (`PulseDamage`, `PulseInterval`, `AbilityDuration`, `zone: true`); amp stacks need AE5. |
| ability_vampirebat_batswarm | Nox Nostra | Mina | One hit of `Damage` 4.6; the ult releases 75 bats at 30 per second, each a hit. | Escalate with the other count questions (how many bats hit one target). |
| ability_necro_hauntingskull | Jar of Dead | Graves | One hit; four Deadheads repeatedly deal damage for `SkullLifetime`, and charges come from deaths, not a cooldown. | Escalate (attack rate not given). |
| ability_baba_hexing_brew | Baba's Brew | Baba | The burn DoT counts every cast; the page says the brew cycles at random between barrier, silence and burn. | Toggle "burn brew", or ⅓ weight (ruling). |
| ability_unicorn_luminousstrike | Radiant Daggers | Celeste | Missing the stacking spirit amp on Celeste (`MagicIncreasePerStack`, `BuffMaxStacks`, `BuffDuration`). | AE5 (self stacks). |
| ability_vampirebat_steallife | Rake | Mina | Missing the `MissingHealthDamagePercentage` part. | AE10 / AE8 (missing-health %). |
| citadel_ability_hornet_sting | Crow Familiar | Vindicta | Missing the current-health bleed (`TickRate` 1, `DebuffDuration`) and the bullet-resist cut. | `percent_health` of current; AE5. |
| ability_priest_flashbang | Consecrating Grenade | Venator | `Damage` reads 35 without its `weapon_damage_increase` scale; burn `DPS` (with `weapon_damage` scale) not counted. | AE2; the burn damages the burning target's allies (page), so likely out for one target. |
| citadel_ability_hook | Grapple Arm | Bebop | `Damage` is 0 + 0.7 × melee, so it reads 0 today. | AE2. |
| ability_ratking_standard_bearer | Rule, Ratannia! | Rat King | `Damage` 200 without its 1.2 `weapon_damage_increase` scale. | AE2. |
| viscous_goo_grenade | Splatter | Viscous | One hit; up to `MaxBounces` more hits at 50%, 38%, 26% (page). | AE7 (per-hit %), with AP3 or a ruling on bounces. |

## Engine additions required

Each entry: the abilities that need it (unmodelled ones; auto fixes in brackets), a one-line sketch, and whether the
optimiser bound (packages/optimiser/src/bound.ts, M40.1 preconditions, M40.5 tiers) is affected.

- **AE1 Ability status in curation (5 abilities, up to 12).** `Curation.modelStatus` is "items only"; let an ability
  curation set `no_damage` or `unmodelled` (a documented exception) with `modelNotes`, so `normaliseAbilities` keeps the
  status instead of `curated`. Needed for Lil Helpers, Djinn's Mark, Card Trick, Leech Therapy and Borrowed Decree if
  the gate makes them exceptions, and for the seven buff-only abilities (Bloodscent, Tag Along, Time Wall, Grapple,
  Blasted, Essence Theft, Rain of Arrows) if self buffs are ruled out of scope. **Bound:** no.
- **AE2 Weapon-family scales (13; [Grapple Arm, Consecrating Grenade, Rule, Ratannia!]).** Resolve the A16 scale
  types in `resolveValue`: `melee` = light melee, `heavy_melee` = heavy melee (AP1), `weapon_damage_increase`,
  `weapon_damage`, `weapon_power` = the hero's per-bullet weapon damage figure (formula to cite from the wiki's Scaling
  page, not fetched yet). Abilities: Exploding Uppercut, Kinetic Carbine, Chimera Mk1, Jettison Fuel, Rend, Fixation
  (T3), Gutshot, Ira Domini, Bashdown, Scrap Grenade, Puddle Punch, Boot Kick, Flying Slash. **Bound:** yes. M40.1's
  "coefficients ≥ 0 on damage inputs" must cover the new types (Puddle Punch T3 fails it, see Data observations), and
  M40.4 must state that weapon and melee damage are non-decreasing in the boosters (weapon %, melee %, boons).
- **AE3 Weapon-fire ability (3).** A profile that fires the hero's weapon for `shots` bullets or `duration` seconds,
  each bullet at the build's weapon damage × a per-ability multiplier, with its own crit and falloff flags and on-hit
  procs. Living Ink, Bullet Dance, Slam Fire. **Bound:** yes, a new row shape: envelope by the weapon measure's
  ceilings, plus soundness and bound-property tests.
- **AE4 Timed proc window (5, +1 if Light Eater is per hit).** An `on_hit_proc` (bullet) gated to `window` seconds
  after each cast: in the combo it counts as on; in the fight (M38), firing seconds inside each window only. Threadsap,
  Power Surge, Flight, Full Auto, Shocking Reanimation (T1). Fallback with no engine work: a toggle, default on, as
  the item pass did (overstates the fight total by about cooldown ÷ window). **Bound:** yes. The fight envelope must
  cap such a row at casts × window × its per-second figure (≤ the unlimited proc, so the current envelope stays
  valid but loose).
- **AE5 Ability modifiers (27).** Self stat buffs, self amps and enemy debuffs on abilities: `modifiers` with a
  `condition` (toggle or stacks) and `minTier`. Living Ink, Shoulder Charge, Exploding Uppercut, Time Wall, Jettison
  Fuel, Fixation, Bullet Dance, Rain of Arrows, Grapple, Essence Theft, Love Bites, Shocking Reanimation, Full Auto,
  Slam Fire, Bloodscent, Threadsap, Tag Along, Flying Slash, Flow State, Air Drop, Malice, Aura of Suffering, Power
  Surge, Screwjab Dagger, Rat Swarm, Blasted, Alchemical Flask. The schema and engine already carry ability modifiers;
  the gap is the bound. **Bound:** yes. M40.1 today sets the bound to +∞ (nothing proven) for any hero with an ability
  modifier, because M40.5 reads each ability's rows at its own tier. Keeping proofs needs M40.5 extended: fold each
  ability's modifiers at its highest reachable tier into the booster ceilings X (sound because a modifier only raises
  stats). *Done in Stage 3 (M56): the per-ingredient maximum over the reachable tiers, with the modifiers that could
  lower a measure failing a precondition.*
- **AE6 Charges (14).** Casts per cooldown cycle = `AbilityCharges` (with `AbilityCooldownBetweenCharge` between
  them) in `fullComboDamage` and the fight timeline. Living Ink, Threadsap (T3), Time Wall (T3), Lightning Ball (T1),
  Life Drain (T3), Mini Turret (T2), Assassinate, Bashdown (T2), Rat Swarm, Serrated Knives (also its stack count),
  Screwjab Dagger, Puddle Punch (T1), Card Trick, Flying Slash (T3). **Bound:** yes. Casts rise with the
  `ability_charges` stat (max-charges coefficients are already ≥ 0 under M40.1); the M40.5 cast envelope needs the
  charge count and a test.
- **AE7 Products and percent bonuses (7; [Splatter]).** A `ValueRef` product or a profile `multiplier: ValueRef` (a
  percent), optionally gated by a condition: Close The Deal and Itani Lo Sahn (+% below a health threshold), Vexing
  Bolt (copy at a %), Mini Turret (T3 fire rate), Heavy Barrage (interval = 1 ÷ rate), Rat Swarm (rats × bites),
  Screwjab Dagger (stacks × per-stack). **Bound:** yes. Monotone when every factor is ≥ 0 and has non-negative
  coefficients; add that to M40.1 and a test.
- **AE8 Damage interpolated on target health (1, +1 if Assassinate's bonus scales).** Amount = lerp(min, max) on the
  input target health between two prop thresholds. Lethal Venom. **Bound:** no. Target health is a fixed input of the
  problem, so the row is monotone in stats exactly as its min and max props are.
- **AE9 Per-bullet stacks and cooldown-limited build-up (3).** Stacks that rise per bullet hit (from fire rate) with a
  proc every N stacks (Fixation); doubling marks (Djinn's Mark, if ruled); a build-up whose trigger has a per-target
  cooldown (Love Bites: rate = min(fire rate × per-shot % ÷ 100, 1 ÷ cooldown)). **Bound:** yes, new row shapes; the
  build-up form is monotone in fire rate and cooldown reduction like M37.
- **AE10 One-off percent-of-health hits and executes (6; [Rake]).** A single `percent_health` hit (no duration), and
  an execute that adds a % of max health or finishes the target below a threshold. Paradoxical Swap (T3), Ira Domini,
  Guided Owl (T3), Slam Fire, Borrowed Decree (T3), Serrated Knives (rage, if ruled in). **Bound:** small: the target's
  health is fixed, and amps and shred stay monotone; a new row kind still needs an envelope case and a test.

## Proposed batches

Every unmodelled ability is in exactly one batch. Batches are by hero; batch 1 needs no engine additions.

- **Batch 1: no engine additions (5).** The Doorman, Dynamo, Mo & Krill: ability_doorman_luggage_cart,
  ability_doorman_hotel, citadel_ability_self_vacuum, ability_burrow, ability_ult_combo.
- **Batch 2: spirit DoTs, charges and multipliers (12).** Seven, Lady Geist, McGinnis, Sinclair, Vyper, Shiv:
  citadel_ability_lightning_ball, ability_power_surge, citadel_ability_storm_cloud, ability_life_drain,
  ability_blood_shards, citadel_ability_shieldedsentry, citadel_ability_rocket_barrage, ability_magician_magicbolt,
  ability_viper_debuffdagger, ability_viper_venom, ability_viper_petrifybola, citadel_ability_shiv_dagger.
- **Batch 3: rulings-heavy spirit heroes (15).** Celeste, Victor, Apollo, Rem, Graves, Nurse Harrow, Mirage, Baba:
  ability_unicorn_radiantblast, ability_frank_painaura, ability_frank_revive, ability_fencer_lunge,
  ability_fencer_ultimate, ability_familiar_attach, ability_familiar_helpinghands, ability_familiar_ability01,
  ability_necro_fear, ability_necro_gravestone, ability_nurse_leech_therapy, mirage_sand_phantom,
  ability_baba_bubbling_brew, ability_baba_bench_run, ability_baba_ultimate_2.
- **Batch 4: melee scales (11).** Bebop, Drifter, Billy, Viscous, Yamato, Silver: citadel_ability_uppercut,
  citadel_ability_bebop_laser_beam, drifter_blood_blast, ability_drifter_hunger, ability_punkgoat_ult,
  ability_punkgoat_blasted, viscous_telepunch, citadel_ability_power_slash, citadel_ability_flying_strike,
  ability_werewolf_unloadgun, ability_werewolf_kickflip.
- **Batch 5: weapon-damage scales and proc windows (13).** Venator, Rat King, Deadman Danny, Paradox, Wraith:
  ability_priest_knockback, ability_priest_weaponswap, ability_ratking_scrap_grenade, ability_ratking_ratnibble,
  ability_deadpack_chargeblast, ability_deadpack_rocketeer, ability_deadpack_flamethrower, ability_deadpack_ultimate,
  citadel_ability_chrono_time_wall, citadel_ability_chrono_kinetic_carbine, citadel_ability_chrono_swap,
  citadel_ability_card_toss, citadel_ability_wraith_rapidfire.
- **Batch 6: self weapon buffs and weapon-fire abilities (16).** Violet, Abrams, Haze, Vindicta, Grey Talon, Lash,
  Mina, Warden, Ivy: ability_artist_homingbrush, ability_artist_rollingprojectile, ability_artist_tether,
  citadel_ability_bull_charge, ability_stacking_damage, ability_bullet_flurry, citadel_ability_hornet_leap,
  citadel_ability_hornet_snipe, ability_power_jump, ability_guided_arrow, citadel_ability_lash_down_strike,
  citadel_ability_lash, ability_vampirebat_lovebites, ability_warden_crowd_control, ability_warden_riot_protocol,
  citadel_ability_tengu_airlift.

## Gate rulings (controller, 2026-12-02)

The table needs ten engine additions (AE1–AE10); only 18 of 72 abilities need none. The pass is therefore staged.

- **R1 Staging.** Stage 1 (this plan): AE1, then curate everything today's engine can express. Stage 2 (own plan): AE6 charges, AE2 weapon and melee scales, AE7 products, AE8, AE10. Stage 3 (own plan): AE5 ability modifiers with the bound extension, AE3 weapon-fire abilities, AE4 timed proc windows, AE9.
- **R2 Partial curation.** An ability whose main damage is expressible today (instant, hits, dot, pulse, zone, percent_health over a duration) is curated now. Parts that need AE2–AE10 are left out and named in `modelNotes` as "Not counted: …" with the AE number. Profiles that leave a part out are `approximate: true`.
- **R3 Not expressible at all.** The ability stays `unmodelled` through AE1 (a documented exception) with `modelNotes` naming the AE it waits for, and no damage rows. It remains in Best build's "Not counted yet" note.
- **R4 Buff-only abilities** (Bloodscent, Tag Along, Time Wall, Grapple, Blasted, Essence Theft, Rain of Arrows and the like) stay `unmodelled` (R3), not `no_damage`, so they are still named as not counted until AE5. `no_damage` is only for abilities with nothing damage-relevant at all.
- **R5 Escalations.** Where the page and the props do not settle a unit or a mechanic, that part is not counted (R2 or R3) and the reason is written down. Nothing is guessed. Specific rulings: Card Trick's over-counting auto row is removed (R3, waits for AE6 and a card rate); Shocking Reanimation's blast is behind a toggle "Victor has just revived", default off; Light Eater stays R3 until the mark mechanic is settled.
- **R6 Channels** are a `dot` over the channel's duration (the full channel is assumed, consistent with A121).
- **R7 Ground areas** carry `zone: true`. A moving or attached effect (a projectile that travels with the target, an aura on the caster) is not a zone.
- **R8 Charges** (AE6) are deferred: one cast per cooldown as today, noted per R2.
- **R9 Mis-modelled auto abilities** (second table) are fixed in Stage 1 where the fix is expressible today, as curated entries in their own batch.
- **R10 Data observations** (the `MinDps` key, the multiply-versus-add upgrades, Puddle Punch's negative coefficient) are fixed in the ingest only if the fix is a one-line, test-covered correction; otherwise they are left and listed in docs/progress.md.
- **R11 Numbering.** Mechanics from M44, assumptions from A136 (the proposed AP1–AP6 take A136–A141 where they are used).
- **R12 The two added pattern labels** (`on_hit_proc`, `enemy_debuff`) are accepted.

### Rulings applied during the batches (Task 11 copies them here from docs/ability-pass/batchN.md)

- **R7 amended: stationary summons are zones (review of batch 2).** A stationary summon that damages targets inside its
  range, such as McGinnis's Mini Turret, counts as an area the target can walk out of: its damage row gets `zone: true`, and
  M42's time in ground effects (`combat.groundStaySeconds`, default 1.5 s) limits each use. The target can leave the
  turret's range, the turret retargets, and it can be destroyed, so the full lifetime per use is too generous. Mini Turret is
  a zone `dot` (A143, M46). Lightning Ball (a slow area) and Pulse Grenade (it stops and pulses) are zones by the same reading.
- **R5 amended: Light Eater floor (batch 3).** Light Eater is curated with one conservative row, an `instant` spirit hit of
  `Damage` per cast, `approximate: true`: a lower bound whether `Damage` is the blast or the follow-up that at least one
  attack on the marked target triggers (A150). Not counted: `FlareDamage`, repeat follow-ups every `TickRate`, the melee
  detonation.
- **R6 exception: payoff at the end (batch 3).** Feed The Birds' pigeons strike when the channel ends, so it is one `instant`
  of `BarrageMaxDamage` after a full channel (A139), not a dot (M44).
- **Lil Helpers stays `unmodelled` (confirmed).** Not `no_damage`: the page does not say what `Damage` hits. Its auto row is
  removed.
- **Shocking Reanimation (R5).** The blast is behind the toggle "Victor has just revived", default off; no separate assumption.
- **Baba's Brew burn toggle, default on (confirmed, batch 7).** The burn DoT is behind the toggle "Brew thrown while it is on the
  burn", default on, because Baba can pause and lock the brew on the burn (A155).
- **Mini Turret is a zone (confirmed).** See R7 amended above.
- **Weapon- and melee-scaled amounts are never curated as their flat base (batches 4 and 5).** Only a separate spirit prop
  is curated; otherwise the ability waits for AE2 as `unmodelled` (M47).
- **Assassinate is spirit damage (batch 6 review).** `Damage`'s card type is `tech_damage`; curated fully scoped (A139).
- **Ground Strike: the stomp only (batch 6).** No fall height is given and the T3 page note disagrees with the data, so the
  per-meter dive bonus is not counted (A144, the low end).
- **Crow Familiar's bleed compounds (batch 7).** Read as Decay (M25), the lower reading (A156).
- **Assumption numbering (R11, applied at Task 11).** AP1–AP6 are A136–A141; batch-specific assumptions are A142–A156
  (docs/assumptions.md). Mechanics M44–M48 (docs/mechanics.md).

## Stage 1 outcome (Task 11, 2026-12-02)

`pnpm ingest --offline` after the seven batches: `abilities 176 · curated 45 · auto 66 · unmodelled 30 · no_damage 35`
(the ingest's summary line counts items too: curated 45/92 abilities/items, unmodelled 31 = 30 abilities + 1 item).

| group | curated (full) | curated (partial, `approximate`) | unmodelled | no_damage | auto kept |
|---|---|---|---|---|---|
| The 72 unmodelled abilities (batches 1–6) | 10 | 32 | 30 | 0 | — |
| Mis-modelled `auto` abilities (batch 7, R9) | 0 | 3 (Pulse Grenade, Baba's Brew, Crow Familiar) | 0 | 0 | 8 |

Fully curated: Luggage Cart, Hotel Guest, Singularity, Burrow, Combo, Hyper Beam, Power Slash, Feed The Birds, Naptime,
Strix Salvo. Data checks (a script, not kept): every curated ability has at least one row and its rows are exactly its
curation's (no leftover auto row); every `zone` row is a `dot` or `pulse`; `computeBuild` and `fightDamage` (10 s) for all 44
heroes with every ability at T3, at 0 and 100 spirit power, with default conditions and with every ability toggle on, give no
NaN, infinite or negative figure.

### Still `unmodelled` (30), by what they wait for

- **AE2, weapon and melee scales (8):** Exploding Uppercut, Kinetic Carbine, Gutshot, Ira Domini, Scrap Grenade, Puddle Punch
  (also R10: its T3 coefficient, fixed in Stage 2 by S8), Flying Slash, Boot Kick (also R5: the bonus's trigger).
- **AE3, weapon-fire abilities (2):** Bullet Dance, Slam Fire (also AE10, and R5: `Damage`).
- **AE4, timed bullet-proc windows (3):** Power Surge, Flight, Full Auto.
- **AE5, ability modifiers; buff-only, R4 (7):** Time Wall, Bloodscent, Tag Along, Grapple, Essence Theft, Rain of Arrows,
  Blasted.
- **AE7, products (1):** Heavy Barrage.
- **AE9 and ability-owned bullet procs (2):** Fixation, Love Bites.
- **R5, an open question first (7):** Flow State (trail vs flick, which figure), Lil Helpers (what `Damage` hits), Flawless
  Advance (the stab figure; its R10 T3 deltas were fixed in Stage 2 by S8), Aura of Suffering (hold time and climb; R10: `MinDps`), Djinn's Mark
  (what applies a mark; AE9), Rat Swarm (rats per target; AE7), Card Trick (card rate; AE6).

## Stage 2 gate rulings (controller, 2026-12-03)

Plan: docs/plans/2026-12-03-ability-pass-stage2.md ("Amendments at the Task 1 gate"); research: docs/ability-pass/stage2-research.md.

- **S1 `melee`, `heavy_melee`:** base + coef × the hero's light or heavy melee before mitigation (boons, weapon % at 50%, melee %, heavy melee spirit scaling); no flat weapon damage, crit or falloff in the scale (M54).
- **S2 `weapon_damage_increase`:** base + coef × weapon % (reading W1), always `approximate` (A158).
- **S3 `weapon_power`:** per-bullet damage without flat weapon damage × burst × (1 + Σcoef/100) (reading P1), `approximate` (A159).
- **S4 `weapon_damage` next to boon scaling:** a category marker with no numeric effect (A16); Ira Domini's `BonusDamage` is base + boon scaling; Consecrating Grenade's burn stays out.
- **S5 Charges:** N charges at the start, one recharge at a time over the cooldown, casts at least `AbilityCooldownBetweenCharge` apart (not cut by cooldown reduction); bonus charges only for abilities with ≥ 1 charge; Rapid Recharge's gap cut not modelled (M53).
- **S6 Event-charged abilities** (cooldown ≤ 0 or `AbilityChargesConditionally`: Card Trick, Jar of Dead, Healing Needles) cast as before.
- **S7 Charges are automatic** for every ability, curated or auto; regression pins use heroes with no charged ability.
- **S8 Scale-only `Multiply`** on an upgrade delta is an addition whose scale multiplies the existing coefficient (A6 note; Flawless Advance T3, Puddle Punch T3).
- **S9 Executes:** the M52 pattern gated on the input target health (`lte` the threshold); Ira Domini's is `ExecuteThreshold`% of max health, not a kill.
- **S10 Missing-health hits:** `amountPctOfHealth.of: 'missing'`; Rake's part is curated with it.
- **S11 Percent-of-health parts with no named damage type** (Paradoxical Swap T3, Borrowed Decree T3) stay "Not counted".
- **S12 Left out with a note:** Screwjab Dagger's per-stack bonus, Serrated Knives' shared bleed, Slam Fire, Close The Deal's fall, Assassinate's low-health bonus, Boot Kick's `BonusDamage`, Rat Swarm, Card Trick, Time Wall, Fixation, Splatter's bounces.
- **S13 Mini Turret T3:** dps = `TurretDPS` × `AttackSpeedMult` × 0.01 (A161).
- **S14 Heavy Barrage:** a zone dot of `DamagePerRocket` × `GrenadesPerSecond` for `AbilityDuration`, ramp ignored (A162); a channel only if a source says McGinnis cannot shoot (none does).
- **S15 Vexing Bolt's assistant copy:** a second hit of `MinDamage` × `CloneDamagePercentage` × 0.01 behind the default-off toggle "Spectral Assistant out".
- **S16 Scrap Grenade:** curated only if the page supports one target taking each detonation; it does not, so it stays unmodelled.
- **S17 Charges that do not stack on one target** count as one cast per cooldown (`chargesStack: false`): Life Drain.
- **S18 Melee Charge on heavy-melee-scaled abilities:** the bonus enters every cast's heavy melee figure, flagged by A160 (an over-count when the ability is cast more often than the bonus recharges).
- **S19 Lethal Venom:** health scaling from `VenomMinDamage` to `VenomMaxDamage` between the two health props, a straight line by assumption (A163); M51 amended to allow stated end points with the shape declared.
- **S20 Ira Domini's weapon lock:** a `channel` lock on the stakes row of 3.6 s, the page's swap, reload and swap-back literals (A167).
- **S21 Accepted as curated:** Kinetic Carbine at the uncharged shot; Scrap Grenade unmodelled; Ira Domini's T3 `hits: { const: 2 }`; additive amps off on `weapon_damage_increase` rows and on for Kinetic Carbine.
- **S22 Low-health thresholds:** each keeps the comparison its card wording supports (`lte` "half-health enemies" for Itani Lo Sahn and the executes, `lt` "under 50%" for Close The Deal); the notes say which.
- **S23 Charged auto abilities whose pages were not cached:** the five hero pages read; a `chargesStack: false` entry only where a page shows a second charge only refreshes the first (none did); Leaping Slash checked (auto row right).
- **S24 Charges in general:** each charge's cast counts its rows' damage on the one target unless the page shows otherwise (A166).

## Stage 2 outcome (Task 8, 2026-12-03)

`pnpm ingest --offline` after the three curation batches and the rulings above: `heroes 44 · abilities 176 · items 156 ·
curated 54/92 · auto 65 · unmodelled 23 · warnings 3` (curated abilities/items; unmodelled 23 = 22 abilities + 1 item).
Abilities: curated 54 (Stage 1: 45), auto 65 (66), unmodelled 22 (30), no_damage 35 (35).

| group | curated (full) | curated (partial, `approximate`) | unmodelled | auto |
|---|---|---|---|---|
| The 30 Stage 1 `unmodelled` abilities | 1 (Puddle Punch) | 7 | 22 | — |
| The 45 Stage 1 curated abilities | 14 (Stage 1: 10) | 31 | 0 | — |
| `auto` abilities | — | 1 (Rake) | 0 | 65 |

Fully curated now (15): Luggage Cart, Hotel Guest, Singularity, Burrow, Combo, Hyper Beam, Power Slash, Feed The Birds, Naptime,
Strix Salvo (Stage 1), and Rend, Bashdown, Lightning Ball, Itani Lo Sahn, Puddle Punch.

**Newly curated (9):** Exploding Uppercut, Puddle Punch, Flying Slash, Boot Kick (melee scales); Kinetic Carbine, Gutshot,
Ira Domini (weapon scales; Ira Domini also the blessed stakes, the execute and a 3.6 s weapon lock); Heavy Barrage (a product
zone dot); Rake (auto → curated, its missing-health part).

**Extended:** Lightning Ball, Mini Turret (T3 fire rate, A161), Screwjab Dagger, Serrated Knives, Threadsap, Bashdown, Living
Ink (A164), Assassinate (charges cast by M53); Rend and Bashdown (their melee parts); Chimera Mk1 and Jettison Fuel (their
weapon parts); Vexing Bolt (the assistant's copy, S15); Lethal Venom (growth with missing health, S19); Itani Lo Sahn and Close
The Deal (low-health bonuses); Guided Owl (T3 execute). Auto rows that changed without curation: Grapple Arm and Leaping
Slash (melee scales), Consecrating Grenade and Rule, Ratannia! (weapon % scales, unchanged at 0 weapon %), and the 13
time-charged auto abilities (one cast per charge, A166).

**S23 decisions** (pages fetched through the ingest client): Holliday rev 244410 (Powder Keg, Bounce Pad), Paige rev 244419
(Bookwyrm), Infernus rev 246771 (Napalm, Flame Dash), Kelvin rev 245410 (Frost Grenade): none says a second charge on the
same target only refreshes the first, so all six stay auto and are counted per charge (A166). Calico rev 244403: the page
gives Leaping Slash's non-melee base as `ImpactDamage` and says the dash stops at the first hero hit, which the auto row (one
melee hit of 10 + 0.8 × light melee) matches; left auto.

Data checks (a script, not kept): every curated ability's rows are exactly its curation's; every `zone` row is a `dot` or
`pulse`; `computeBuild` and `fightDamage` (10 s; any, gun, spirit) for all 44 heroes with every ability at T3, at 0 and 100
spirit power, default conditions and every ability toggle on, target health 100% and 20%: no NaN, infinite or negative figure
(352 builds). Rows above 2,000 per cast at 100 spirit power with no items: Hyper Beam 5,710, Storm Cloud 3,036, Last Stand
2,350 (all Stage 1 channels; no Stage 2 row). Optimiser: the M40.1 preconditions hold for all 44 heroes (fight 10 s, any / gun
/ spirit, 9k and 48.6k souls): every bound is finite. Before/after Best build: docs/ability-pass/stage2-results.md.

### Still `unmodelled` (22), by what they wait for

- **AE3, weapon-fire abilities (2):** Bullet Dance, Slam Fire (also its percent-of-health part, and R5: `Damage`).
- **AE4, timed bullet-proc windows (3):** Power Surge, Flight, Full Auto.
- **AE5, ability modifiers; buff-only, R4 (7):** Time Wall, Bloodscent, Tag Along, Grapple, Essence Theft, Rain of Arrows,
  Blasted.
- **AE9 and ability-owned bullet procs (2):** Fixation, Love Bites.
- **R5, an open question first (8):** Flow State (trail vs flick, which figure), Lil Helpers (what `Damage` hits), Flawless
  Advance (the stab figure), Aura of Suffering (hold time and climb; R10: `MinDps`), Djinn's Mark (what applies a mark; AE9),
  Rat Swarm (rats per target, S12), Card Trick (card rate; S6), Scrap Grenade (whether one target takes each detonation, S16).

## Stage 3 gate rulings (controller, 2026-12-03)

Plan: docs/plans/2026-12-03-ability-pass-stage3.md ("Amendments at the Task 1 gate", where each ruling is given in full);
research: docs/ability-pass/stage3-research.md.

- **G1 Timed conditions:** a cast-started buff or debuff with a duration prop is weighted by the share of time it is up (in a
  fight the seconds its windows cover; elsewhere duration ÷ cooldown). No "low uptime defaults off" rule.
- **G2 Defaults:** AP2 / A137 kept (on when the hero's own cast or hit starts it; off when it needs an enemy action, a
  positioning choice, a revive or a death). Aura of Suffering's T3 amp is on.
- **G3 Stats:** amps are `amp_additive` on the enemy; shreds by absolute value; the wiki's reworked amp categories are not modelled.
- **G4 Flat or percent weapon damage** per the research table; Bloodscent's per-kill stat and Essence Theft are unit-open (out);
  Bloodscent's amp sits behind a context condition on target health.
- **G5 No schema equivalent:** left out with a note (item range and duration, barrier, multishot, evasion, lifesteal, unlimited
  ammo, instant reload, double weapon range, spin-up, Flow State's ramp).
- **G6 Kill and pickup stacks** default to 0 (A141). **G7** No "own rows" scope filter: Time Wall is a default-off build-wide
  timed toggle. **G8** A buff-only ability that gains a modifier becomes `curated`. **G9** Stack defaults: what one cast applies
  when the page says, else 1.
- **G10 Bullet-triggered rows owned by abilities** count as an item's do. **G11** Timed bullet procs (Power Surge, Flight, Full
  Auto, Threadsap) are bullet procs behind a timed toggle; Power Surge fires once per burst.
- **G12 Bullet Dance** is a timed fire-rate and flat-damage buff on Haze's own gun (no weapon-fire form). **G13 Slam Fire:**
  the percent-of-current-health hits only, per shot. **G14 Living Ink:** the empowered bullets' extra stays out (1.2× or 2.2×
  is open); its T2 fire-rate stacks count.
- **G15 Love Bites' bite:** a build-up with a per-target cooldown that starts at each bite. **G16 Fixation:** stacks per bullet
  hit gating flat weapon damage; the T1 spirit hit once per multiple of 20 stacks reached. **G17 Card Trick:** the starting
  hand plus a bullets-only build-up at the body-shot rate (a floor). **G18** Lethal Venom T3's build-up and Essence Theft stay
  out; Djinn's Mark and Scrap Grenade stay `unmodelled`.
- **G19 Floors (M45):** Flow State, Flawless Advance, Aura of Suffering (at `MinDPS`), Rat Swarm (one rat). **G20** Lil Helpers
  is `no_damage` (Rem rev 247553). **G21** Aura of Suffering's `MinDps` key is aliased in the ingest. **G22** Unchanged: Nox
  Nostra bats, Light Eater's mark, Ground Strike T3, Paradoxical Swap T3, Borrowed Decree T3, Boot Kick's bonus, Still Life,
  Alchemical Flask's weapon debuff. **G23** Grapple's weapon bonus refreshes. **G24** Pulse Grenade's amp is a timed stacks
  condition, default 1.

## Channels (weapon locked)

M49 / A157 (2026-12-02): a curated row marked `channel` keeps the hero from shooting for its lock after each cast in the fight.
Each of the 45 curated abilities was checked against its cached wiki section (`show-ability-page.ts`) and the dataset props
(card text and description included). A row is marked only when the page, card or props say it is a channel or that the hero
cannot act; the lock length is a prop, never a guess, and where the page gives no length for part of the commitment, that part is
left out (under-marking). No upgrade lifts a lock on any marked row, so none needs a tier gate.

**Marked (17).** Lock at T0 (T3 where it differs). Ira Domini was added in Stage 2 (gate ruling S20).

| Ability (hero) | Row | Lock | Evidence |
|---|---|---|---|
| Singularity (Dynamo) | `channel` dot | its duration, `AbilityChannelTime` 2.75 s (3.5 s from T2) | `AbilityChannelTime`; R6 channel |
| Combo (Mo & Krill) | `channel` dot | its duration, 2.4 s (3.1 s at T3) | card: "dealing damage during the channel" |
| Storm Cloud (Seven) | `cloud` dot | its duration, 7 s (14 s from T2) | card: "Channel an expanding storm cloud" |
| Hyper Beam (Bebop) | `beam` dot | its duration, 11 s | card: "Channel a powerful torrent" |
| Still Life (Violet) | `sketch` dot | its duration, 2.6 s | `AbilityChannelTime`; page: "Violet can still use items while channeling" |
| Feed The Birds (Baba) | `pigeons` instant | `AbilityChannelTime` 6.5 s | card: "When the channel ends" |
| Baba's Brew (Baba) | `burn` dot | `AbilityChannelTime` 1 s | page: "Baba cannot shoot … while brewing" (the brewing time to the burn is not given; 1 s is the data's channel time) |
| Naptime (Rem) | `wake` instant | `AbilityChannelTime` 1.9 s | card: "When the channel ends" |
| Hotel Guest (Doorman) | `damage` instant | `AbilityChannelTime` 1 s | page: during the channel the Doorman "is restricted from any other action" |
| Borrowed Decree (Graves) | `ghoul_explosion` instant | `AbilityChannelTime` 0.66 s | `AbilityChannelTime` |
| Bashdown (Billy) | `shockwave` instant | `AbilityChannelTime` 0.3 s | page: "a minimum cast time of AbilityChannelTime"; holding longer is not counted |
| Power Slash (Yamato) | `slash` instant | `AbilityCastDelay` 1.4 s | card: "Channel to increase damage over 1.4 seconds" |
| Itani Lo Sahn (Apollo) | `impact` instant | `AbilityCastDelay` 1.5 s | page: "Apollo must channel Itani Lo Sahn for AbilityCastDelay s"; holding to delay is not counted |
| Last Stand (Warden) | `pulses` dot | `AbilityCastDelay` 2 s | page: "while channeling" means the AbilityCastDelay casting period; nothing says Warden cannot shoot while the pulses run |
| Guided Owl (Grey Talon) | `damage` instant | `AbilityCastDelay` 1.5 s | card: "After 1.5s cast time"; the owl flight is channelled (page) but its length is the player's, so it is not locked |
| Paradoxical Swap (Paradox) | `swap` instant | `MinSwapTime` 0.6 s | page: during the swap (~1.25 s) "neither Paradox nor her target(s) are able to perform any actions"; only the shortest swap is locked |
| Ira Domini (Venator) | `stakes` instant | `{ const: 3.6 }` s (A167) | Venator page rev 246620: about 1 s to swap weapons at the start and at the end and about 0.8 s to reload between stakes, no shooting during them; 1 + 2 × 0.8 + 1 (3 stakes). The aiming time between stakes is not locked |

**Checked, not marked.**
- **Life Drain (Lady Geist):** the card says "You can shoot and use other abilities during the drain, but your move speed is
  reduced." No upgrade changes that (T1 DPS, T2 duration, T3 charges and scaling). A tether, not a channel.
- **Burrow (Mo & Krill):** `AbilityChannelTime` is the time underground, and the page lists what can be used while burrowed
  (Scorn, Sand Blast, items), not the weapon; but the counted damage is the spin on surfacing, which the player can trigger at
  any time, so no lock length is fixed by the page. Under-marked.
- **Assassinate (Vindicta):** the page says she can use Crow Familiar and Stake while scoped, but not whether the weapon can
  fire; `TimeToFullCharge` (1 s) is the scope's damage ramp, not a stated commitment. Under-marked.
- **Chimera Mk1 (Danny):** `AbilityChannelTime` 5 s is the jetpack flight; neither card nor page says Danny cannot shoot while
  flying, and the counted explosion follows an overheat whose timing is not modelled.
- **Air Drop (Ivy):** the page says Ivy can reload, cast abilities and use items while flying (the card's "cannot attack" is
  about the lifted ally); the flight length is the player's choice.
- **Shocking Reanimation (Victor):** "unable to move or act during channel", but the counted blast is behind "Victor has just
  revived": the channel is over when it lands, and it starts from Victor's death, not a cast.
- **Serrated Knives (Shiv)** (unmarked at review): only `AbilityChannelTime` (0.2 s) suggests a channel; the page is silent.
  A prop alone is not enough, as for Burrow and Chimera Mk1.
- **Jettison Fuel (Danny)** (unmarked at review): the page's "while Jettison Fuel is being channeled" is about grounded dashes,
  not shooting, and the spray's own weapon damage is not counted yet (AE2), so a lock would only take gun time away.
- **Close The Deal (Danny), Shoulder Charge (Abrams), Granny Long Legs (Baba):** no statement that the hero cannot shoot
  (Granny Long Legs: shooting is interrupted by melee only).
- **The rest** (Living Ink, Threadsap, Pulse Grenade, Strix Salvo (the 1 s aim hold is optional), Luggage Cart, Rend, Mini
  Turret, Malice, Lightning Ball, Crow Familiar, Ground Strike, Vexing Bolt, Leech Therapy, Light Eater, Screwjab Dagger,
  Lethal Venom, Petrifying Bola, Alchemical Flask): no channel prop and nothing on the page or card about a channel or a
  lockout (a `ChannelMoveSpeed` prop alone is the cast move speed of many abilities and is not taken as evidence).

**Not marked (auto)**, rows left as they are: Abstract Landscape (0.6 s), Rallying Charge (0.7 s), Riposte (0.8 s), Death Slam
(2.3 s), Return to Shadows (3 s), Lurking Terrors (7 s), Barrage (2 s), Enchanter's Satchel (1.5 s), Shining Wonder (9999),
Telekinesis (1.25 s) carry `AbilityChannelTime` but are `auto`. Rejuvenating Aurora, Jumpstart and Shadow Transformation
(`no_damage`) and Flight (`unmodelled`) have no rows; Boot Kick, `unmodelled` here before Stage 2, is now curated with
one row (its melee kick).
