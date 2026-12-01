# Assumptions

Places where the wiki is unclear, silent or contradicts itself. Each one:
- is marked `// ASSUMPTION(A<n>):` in code,
- is listed in the `assumptions` of every affected effect or result,
- makes the UI show an **approximate** badge on the numbers it touches.

When the wiki clarifies one, move it into [mechanics.md](mechanics.md) with a citation and delete it here.

| Id | Assumption | Why | Affects |
|---|---|---|---|
| A1 | Multiple weapon damage % sources (items plus investment) **add together** before multiplying base bullet damage. | Weapon Damage shows one "DMG Multiplier" but doesn't say how sources combine. Spirit power % sources multiply, so this could go either way. | All weapon damage |
| A2 | Toxic Bullets bleed is a % of **max** health per second. | The item description says "Max Health"; the Spirit Power page says "based on current health". The item text is newer. | Toxic Bullets |
| A3 | Falloff is linear; raw `FalloffBias` (0.5) is ignored. | The Falloff Range page says linear; the bias is unexplained. | Weapon damage at range, build-up |
| A4 | Investment uses each owned item's **full listed cost**, not the discounted price paid after a component was consumed. Consumed components no longer count. | Items § Investment says "total value of items owned". "Value" is taken to mean the item's listed cost. | Investment bonuses |
| A5 | DoT ticks: `floor(duration / tickInterval)` ticks, the first at `t = tickInterval`, each dealing `dps × tickInterval`. | No wiki page describes tick timing. | Every `dot` / `percent_health` profile |
| A6 | Ability upgrade deltas: numbers **add**; `{Value, Scale}` entries add `Value` to the base and **append** their scales; `Multiply: true` multiplies the value (and its scaling). | The wiki shows upgrades as "+X"; the multiply semantics are inferred from the raw data (Baba Hexing Brew T3 ×1.3333). | All upgraded abilities |
| A7 | Raw item keys `TechPower`, `SpiritPower` and `SpiritPowerInnate` all mean flat spirit power. | Different key names appear across items; no page tells them apart. data-qa compares values against item tooltips. | Spirit power total. Listed on rows but not approximate (verified by tooltip comparison; the engine's `NON_APPROX` has A7) |
| A8 | Hero `SpiritScaling` values are added **per 1 point** of spirit power to the named base stat. When a hero has **both** `roundsPerSecond` and `fireRatePct` (Warden: 0.008 rps and 0.21% per SP, i.e. 0.21% × 3.8095 ≈ 0.008), they're the same effect written twice: apply only `roundsPerSecond`. | The format is inferred from the data, and it reproduces Deadbot's spirit-scaling oracle for every hero once the Warden duplicate is applied once. Haze `ClipSize: 0.5` still needs a check against `Module:StatScaling` when the network allows. | Heroes with spirit-scaling base stats |
| A9 | Headshot rate is blended as an expected value: `(1 − h) × body + h × crit`. | A modelling choice for a single DPS number; the wiki gives per-hit values only. | Weapon DPS with headshot rate > 0 |
| A10 | Fire rate % multiplies `roundsPerSecond`; clip size % multiplies `clipSize` and rounds down. | Not stated on the wiki. | Weapon DPS and sustained DPS |
| A11 | Proc damage per second = `min(hitsPerSecond × procChance, 1 / cooldown) × amount`. | Expected-value model; the wiki doesn't say. | `on_hit_proc` profiles |
| A12 | Target crit reduction enters M7 as `critResist = −critReductionPct`, so a positive reduction lowers crits. | The formula on Weapon Damage uses "(1 + Crit Resist)" without a sign convention. | Headshot damage against targets with crit reduction |
| A13 | An ability's sustained DPS = damage per cast ÷ cooldown. Cast time, travel time and channel time are ignored. | Modelling choice. | Ability `sustainedPerSecond` |
| A14 | Scale types `duration`, `range` and `radius` multiply the value by `(1 + stat%/100)` using `ability_duration_pct` / `ability_range_pct`. `cooldown` and `charge_cooldown` multiply by `(1 − ability_cooldown_pct/100)`. `max_charges` adds `ability_charges`. The scale's `coef` multiplies the stat's effect (it is 1 in practice). | The data tags which values these stats affect, but no wiki page gives the formula. | Durations (DoT totals), cooldowns (sustained DPS), charges |
| A15 | Scale type `power_increase` (boon scaling) adds `coef × boons`. | Scaling page: "Boon scaling properties increase based on the player's boon level"; the formula isn't stated. | Abilities with boon scaling |
| A16 | Scale types `weapon_damage`, `weapon_damage_increase`, `weapon_power`, `melee`, `heavy_melee`, `healing`, `damage` and `parry_cd` are **not applied** yet. The base value is used, and the result is `approximate` with a note naming the unapplied type. | Weapon Damage § Weapon Damage Scaling says these use "Bonus Weapon Damage" but doesn't define it as a number. Better to under-report than invent. | Weapon- or melee-scaling abilities |
| A17 | Melee damage = base × `(1 + 0.5 × weaponDmgPct/100)` × `(1 + meleeDmgPct/100)`. The melee % stat multiplies separately. | M5 gives the 50% weapon damage rule; how melee % items combine with it isn't stated. | Melee sources |
| A18 | Community build stages buy items in the author's order as souls come in, and stop at the first item that isn't affordable yet. Affordability is checked before any sell refund. | Builds list items, not purchase times. | Community build stages (timing only, never the per-hit numbers) |
| A19 | Build sections whose names match `/option\|situational\|alternative\|\balt\b\|swap\|counter\|if /i` are optional and skipped unless the user includes them. | Authors use these sections for alternatives, not purchases. | Community build stages |
| A20 | When all 12 slots are full, the lowest-tier owned item (earliest bought on a tie) is sold for `floor(cost / 2)`. | Not yet confirmed on the wiki's Items page. | Community build stages |
| A21 | In the community API's ability order, `currency_type` 2 is an unlock and 1 is an ability-point spend (`delta` = −tier cost). | Undocumented; inferred from real builds (e.g. build 256053). | Community build stages |
| A22 | Damage amps still follow the pre-2026-11-26 model in M9 (one additive pool, multiplicative and instance amps multiply). | The wiki reworked amps on 2026-11-26 (outgoing / incoming / instance categories; outgoing amps stack diminishingly) but has not published the new formula. | Any number where two or more amps or reductions combine |
| A23 | `heavy_melee_damage_pct` **adds** to `melee_damage_pct`, for the heavy melee source only; the sum then multiplies as in A17: heavy = base × (1 + 0.5 × weaponDmgPct/100) × (1 + (meleeDmgPct + heavyMeleeDmgPct)/100). | Melee Charge and Crushing Fists say heavy-melee abilities benefit from the bonus, but no page says how it combines with the general melee %. Adding is the A17 style. | Heavy melee sources with Melee Charge or Crushing Fists |
| A24 | A build-up's (or an `onTrigger` proc's) triggered effect can't re-trigger while it is active, so triggers per second are capped at 1 / the effect's duration. | The Build-Up page doesn't say whether the meter keeps filling during the triggered effect. | `procDps` for build-up items, and for `onTrigger` procs (Stalker, Spirit Burn). Does not apply to a `refreshOnHit` build-up (Toxic Bullets, M37), which stays up while you fire |
| A25 | An `ability_damage` proc with a threshold fires once per qualifying ability cast (never per hit). Only spirit ability hits count, measured after additive and multiplicative amps. Instance amps and negative resist aren't separated out, and positive resist is ignored. A proc with a cooldown, or an item with a charge-up, fires once per combo. | The Tankbuster page counts negative resist and additive/multiplicative amps but not positive resist or instance amps, and says one proc per charge-up. The engine can't split instance amps from the combined amp factor. | Tankbuster, Mystic Burst, Mystic Reverb (`fullComboDamage`) |
| A26 | An extra cast (Refresher, Echo Shard, Recharging Rush) repeats the full per-use damage of each matching ability, with no cast or travel time. Sustained adds that sum ÷ the item's own cooldown. Echo Shard's cooldown growth from the imbued ability isn't modelled. An extra cast doesn't re-trigger per-cast procs (A25). | The Refresher ruling; the pages don't give timings. | `fullComboDamage` and the `extra_cast` row |
| A27 | Armor Piercer is an expected value: bullets take `(1 − p) × normal + p × (1 + Σ shred/100)`. | The page gives the proc behaviour (resist bypassed, reductions additive), not an averaging rule; E22 ruling. | All bullet-typed damage (the weapon, bullet-type item profiles, procs) with Armor Piercer |
| A28 | Decay-style compounding ignores the non-lethal floor, and the base is the target's health when the DoT starts. The mitigation factor f of one unit of damage (resist, shred, amps, falloff) goes inside the exponent, total = H × (1 − (1 − f × p)^T), because health falls by the damage actually dealt. `compounding` with `of: 'max'` is ignored. | The page says the DoT can't kill; the calculator has one target with a fixed health. | Decay |
| A29 | Ramping DoT: ticks = floor(duration ÷ interval), the first on contact, tick k deals `min(dps + k × increase, cap) × interval`. | The Alchemical Fire page's own totals (384, 50% start, cap from 3.0 s) don't reproduce from the data (390.6); gate ruling: page tick model, data values. | Alchemical Fire |
| A30 | The triggering hit for a % proc is the weapon bullet (bullet and headshot triggers), the light melee hit (melee), or an ability hit (ability_damage): the imbued slot's hit when the item has an `ability_slot` condition (or a `slot_condition` modifier), else the first ability hit. Each is after amps and before mitigation, with no crit. `amountPctOf: 'base_bullet'` takes the % of the hero's base bullet damage (weapon + per-boon, M3) instead, and the proc's own amps then apply. | The pages say "the hit" without choosing one when several could trigger. | `amountPctOfHit` procs (Lucky Shot, Ricochet, Mystic Reverb, Mercurial Magnum) |

Batch 5 assumptions use A40–A59.

| Id | Assumption | Why | Affects |
|---|---|---|---|
| A40 | Express Shot adds one extra bullet per cooldown worth a normal hit plus `ProcBaseAttackDamagePercent`% of base bullet damage (so the bonus adds with weapon damage %, as A1). It can't crit. The first bullet's own bonus on burst weapons, the extra ammo cost, and the alt-fire bonus (`ProcBaseAttackDamagePercentAltFire`) aren't modelled: procs follow the primary weapon. | Gate ruling 4. The page describes bursts and a per-hero table from a module we can't read. | Express Shot |
| A41 | Tesla Bullets / Capacitor `ChainCount` is the most extra targets the shock jumps to; each jump deals the first hit's damage (`BonusPerChain` equals `DamagePerChain` in the data). | Gate ruling ("Max Jumps" label). The engine's extra-target row has one per-target amount. | Tesla Bullets, Capacitor (extra targets) |
| A42 | Toxic Bullets build-up per shot is `BuildUpPerShot` × the hero's `ProcBuildUpRateScale`. The scale is 1 for every hero and isn't in our data, so `BuildUpPerShot` is used as is; spread shots, bursts and splash weapons are treated like single shots. Shots to trigger is approximate. | Gate ruling 5 (Q2). The page's per-hero table comes from a template we can't read, and its Lash example is far from `BuildUpPerShot`. | Toxic Bullets |
| A43 | Stalker's `ProcRadius` is used unscaled, though the page says its close range is affected by Ability Range. | A context condition's threshold is resolved without ability stats (M14). | Stalker |
| A44 | Ricochet: every bullet bounces to the full `RicochetTargets`; each bounce is a non-headshot copy of the main hit at the main hit's distance falloff. Other bullet procs triggering off bounces (and their internal cooldowns) aren't modelled. | The page gives the percentage and the no-headshot rule only. | Ricochet |
| A45 | Siphon Bullets deals `HealthStealPctHero`% of the target's original max health per proc (page: max-health damage), as `pure` damage with resist and amps ignored and falloff on. The max-health reduction from earlier procs, which makes later procs weaker, isn't tracked. | Page notes and gate ruling ("the page wins"). | Siphon Bullets |
| A46 | Retired: replaced by `afterTrigger` (M33). Tankbuster's `CurrentHealthDamage`% is now taken of the health left after the triggering hit. | | |
| A47 | Spirit Snatch's stolen spirit power (`TechPowerGain`) is a build-wide spirit power bonus, so it also raises the item's own spirit damage. | The page says the attack steals spirit power; it doesn't say whether the same hit benefits. | Spirit Snatch |

Batch 6 assumptions use A60–A79.

| Id | Assumption | Why | Affects |
|---|---|---|---|
| A60 | A headshot bonus (Headshot Booster, Headhunter) is flat bullet damage: it follows falloff, can't crit, and isn't scaled by weapon damage % or additive amps. | The pages say it follows falloff; the gate ruled `canCrit: false`; no page says how it meets weapon % or amps (flat values are skipped by additive amps, Damage Amplification § Bugs). | Headshot Booster, Headhunter |
| A61 | Kinetic Dash assumes a dash before each magazine, so both the +25% fire rate and the +6 rounds count in every magazine and in every sustained cycle. | The page says the item has no cooldown and can be refreshed while you have stamina; in reality the rounds last one magazine and the fire rate `AbilityDuration` per trigger, so sustained DPS is slightly over-stated if you do not dash every magazine. | Kinetic Dash |
| A62 | Intensifying Magazine is shown at its full ramp (one full stack by default). The bonus isn't lost on reload while Fire is held. The ramp seconds are stored only. | The page says holding Fire keeps it charging; the ramp's time isn't modelled. | Intensifying Magazine |
| A63 | Retired: replaced by `{ prop, negate: true }` (M1 note). Spellslinger's reload modifier reads `ReloadSpeedMultipler` negated. | | |
| A64 | Cultist Sacrifice's `BonusAbilityCharges` is a count of ability charges, although the data unit says seconds. | The tooltip says "+1 ability charge". | Cultist Sacrifice |
| A65 | Shadow Weave shows the full ambush bonus (stealthed for at least `AmbushBuildUpDuration`), for the whole `AmbushDuration`. | The page says the bonus grows gradually to the full value after 6 s. | Shadow Weave |
| A66 | Rebuttal's `BonusDamagePercent` raises all of the owner's outgoing damage, not weapon or melee damage only. | Gate ruling; neither the tooltip nor the page says which damage it scales. | Rebuttal |
| A67 | Spiritual Overflow is shown as triggered (Overflowing); the time to fill the build-up is ignored. | Gate ruling (your own shots trigger it); the build-up per hero and falloff only change the time to trigger. | Spiritual Overflow |
Batch 7 assumptions use A80–A99.

| Id | Assumption | Why | Affects |
|---|---|---|---|
| A80 | An item effect centred on you (Torment Pulse's pulse, a self-cast Scourge aura) reaches the calculator's target when the input distance is at or below the item's radius prop (`DamagePulseRadius`, `AuraRadius`). The radius does not scale with ability range, and a pulse that hits the nearest two enemies counts one target. | The pages don't say how the radius relates to the calculator's single target; the default distance 0 keeps the effect on. | Torment Pulse, Scourge |

Batch 8 assumptions use A100–A119.

| Id | Assumption | Why | Affects |
|---|---|---|---|
| A100 | Crushing Fists' bullet-resist debuff is at the stack cap for all weapon damage in the combo, including the hits that built it, and stays at the cap after the stun. | The page doesn't say what happens to the stacks after the stun; stacks built by your own melee default to full. | Crushing Fists |
| A101 | A charge-up spirit bonus (Quicksilver Reload, Mercurial Magnum) fires once per combo on the imbued ability's first hit; its fire rate buff is on for the whole fight. The instant reload and the 12 s window aren't modelled. | The pages give the trigger but no combo timing; a charge-up item can't fire more than once without recharging. | Quicksilver Reload, Mercurial Magnum |
| A102 | Lightning Scroll's bonus damage is one proc per combo, on the ultimate; ultimates that count every shot as its own ultimate still count once. | The page describes the per-target rule, not a combo count. | Lightning Scroll |
| A103 | Mercurial Magnum's bullet bonus covers one full magazine per use (M35): every bullet of the clip hits and gets the bonus, and the 12 s `BuffDuration` window is not applied. Sustained = one magazine ÷ the 15 s cooldown. Mercurial Magnum's fire-rate buff is a modifier, so it applies in every sustained cycle, while the bullet bonus covers one magazine per 15 s: the sustained figure pairs the buffed rate with a once-per-15 s bonus (a known mismatch, left as documentation). | The page ends the buff at your next reload; the engine has no timeline, so the magazine is the limit. | Mercurial Magnum |
| A104 | Retired: replaced by `appliesTo: not_ultimate` (M19 note). Diviner's Kevlar's spirit power no longer applies to the ultimate. | | |
| A105 | Mystic Reverb's `MinimumDamage` is the trigger threshold: the imbued ability's hit must reach it for the reverb to fire. | Neither the page nor the tooltip explains the prop; architect gate ruling. | Mystic Reverb |
| A106 | Hunter's Aura is one `stacks` condition: 2 = one enemy hero in range (the doubled effect), 1 = several, 0 = out of range. The radius isn't used to gate it. | A modifier takes one condition, and the page says doubling is a flat double, so two shreds can't be combined. | Hunter's Aura |
| A107 | Arcane Surge's buff is spent on one chosen ability slot per combo (default slot 1), counted on that ability only. | The page says the first cast after the dash-jump uses the buff up; which ability that is, is the user's choice. | Arcane Surge |

Task 14 assumptions use A120–A139.

| Id | Assumption | Why | Affects |
|---|---|---|---|
| A120 | Spirit Burn's accumulated trigger: the whole combo's spirit ability damage lands within `DamageThresholdDuration` (5 s), and the per-target cooldown (`ImmunityDuration`, 20 s) allows one proc per combo. Extra casts (Refresher, Echo Shard) are not included in the accumulated sum. | The page lists only the healing it reduces; the window and cooldown come from the tooltip props, and the calculator has no timeline. | Spirit Burn |

Build optimiser assumptions use A121–A123.

| Id | Assumption | Why | Affects |
|---|---|---|---|
| A121 | Ideal rotation (M38): the weapon fires from t = 0 and every ability, item active and extra cast is used at t = 0 and again as soon as its cooldown allows, with no cast time, travel time, aiming gaps or movement; every cast lands on the target; overlapping casts of a DoT stack; stacks with a stored ramp start at 0 at t = 0 and rise linearly to their cap. Melee, alt fire and extra targets (chains, bounces) are not counted; spin-up weapons fire at full spin from t = 0. | The calculator has no timeline model; the wiki gives cooldowns and durations, not an optimal rotation. | `fightDamage`, fight measure |
| A122 | Effective health ignores healing, lifesteal, barrier and shields (M39), and treats resist above 99% as 99%. | Sustain depends on fight length and playstyle; the data has no flat barrier stat. | `effectiveHp` |
| A123 | Buy order and stage slots follow the souls a stage allows (spec build-optimiser §6.3): items are bought greedily by measure gain per soul within each stage's souls, boons and ability points. | The game has no fixed buy order; stage soul totals come from the levels table. | `buyOrder` (packages/optimiser) |
