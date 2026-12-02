# Item effects: classification of the 78 unmodelled items, plus 34 damage-relevant `no_damage` items (Task 10)

Status: **draft for the architect gate (Task 2 of [the plan](plans/2026-12-01-item-effects.md)).** Written 2026-12-01.
Spec: [specs/item-effects.md](specs/item-effects.md), §2, §6 and §6.1.

## Architect gate rulings (2026-12-01): binding for Tasks 3–9

**Labels.** `toggle_buff` and `melee_bonus` are accepted.

**Shared assumptions**
- **PA4, toggle defaults:**
  - self-triggered buffs are on;
  - buffs that need an enemy action or a heal are off;
  - penalties are off;
  - Fury Trance is off (it silences you).
- **Stacks:** by the same rule as PA4, stacks you build with your own attacks default to full (spec §6.1.5). Stacks
  that need an enemy action, such as Berserker's damage taken, default to 0. Stacks built from headshots default to
  full when the headshot rate is above 0, and 0 otherwise.
- **PA5, your own health:** Hollow Point, Battle Vest and Enchanter's Emblem use one new global toggle,
  `global.self_health_high` ("Your health is above the item thresholds"), default on.
- **PA3:** debuffs your bullets apply are always on, with no toggle.
- **PA6:** heavy melee counts once per combo. E14 is deferred.

**Engine additions**
- **Accepted:**
  - **E1:** context conditions, with ops `lt`, `lte`, `gt` and `gte`, chosen per the page's wording ("beyond" and
    "above" are strict).
  - **E2:** ramp, as `{ perSecond?: ValueRef; secondsToMax?: ValueRef; cap: ValueRef }` with exactly one of
    `perSecond` or `secondsToMax`. Stored only.
  - **E3:** ability filter. A modifier gets optional `appliesTo: { kind: 'ultimate' } | { kind: 'slot_condition';
    condition: string }`, plus a new ConditionDef kind `ability_slot` (value 1–4, default 1), kept in the existing
    conditions record. Project 2 will try every slot.
  - **E4:** `item_cooldown_pct`.
  - **E5:** `reload_time_pct`, applied in the M4 reload formula.
  - **E6:** `heavy_melee_damage_pct`, which adds to `melee_damage_pct` for heavy melee only, as a new assumption.
  - **E7:** proc amount as a % of the triggering hit. `on_hit_proc` gains `amountPctOfHit: ValueRef | null`, the
    percent of the triggering hit's damage after amps and before mitigation, unless the page says otherwise.
  - **E8:** per-profile `rateModel: 'expected' | 'page_chain'`. Tesla Bullets and Capacitor use the page formula; A11
    stays the default.
  - **E9:** ramping DoT, using Alchemical Fire's tick model with the data values.
  - **E10:** compounding current-health DoT (Decay).
  - **E11:** `onTrigger` on `on_hit_proc`.
  - **E12:** ability-damage trigger with a threshold and per-cast counting.
  - **E13:** an `ignoresResist` flag (Tankbuster).
  - **E16:** item durations scale with `ability_duration_pct`, as Superior Duration's tooltip says ("abilities and
    items"). Cite it.
  - **E17:** a periodic pulse with no duration (sustained = per pulse ÷ interval).
- **Rejected:**
  - **E14:** deferred; PA6 is enough.
  - **E15:** a toggle is enough.

**Escalations**
1. **Split Shot:** default 0 stacks, labelled "needs 2+ heroes hit".
2. **Alchemical Fire:** the page's tick model with the data values. The test expects 390.6.
3. **Ballistic Enchantment:** `const: 3`, citing the page. Default 1 stack (single target).
4. **Express Shot:** one empowered bullet per cooldown. Its bonus adds to weapon damage % for that bullet (A1 family),
   it can't crit, and it's approximate, as a new assumption. Burst handling is approximate too.
5. **Toxic Bullets:**
   - **Q1:** use the data (8 ticks, 7.6%).
   - **Q2:** build-up per shot comes from `BuildUpPerShot` × the hero's `ProcBuildUpRateScale` (1 everywhere today),
     as a new assumption. Shots-to-trigger is approximate.
   - **Refresh (final review, controller ruling):** the page says later shots on a bleeding enemy refresh the bleed, so it
     stays up while you fire: `build_up.refreshOnHit` (M37). The build-up row's `perSecond` is the bleed's own per second;
     sustained is that × `min(1, (magazine fire time + bleed duration) ÷ reload cycle)`.
6. **Mystic Reverb:**
   - `MinimumDamage` is the ability-damage trigger threshold (E12), as a new assumption.
   - `MaxHealthDamage` isn't used; a modelNote says why.
   - The item is approximate.
7. **Refresher:** a toggle, "Refresher used in combo", default off. It adds a second cast of each ability to
   `fullComboDamage`, and sustained adds the per-use sum ÷ its cooldown prop.
8. **Return Fire:** stays `unmodelled`, with a modelNote ("damage depends on incoming damage; project 2"). This is a
   documented exception.
9. **Witchmail:**
   - (1) The incoming-damage part is deferred, like Return Fire (modelNote).
   - (2) `CooldownReduction` isn't applied: no tooltip or page supports it. The modelNote says so.
   - Its other effects are curated.

**Least-sure items, decided**
- **Headshot Booster and Headhunter:** `canCrit: false`, as a new assumption.
- **Tesla Bullets:** `ChainCount` = maximum extra targets, as a new assumption.
- **Shadow Weave:** the 50% applies to weapon damage; spirit power is flat +25 (Lang).
- **Kinetic Dash and Mercurial Magnum:** one magazine per trigger; sustained uses one magazine per cooldown, as a new
  assumption.
- **Diviner's Kevlar:** its after-ult spirit power doesn't apply to that ult's own cast, as a new assumption.
- **Stalker:** the radius doesn't scale with ability range, as a new assumption.

**Spec corrections, accepted from this table:**
- Silencer and Inhibitor are no_damage.
- Spiritual Overflow is triggered by shooting.
- Opening Rounds is a target-health bonus. The "first bullets of a magazine" pattern is dropped.

**Scope additions**
- **Task 10:** the ~18 auto-`no_damage` items that change your damage are added: fetched, classified and batched
  under these rulings.
- **Task 11:** the damage-relevant unit fixes listed in "Data observations" go into `UNIT_BY_KEY`.

**Exceptions:** Return Fire and the incoming-damage part of Witchmail are the only documented exceptions to "curated
or no_damage".

### Task 10 gate rulings (2026-12-01)

**Engine additions**
- **E18 accepted:** `requires: 'headshots' | 'spirit_damage'` on a modifier.
  - `headshots` is on when `combat.headshotRate > 0`, as the headshot-stack ruling has it.
  - `spirit_damage` is on when the build has any spirit-damage source.
- **E19, E20 and E21 accepted.** E21 generalises E13 into the flags `ignoresResist` and `ignoresAmps`.
- **E22 accepted (Armor Piercer):**
  - A proc bullet uses an effective bullet resist of −(sum of shred): positive resist is ignored and shred still
    applies.
  - Non-proc bullets are unchanged.
  - The expected value at the proc chance is a new assumption.
- **E23 rejected.** Focus Lens is modelled as below instead.

**Escalations**
1. **Armor Piercer:** as in E22.
2. **Focus Lens:** a toggle ("Focus Lens active"), default off. While on:
   - a +35% post-mitigation damage amp on all your damage, modelled as `amp_multiplicative` under A22;
   - its spirit-resist reduction applies.

   Cite Damage Amplification rev 246656, "Post-Mitigation Amplifiers". This isn't an echo.
3. **Rebuttal:** +30% on all outgoing damage, as `amp_additive` under A22, behind a toggle, default off (it needs a
   parry, an enemy action). Cite Damage Amplification rev 246656, "Outgoing Amplifiers". The parried-damage return is
   out of scope.
4. **Recharging Rush:** a toggle, default off, through E20 with the charged filter (E19), as with Refresher.

**Judgement calls**
- **Glass Cannon:** overruled. Kill stacks default to **0**: kills aren't part of a single fight. `BonusClipPerKill`
  stays unused.
- **Escalating Exposure:** overruled. It's `amp_additive` (A22), scope spirit, with stacks defaulting to full (you
  build them with your own spirit damage). The amp page lists it as an incoming amp, not an instance amp.
- **Accepted:** Echo Shard (as Refresher), Siphon Bullets (the page wins: max-health damage), unused
  `DiminishingMultiplier` (with a modelNote), Hunter's Aura's radius not scaling, Cheat Death.

## How this table was made

- **Pages:** each item's wiki page at the revid in `data/item-pages.json` (fetched 2026-11-30T23:49Z), read from the
  ingest cache with `packages/ingest/scripts/show-item-page.ts <item_key> [--props]`.
- **Values and tooltip text:** `data/dataset.json` (Data:ItemData / Data:ItemCards) and `Data:Lang en.json`
  rev 246781. Most item pages carry only notes; the effect text itself is the tooltip, which comes from those data
  pages. Lang also gives each prop's label, its `%`/`s`/`m` postfix and its condition text ("within Range",
  "after proc"). Those settle units the ingest had to guess (see "Data observations").
- **Rule used:** the page decides *how* an effect works, the data decides the *values*. Where neither settles a detail,
  the row proposes an assumption. Rows are marked `escalate` only when something needs a decision about what is true
  or what is in scope:
  - a page note that contradicts the data values;
  - a value or limit that exists only on the page;
  - an effect whose meaning the sources leave open;
  - damage that depends on something the calculator doesn't model, such as incoming damage.

  Effects with clear semantics that the engine can't express yet are **not** escalated; they get an engine need
  instead, listed at the end. The gate rules on both.
- **Scope rule (spec §6.1.8):** only what changes the build owner's own damage. Healing, lifesteal, barriers, resists,
  slows, stuns, silences, movement and ally buffs are left out of each row's "props used".

### Pattern vocabulary: two proposed additions

The brief's pattern list has no entry for two common shapes, so these rows use two extra labels. Both are flagged for
the gate:
- **`toggle_buff`:** a timed or triggered buff on yourself, such as fire rate after a dash or spirit power after an
  active. It uses the existing `toggle` condition, so it needs no engine work. Only its default needs a ruling (PA4).
- **`melee_bonus`:** a heavy-melee-only damage bonus with a cooldown (Melee Charge, Crushing Fists). It needs
  `new_stat:heavy_melee_damage_pct` (E6).

### Proposed shared assumptions (referenced as PA1–PA10 in the rows)

| Id | Proposed text |
|---|---|
| PA1 | A conditional weapon-damage bonus whose prop name contains `WeaponPower` or `BaseAttackDamagePercent` is a weapon damage **percent**. Lang gives it a `%` postfix, and the Cultist Sacrifice page calls such a prop a simple damage multiplier that stacks through the Weapon Damage formula. It adds into the weapon damage % pool (as A1), so it reaches melee at 50% (M5). |
| PA2 | Thresholds are inclusive at the boundary: on at exactly the range or health threshold. The tooltips say "within", "beyond" and "above", and no page says what happens at exactly the threshold. |
| PA3 | A debuff that your own bullets apply and refresh (resist shred, amps) counts as always on while you fire at the target. The delay before the first hit is ignored. No toggle. |
| PA4 | Default for `toggle_buff` conditions: **on** when you trigger the buff yourself (an active, a toggle item, a dash, a reload, an ability cast). **Off** when it needs an enemy action or a heal, or when it is a penalty. Labelled "assumes active" or "assumes inactive". Duration and cooldown are stored for project 2's uptime model. |
| PA5 | Hollow Point, Battle Vest and Enchanter's Emblem share one global toggle, "You are above 65% health", default **on**. Their tooltips are about *your* health, not the target's. All three read `LifeThreshold` = 65. |
| PA6 | A melee-triggered proc counts once per heavy melee in `fullComboDamage`. It has no per-second rate, because the engine has no melee hit rate. |
| PA7 | A proc that no page says falls off with distance has no falloff. |
| PA8 | Item duration props are lengthened by ability duration %, the same way as ability durations (A14). Superior Duration's tooltip says "abilities and items", and the Toxic Bullets and Alchemical Fire pages say duration items extend them. |
| PA9 | An imbue or "next ability" bonus applies to one chosen ability slot (E3). |
| PA10 | A stack condition is at full stacks by default (spec §6.1.5). Rows note where full stacks need something the default inputs rule out, such as headshots at a 0 headshot rate. |

### Data observations (for the ingest owner; nothing here was changed)

- **Units the ingest guessed differently from Lang.** These matter for the curated values, because the curation picks
  the stat and so the unit:
  - `%`, though the dataset says `flat`: `CloseRangeBonusWeaponPower`, `LongRangeBonusWeaponPower`,
    `WeaponPowerPerStack`, `WeaponDamagePerStack`, `AmbushBonusWeaponDamage`, `BonusHeavyMeleeDamage`,
    `CurrentHealthDamage` (Tankbuster), `BulletsBonusMagicDamage` (Mercurial Magnum, "Base Bullet Damage %"),
    `MaxHealthDamage` (Mystic Reverb), `TechDamageReduction` (Silencer).
  - `%`, though the dataset says `seconds`: `CooldownReduction` (Compress Cooldown, Superior Cooldown, Transcendent
    Cooldown, Enchanter's Emblem, Spellslinger), `ItemCooldownReduction` and `UltimateCooldownReduction`.
  - `%`, though the dataset says `unknown`: `FireRateBonus` (Surge of Power), `ActiveBonusFireRate` (Fury Trance),
    `ReloadSpeedMultipler` (Spellslinger) and `EnemyLifeThreshold` / `LifeThreshold`.
  - Seconds, though the dataset says `unknown`: `ShootDurationForMax`.
  - One outside damage: Colossus `BonusBaseHealth` is `%` in Lang, but it's applied today as flat `max_health`.
- **Intensifying Magazine:** its innate section lists `BaseAttackDamagePercent`, but the prop isn't in the item's data.
- **Outside these 78 rows (Task 10):** the other 78 items were auto-classified `no_damage`. Task 10 listed the ones
  with damage-looking props that no modifier uses (`packages/ingest/scripts/list-damage-candidates.ts`: 39 items),
  fetched 34 of them (the 39 minus the 9 with only radius, stamina or cooldown-on-others props that the tooltips show
  to be non-damage, plus Armor Piercer, Lifestrike, Melee Lifesteal and Golden Goose Egg), and added them as rows
  (Task 10). The 9 candidates not fetched are Knockdown, Vortex Web, Extra Stamina, Stamina Mastery, Healing Nova,
  Guardian Ward, Divine Barrier, Indomitable and Rescue Beam: their props are radius multipliers, stamina, heals,
  barriers or cooldown-on-others, and their Lang descriptions confirm no damage.
- **More unit fixes (Task 10), for `UNIT_BY_KEY`:** `%` in Lang though the dataset says unknown: `MagicIncreasePerStack`,
  `ActivatedFireRate`, `FervorFireRate`, `LowHealthThreshold`, `ActiveBonusFireRate`, `FireRatePerKill`,
  `DeathImmunityDamageReduction`, `CooldownReductionOnChargedAbilities`, `CooldownBetweenChargeReduction`. `%`, though
  the dataset says flat: `HealthStealPctHero` (Siphon Bullets). `%`, though the dataset says seconds:
  `ImbuedCooldownMultiplier`. Flat spirit power (no postfix in Lang): `BonusSpiritForChargedAbilities`.

## Classification table

Columns:
- **Pattern** may hold several labels.
- **Props used** are prop keys on the item in `data/dataset.json`; "—" means none.
- **Basis / reason** paraphrases the page statement that justifies the pattern. For `escalate` rows it holds the
  question for the architect.
- **Batch** is the proposed curation task (5–8).

| key | name | revid | pattern | props used | summary | engine need | assumptions needed | basis / reason | batch |
|---|---|---|---|---|---|---|---|---|---|
| upgrade_close_range | Close Quarters | 204425 | context_distance | CloseRangeBonusWeaponPower, CloseRangeBonusDamageRange | Bonus weapon damage % while the target is within a set distance. | context | PA1, PA2 | The page has no effect notes. The tooltip (Lang) marks the bonus as `%`, with the condition "within Range". Context condition: distance ≤ range. Default distance 0, so on. | 6 |
| upgrade_headshot_booster | Headshot Booster | 204468 | on_hit_proc, headshot_bonus | HeadShotBonusDamage, AbilityCooldown, ProcChance | A headshot on a hero adds flat bonus weapon damage, at most once per cooldown. | none | Proposed: the bonus isn't scaled by weapon damage % (flat, M3) and isn't multiplied by the crit multiplier (`canCrit: false`; the page doesn't say). | Page: the bonus is reduced by falloff; it only works on heroes; with shotguns the centre pellet must headshot. Trigger `headshot` per spec §6.1.4. | 6 |
| upgrade_active_reload | Active Reload | 204409 | toggle_buff | BonusFireRate, AbilityDuration, AbilityCooldown | A well-timed reload gives a short fire-rate buff; the item then goes on cooldown. | none | PA4 (on) | Page: the cooldown starts only when the buff triggers; the timing window is fixed. | 6 |
| upgrade_intensifying_clip | Intensifying Magazine | 245040 | ramping_stacks | BaseAttackDamagePercentAtMaxDuration, ShootDurationForMax | Weapon damage % climbs from zero to a maximum while you hold fire, reaching it after a set time. | ramp | Default: full bonus (PA10). Proposed: the bonus isn't lost on reload while fire is held (the page only says holding Fire keeps it charging). The ramp is "seconds to max", which `perSecond` can't hold as a ValueRef (see E2). | Page (Mechanics): the bonus ramps from 0 to the max prop while Fire is held and the weapon is firing. | 6 |
| upgrade_kinetic_sash | Kinetic Dash | 204484 | toggle_buff | BonusFireRate, BonusClipSize, AbilityDuration | A dash-jump gives fire rate and extra ammo until your next reload, up to a time cap. | none | PA4 (on). Proposed: the extra ammo applies to one magazine only, so sustained DPS uses it for the first clip (or ignores it; ruling). | Page: no cooldown; it can be refreshed while you have stamina. | 6 |
| upgrade_long_range | Long Range | 204490 | context_distance | LongRangeBonusWeaponPower, LongRangeBonusWeaponPowerMinRange | Bonus weapon damage % when the target is beyond a minimum distance. | context | PA1, PA2. Off at the default distance (spec §6.1.2). | Page trivia: the only melee it can boost is Viscous's Puddle Punch, so the bonus works on weapon-type damage at range. Lang condition: "beyond Range". | 6 |
| upgrade_melee_charge | Melee Charge | 204496 | melee_bonus | BonusHeavyMeleeDamage, AbilityCooldown | Your next heavy melee on an enemy deals a % more damage, once per cooldown. | new_stat:heavy_melee_damage_pct | Proposed: it adds to melee damage % for heavy melee only (A17 style). PA6: once per combo. | Page: heavy-melee-scaling abilities also benefit from the passive. Lang marks `BonusHeavyMeleeDamage` as `%`. | 8 |
| upgrade_crackshot | Mystic Shot | 204504 | on_hit_proc | ProcBonusMagicDamage, AbilityCooldown | Every few seconds your next shot fires an extra bullet that deals spirit damage. | none | PA7 (no falloff). The proc cooldown is `AbilityCooldown` (the tooltip's 8 s); `ProcCooldown` (1 s) isn't used. | Page: the extra bullet is created when you fire; it can't crit; it lands before your normal bullets; a miss still starts the cooldown. | 5 |
| upgrade_pristine_emblem | Opening Rounds | 204512 | context_target_health | BaseAttackDamagePercentBonus, EnemyLifeThreshold | Bonus weapon damage % against targets above a health threshold. | context | PA1, PA2. Default target health 100%, so on. | The page has only trivia; the tooltip decides. It is a target-health condition, not "first bullets of a magazine" (spec §6 left that open). | 6 |
| upgrade_tech_defense_shredders | Spirit Shredder | 204553 | shred | TechArmorDamageReduction, DebuffDuration | Your bullets put a spirit-resist reduction debuff on the target. | none | PA3 | Page: the debuff can also be applied by melee and by melee-type abilities. | 8 |
| upgrade_split_shot | Split Shot | 204556 | escalate, ramping_stacks, toggle_buff | WeaponDamagePerStack, MaxStacks, WeaponDamageBonusDuration, BulletSplitShot, BonusShotsDuration, AbilityCooldown | The active splits each shot into several. A target can only be hit once per shot, so single-target damage doesn't rise. Hitting two or more heroes with one shot gives stacking weapon damage %. | none (stacks) | Proposed: the stack default is 0, not full; PA1. | **Question:** the stacks need 2+ heroes hit per shot, which a single-target calculator never sees. Is the default 0 stacks (proposed), or full stacks per §6.1.5? The multishot itself adds nothing on one target. Page: each target is hit once per multishot; stacks come only from heroes. | 6 |
| upgrade_weapon_backstabber | Stalker | 204557 | on_hit_proc, context_distance, shred | DPS, AbilityDuration, TickRate, ProcRadius, BulletResistReduction, DebuffDuration, AbilityCooldown | Dealing weapon damage at close range opens a wound once per cooldown. The wound is a spirit DoT plus a bullet-resist reduction for a few seconds. | context; other:proc_triggers_dot (E11) | The DoT uses `AbilityDuration` and the shred uses `DebuffDuration` (both 5 s). Proposed: `ProcRadius` grows with ability range (the page says so, but the prop carries no range scale). | Page: close range is affected by Ability Range; it triggers on melee; its damage triggers on-spirit-damage effects. | 5 |
| upgrade_thermal_detonator | Alchemical Fire | 221885 | escalate, active_dot, shred | DPS, DPSIncrease, DPSMax, AbilityDuration, TickRate, BulletArmorReduction, AbilityCooldown | A thrown flask makes an area whose spirit DPS rises each tick up to a cap, and which lowers bullet resist. | other:ramping_dot (E9) | PA8. Proposed: the ticks are instant on contact, then every 0.5 s (from the page). | **Question:** the page notes don't reproduce from the data. Page: 384 total with the item's own +10 SP; 10 instances; 50% of max DPS at the start; max DPS from 3.0 s. Data at 10 SP: start 47, +7.4 per tick, cap 99. That starts at 47.5% of max, reaches the cap at 4.0 s and totals 390.6. Use the page's tick model with data values, and test against 390.6 (proposed)? | 7 |
| upgrade_bulletshredimbue | Ballistic Enchantment | 244360 | escalate, ramping_stacks, ability_bonus | WeaponPowerPerStack, AbilityDuration, TechRangeMultiplier | The imbued ability gets more range. Each unique hero it damages gives a weapon damage % stack for a while. | ramp; ability_filter (range only, no damage effect) | PA1; the range part has no damage effect. | **Question:** the hero stack cap of 3 is only on the page ("not listed"), not in the data. May it be `const: 3` citing the page? Against one target only one hero is unique: is the default 1 stack (proposed) or full (3)? | 6 |
| upgrade_berserker | Berserker | 245437 | ramping_stacks | WeaponPowerPerStack, MaxStacks, DamageToStack, DamageDuration | Taking damage builds weapon damage % stacks up to a cap; each new stack refreshes them all. | ramp (not derivable: the rate comes from damage taken) | PA1, PA10 (full stacks, +70% at the cap). `ramp` stays unset; it would need an incoming-DPS model. | Page: new stacks refresh all existing stacks; stacks count damage before resists. | 6 |
| upgrade_blood_tribute | Blood Tribute | 204419 | toggle_buff | BonusFireRate | A toggle that drains your own health for fire rate. | none | PA4 (on) | Page: it has no cooldown or duration and can be switched on and off freely. | 6 |
| upgrade_non_player_bonus_sacrifice | Cultist Sacrifice | 218993 | toggle_buff, cooldown_duration | BaseAttackDamagePercent, BonusAbilityCharges, AbilityDuration, AbilityCooldown | Consuming an NPC gives a long buff: weapon damage % (grows with boons), +1 ability charge and more range. | none | PA4 (on); A15 for the boon scaling; `BonusAbilityCharges` is a count (the data says seconds). The NPC-only bonuses are out of scope. | Page: the buff survives death; its NPC `WeaponPower` bonus is a plain weapon damage multiplier (the basis of PA1). | 6 |
| upgrade_express_shot | Express Shot | 204451 | escalate, on_hit_proc | ProcBaseAttackDamagePercent, AbilityCooldown, ProcAmmoConsumed | Every few seconds your next attack fires twice with a big weapon damage % bonus; neither shot can crit; it uses extra ammo. | other:proc_amount_pct_of_hit (E7) | — | **Question:** what is the formula? The page describes bursts (first burst: only bullet 1 gets the bonus; second burst: every bullet does) and has a per-hero table from a module we can't read. Does the bonus add to weapon damage % (A1) or multiply the shot? Does a single-shot weapon get the bonus on both shots? | 5 |
| upgrade_headhunter | Headhunter | 204472 | on_hit_proc, headshot_bonus | HeadShotBonusDamage, AbilityCooldown, ProcChance | Like Headshot Booster with a larger bonus that grows with boons, plus a heal. | none | As Headshot Booster; A15. | Page: the bonus is reduced by falloff; shotgun centre pellet; heroes that can't crit can't buy it. | 6 |
| upgrade_dps_aura | Heroic Aura | 205023 | toggle_buff | BonusFireRate, AbilityDuration, AbilityCooldown | The active gives you and nearby allies fire rate and speed for a few seconds. | none | PA4 (on). The ally part is out of scope. | Page: the active also affects turrets; several copies don't stack. | 6 |
| upgrade_hollow_point_rounds | Hollow Point | 204474 | toggle_buff, shred | BaseAttackDamagePercent, BulletArmorReduction, DebuffDuration, LifeThreshold | While **you** are above a health threshold: bonus weapon damage %, and your bullets lower the target's bullet resist. | none | PA5, PA1, PA3 | The page has only a rename note. The tooltip conditions on your own health; spec §6 listed this item under target health. | 6 |
| upgrade_close_quarter_combat | Point Blank | 204517 | context_distance | CloseRangeBonusWeaponPower, CloseRangeBonusDamageRange | A bigger Close Quarters: bonus weapon damage % within a set distance. | context | PA1, PA2 | The page lists melee damage sources only. Lang condition: "within Range". | 6 |
| upgrade_cloaking_device_active | Shadow Weave | 222386 | toggle_buff | AmbushBonusWeaponDamage, AmbushBonusTechPower, AmbushDuration, AmbushBuildUpDuration, AbilityCooldown | The active is stealth. Attacking from it starts an ambush buff (weapon damage % and flat spirit power) that grows over the stealth time and lasts briefly. | none (ramp optional) | PA4 (on, at full ambush: stealthed for at least `AmbushBuildUpDuration`). | Page: the bonus grows gradually and is full after 6 s. Its words "the full 50%" fit the weapon damage %; Lang gives the spirit power as flat +25. | 6 |
| upgrade_sharpshooter | Sharpshooter | 204537 | context_distance | LongRangeBonusWeaponPower, LongRangeBonusWeaponPowerMinRange | A bigger Long Range. | context | PA1, PA2. Off at the default distance. | The page is empty apart from the infobox; the tooltip decides. | 6 |
| upgrade_spellslinger_headshots | Spirit Rend | 204549 | shred, ramping_stacks, headshot_bonus | TechArmorDamageReduction, MagicResistReduction, MaxStacks, DebuffDuration, ProcCooldown | Bullets put a spirit-resist debuff on the target. Each headshot (at most one per short cooldown) adds a stack of extra reduction, up to a cap. | none | PA3 for the base debuff. PA10: full stacks by default, though the default headshot rate is 0. The ramp would be min(headshots per second, 1/`ProcCooldown`). | Page: base and stacked debuffs multiply as 1 − (1 − base)(1 − per-stack × stacks), which is M8 with a stacks modifier. New stacks refresh all; spread-shot headshots count. | 6 |
| upgrade_chain_lightning | Tesla Bullets | 245434 | on_hit_proc | DamagePerChain, BonusPerChain, ProcChance, ProcCooldown, ChainCount | Bullets have a chance to shock the target with spirit damage, at most once per short cooldown; the shock jumps to nearby enemies. | other:proc_rate_formula (E8); other:extra_target_amount (E7) | Falls off with distance (page). `ChainCount` (Lang "Max Jumps") is the extra target count; `BonusPerChain` ("Damage on Jump") is the per-jump damage. | Page: shocks are spirit damage reduced by falloff. Procs per second = fire rate ÷ floor(fire rate × cooldown + 1/chance), which differs from A11. | 5 |
| upgrade_toxic_bullets | Toxic Bullets | 218362 | escalate, build_up, percent_health | BuildUpPerShot, DotHealthPercent, DotDuration, TickRate | Bullets build a meter; when it fills, the target bleeds a % of max health per second for a few seconds. | none (if resolved) | A2, A5, PA8 | **Question 1:** the page's numbers are stale against the data. Page: about 1.2% per tick, 6 ticks, 7.5% total. Data: 1.9%/s for 4 s every 0.5 s, so 0.95% per tick, 8 ticks, 7.6% total. Use the data (proposed)? **Question 2:** the page says build-up per shot differs per hero, through a template whose source isn't in our data (all `ProcBuildUpRateScale` = 1). Its Lash example (45.9% per 3-round burst, about 15% a bullet) is far from `BuildUpPerShot` 1.28, so the engine's shots-to-trigger could be badly off. Where does the per-hero value come from? Also: pellets share one shot's build-up, and burst weapons build per bullet. | 5 |
| upgrade_capacitor | Capacitor | 241876 | on_hit_proc, active_instant | DamagePerChain, BonusPerChain, ProcChance, ProcCooldown, ChainCount, Damage, AbilityCooldown | Tesla-style passive shocks, plus an active projectile that deals flat spirit damage (and slows and silences movement). | other:proc_rate_formula (E8) | As Tesla Bullets; the active counts once in the combo. | Page: the same procs-per-second formula as Tesla; shocks are spirit damage. | 5 |
| upgrade_crushing_fists | Crushing Fists | 204432 | melee_bonus, shred, ramping_stacks | BonusHeavyMeleeDamage, AbilityCooldown, BulletResistReduction, MaxStacks, DebuffDuration, HeavyMeleeMultiplier | Next heavy melee does a % more damage (with a cooldown). Melee hits stack a bullet-resist debuff (heavy melee counts double), stunning at the cap. | new_stat:heavy_melee_damage_pct; other:melee_light_heavy (E14) | PA10: full stacks (6 × 5%) by default. Proposed: the debuff stays at the cap after the stun (the page doesn't say). | Page: heavy-melee-scaling abilities benefit; melee abilities add 1 stack, heavy-melee abilities 2. | 8 |
| upgrade_critshot | Lucky Shot | 238850 | on_hit_proc | CritDamagePercent, ProcChance | Each bullet has a chance to add bonus damage equal to its own non-crit damage; the bonus can't crit. | other:proc_amount_pct_of_hit (E7) | none beyond A11. | Page: the bonus equals the bullet's damage after modifiers, except the crit multiplier. It isn't a weapon-damage stat. On average it multiplies weapon DPS by 1.25. | 5 |
| upgrade_ricochet | Ricochet | 241902 | on_hit_proc | RicochetDamagePercent, RicochetTargets | Bullets bounce to a few nearby enemies for a % of the original damage. The main target is unchanged; the bounce damage is an extra-target row. | other:proc_amount_pct_of_hit (E7) | Proposed: bounces use non-headshot damage. | Page: bounces can't headshot; they apply bullet procs, but internal cooldowns stop double triggers. | 5 |
| upgrade_proc_silence | Silencer | 204535 | no_damage | — | A bullet build-up silences the target, and a debuff lowers the target's outgoing spirit damage. | none | — | **Reason:** a silence and a cut to the enemy's damage don't change your damage (survivability is project 2). Spec §2 named Silencer as a build-up example; its build-up only triggers the silence. | 8 |
| upgrade_enchanted_holsters | Spellslinger | 246606 | ramping_stacks | BonusFireRate, ReloadSpeedMultipler, MaxStacks, BuffDuration | Casting abilities or items in combat gives stacking fire rate and faster reload. | ramp; new_stat:reload_time_pct | PA10 (full: 6 stacks). Proposed: `ReloadSpeedMultipler` is −% reload time per stack (Lang "Reload Time %"). | Page: the stacks need combat; the in-game stat pop-up wrongly shows the bonus with no stacks, which confirms it is per stack and conditional. | 6 |
| upgrade_tech_overflow | Spiritual Overflow | 204558 | build_up, toggle_buff | BuildUpPerShot, BonusFireRate, BonusSpirit, AbilityDuration | Shooting heroes fills a meter; when full, you gain fire rate and flat spirit power for a while. | other:build_up_triggers_buff (E15), or plain toggle | PA4 (on). The per-hero build-up question is the same as Toxic Bullets Q2 (it only affects time to trigger). | Page: build-up differs per hero, is reduced by falloff and counts a melee as one shot; no re-trigger while active. Spec §6 listed it as an ability-damage proc, but the data says shooting heroes. | 6 |
| upgrade_magic_burst | Mystic Burst | 218807 | on_hit_proc, ability_bonus | Damage, MinimumDamage, AbilityChargeUpTime | Charges up over time. The next spirit-damage ability hit above a base-damage threshold adds flat bonus spirit damage. | other:ability_proc_threshold (E12) | Proposed: one proc per charge-up per combo, on every hero hit by that cast. | Page: charge-up, so cooldown reduction doesn't apply. The threshold uses the hit's base damage before amps and resists. Only spirit damage triggers it. It hits all heroes in that cast. | 5 |
| upgrade_magic_reach | Mystic Expansion | 204502 | no_damage | — | Imbue: one ability gets more range and radius. | none | — | **Reason:** range and radius don't enter any damage value the engine computes. The page has only rename trivia. | 8 |
| upgrade_acolytes_glove | Spirit Strike | 204555 | on_hit_proc, shred | SpiritDamage, TechArmorDamageReduction, AbilityDuration, AbilityCooldown, LightMeleeCooldownMult | Melee hits on heroes add spirit damage and a spirit-resist debuff, once per cooldown (longer after a light melee). | other:melee_light_heavy (E14) | PA6. The debuff is a toggle, default on (it follows the combo's heavy melee). | Page: melee-damage abilities trigger it and count as light melee unless noted. | 5 |
| upgrade_arcane_surge | Arcane Surge | 204410 | ability_bonus, toggle_buff | SpiritPower, BonusAbilityDurationPercent, AbilityDuration | After a dash-jump, your next ability cast gets bonus spirit power, duration and range. | ability_filter (E3) | PA9; PA4 (on). | Page: the first cast uses up the buff; items and passive abilities don't benefit; the bonus is fixed at cast time; the spirit power lasts the ability's whole duration. | 8 |
| upgrade_cold_front | Cold Front | 228955 | active_instant | Damage, AbilityCooldown | An expanding ice wave deals spirit damage (and slows). | none | — | Page: the damage lands when the wave reaches the target. | 7 |
| upgrade_magic_tempo | Compress Cooldown | 204429 | cooldown_duration, ability_bonus | CooldownReduction | Imbue: one ability gets a % cooldown reduction. | ability_filter (E3) | PA9; the value is `%` (Lang), not seconds. | Page: imbuing Sinclair's copy ability doesn't cut copied ultimates. | 8 |
| upgrade_arcane_extension | Duration Extender | 204438 | cooldown_duration, ability_bonus | BonusAbilityDurationPercent | Imbue: one ability gets a % longer duration. | ability_filter (E3) | PA9 | The page is empty apart from the infobox; the tooltip decides. | 8 |
| upgrade_soaring_spirit | Improved Spirit | 204480 | no_damage | — | Innate stats only: spirit power (already applied), health and sprint speed. | none | — | **Reason:** the flat spirit power is already a modifier. What's left is health and movement. The page is empty. | 8 |
| upgrade_quick_silver | Quicksilver Reload | 204516 | ability_bonus, on_hit_proc, toggle_buff | Damage, BonusFireRate, BuffDuration, AbilityChargeUpTime | The imbued ability charges up. When cast, its first damaging hit adds spirit damage, and you reload and get fire rate for a fixed time. | ability_filter (E3) | PA9; PA4 (on). The reload isn't modelled. | Page: charge-up, so no cooldown reduction. The bonus lands on the imbued ability's first weapon or spirit damage. The buff lasts a fixed 12 s. | 8 |
| upgrade_rupture | Decay | 238812 | active_dot, percent_health | DotHealthPercent, AbilityDuration, TickRate, AbilityCooldown | A targeted active deals a % of the target's **current** health each second, non-lethally, for a long duration. | other:compounding_current_health_dot (E10) | Proposed: the non-lethal floor is ignored in totals. PA8. | Page: total = 1 − (1 − rate)^duration of current health, which compounds. The engine's `percent_health` (`of: current`) would give rate × duration. It also triggers Spirit Burn. | 7 |
| upgrade_tech_range | Greater Expansion | 204463 | no_damage | — | More range and radius for abilities and items. | none | — | **Reason:** range and radius only. Optionally add an `ability_range_pct` modifier for display (no damage effect). | 8 |
| upgrade_targeted_silence | Silence Wave | 221881 | active_instant | Damage, AbilityCooldown | An expanding projectile deals spirit damage on impact (and silences). | none | — | Page: only projectile speed and a rename note. | 7 |
| upgrade_spirit_snatch | Spirit Snatch | 241715 | on_hit_proc, shred, toggle_buff | SpiritDamage, TechArmorDamageReduction, TechPowerGain, AbilityDuration, AbilityCooldown, LightMeleeReduction | Melee hits on heroes add spirit damage, take spirit resist from the target and give you spirit power, once per cooldown. Light melee is weaker. | other:melee_light_heavy (E14) | PA6. The steal is a toggle, default on (from the combo's heavy melee). | Page: melee-damage abilities trigger it; hitting several heroes steals from each; a later light melee re-applies the heavy-melee effects. | 5 |
| upgrade_cooldown_reduction | Superior Cooldown | 204560 | cooldown_duration | CooldownReduction | A % cooldown reduction for your abilities. | none (`ability_cooldown_pct`) | The value is `%` (Lang), not seconds. | Page: it applies to cooldowns already running. | 8 |
| upgrade_imbued_duration_extender | Superior Duration | 204563 | cooldown_duration | BonusAbilityDurationPercent | A % longer duration for abilities and items. | other:item_duration_scaling (E16) | PA8 | Page: ability duration lengthens abilities, items, buffs and debuffs, except fixed-amount heals. | 8 |
| upgrade_magic_storm | Surge of Power | 204567 | ability_bonus, toggle_buff | ImbuedTechPower, FireRateBonus, MovementSpeedBonusDuration, AbilityCooldown | Imbue: one ability gets permanent spirit power. Casting it gives fire rate (and speed) for a while, with a cooldown. | ability_filter (E3) | PA9; PA4 (on). `FireRateBonus` is `%` (Lang). | Page: the tooltip's duration also covers the fire rate bonus. | 8 |
| upgrade_magic_shock | Tankbuster | 218884 | on_hit_proc, percent_health, ability_bonus | Damage, CurrentHealthDamage, MinimumDamage, AbilityChargeUpTime | Charges up. The next big spirit-damage ability hit adds flat damage plus a % of the target's current health, ignoring spirit resist. | other:ability_proc_threshold (E12); other:instant_pct_current_health (E13) | Proposed: one proc per charge-up per combo. | Page: charge-up; only spirit damage triggers it. The threshold counts negative resist and additive/multiplicative amps but not positive resist or instance amps. The % is of health left after the triggering hit. It hits every hero in the cast. | 5 |
| upgrade_tech_damage_pulse | Torment Pulse | 236255 | active_pulse, context_distance | DamagePulseAmount, AbilityCooldown, DamagePulseRadius | A passive pulse hits the nearest two enemies within a radius with spirit damage every 1.4 s. | context; other:passive_pulse (E17) | Default distance 0, so on. | Page: it constantly triggers on-spirit-damage effects; spirit-power examples. | 7 |
| upgrade_arctic_blast | Arctic Blast | 228956 | active_instant | Damage, AbilityCooldown | A bigger Cold Front: an ice wave deals spirit damage (and freezes and slows). | none | — | Page: the slow happens with the freeze, not after it. | 7 |
| upgrade_glitch | Cursed Relic | 245121 | amp, toggle_buff | OutgoingDamagePenaltyPercent, AbilityDuration | Curses an enemy, which also cuts **your** outgoing damage by a % while the curse lasts. | none (an `amp_additive` −% on the enemy side equals this under A22) or other:self_outgoing_amp | A22; PA4 (off: it is a penalty). | Tooltip (data): your own damage output drops for the duration. Page: lists the buffs it removes. | 8 |
| upgrade_self_bubble | Ethereal Shift | 204450 | toggle_buff | BonusSpirit, BuffDuration | After a short invulnerable float, you gain flat spirit power (and resist and speed) for a few seconds. | none | PA4 (on). | Tooltip: buffs come afterwards (Lang condition "after proc"). The page covers movement only. | 6 |
| upgrade_ultimate_burst | Lightning Scroll | 230392 | ability_bonus, on_hit_proc | Damage, DelayBeforeStun | After a delay, ultimate damage stuns the target and adds spirit damage, once per target per ultimate. | ability_filter (E3: ultimate) | Proposed: once per ult cast in the combo; sustained uses the ult's cooldown. | Tooltip: once per target per ultimate. Page: five heroes can't buy it; each Assassinate shot counts as its own ultimate. | 8 |
| upgrade_ethereal_bullets | Mercurial Magnum | 204498 | ability_bonus, on_hit_proc, toggle_buff | Damage, BulletsBonusMagicDamage, BonusFireRate, BuffDuration, AbilityChargeUpTime | Quicksilver's effect plus: until your next reload, bullets add spirit damage equal to a %, scaling with spirit power, of base bullet damage. | ability_filter (E3); other:proc_amount_pct_of_base_bullet (E7) | PA9; PA4 (on, one magazine). Proposed: "base bullet damage" is the hero's bullet damage including boons, before weapon damage %. | Lang labels `BulletsBonusMagicDamage` "Base Bullet Damage %". Page: it ignores the spirit-scaled base damage of three heroes; the on-hit bonus is full regardless of charge; charge-up; buff fixed 12 s. | 8 |
| upgrade_mystic_reverb | Mystic Reverb | 245086 | escalate, ability_bonus, on_hit_proc | TechDamagePercent, DelayDuration, AbilityCooldown, MinimumDamage, MaxHealthDamage | The imbued ability marks the first hero hit. After a delay, a % of that hit's pre-mitigation damage explodes on the target and enemies around it. | ability_filter (E3); other:proc_amount_pct_of_hit (E7) | PA9 | **Question:** two data props aren't explained by the page or the tooltip (DESC is null). `MinimumDamage` 100 may be a trigger threshold; `MaxHealthDamage` 10 (Lang "Max Health Damage %", conditional) may be a cap or a non-hero rule. Neither can be guessed. Page: it uses the first damage instance only; pre-mitigation, then mitigated; pure damage doesn't count. | 8 |
| upgrade_ability_refresher | Refresher | 204523 | escalate, cooldown_duration | AbilityCooldown | The active resets all ability cooldowns and charges. | other:combo_second_cast | — | **Question:** it changes burst damage (every ability can be cast twice in a fight). Should it be a toggle "Refresher used in combo" that adds a second cast of each ability to `fullComboDamage` (proposed, default off), with sustained adding the per-use sum ÷ its cooldown? Or no_damage? | 8 |
| upgrade_discord | Scourge | 221886 | active_dot, percent_health, context_distance | MaxHealthPercentAsDPS, AbilityDuration, TickRate, AuraRadius, AbilityCooldown | An aura cast on yourself or an ally deals a % of max health per second, scaling with spirit power, to enemies inside it. | context | Proposed: self-cast, target inside `AuraRadius` (default distance 0, so on). Casting on an ally is out of scope. | Tooltip: it can be self-cast. Page: one instance per hero; it doesn't stack. | 7 |
| upgrade_spirit_burn | Spirit Burn | 204546 | on_hit_proc, active_dot | DamageThreshold, DamageThresholdDuration, ExplosionDamage, DPS, DebuffDuration, TickRate, ImmunityDuration | Dealing enough spirit damage to one enemy in a short window sets off an explosion and a burn DoT, at most once per target per cooldown. | other:spirit_threshold_trigger (E12) with nested profiles (E11) | Proposed: it triggers in the combo when the combo's spirit damage to the target reaches the threshold inside the window. | Tooltip (data): threshold, window and per-target cooldown. Page: reduced-healing list only. The Decay page says Decay triggers it. | 5 |
| upgrade_transcendent_cooldown | Transcendent Cooldown | 204572 | cooldown_duration | CooldownReduction, ItemCooldownReduction | A % cooldown reduction for abilities and for items. | new_stat:item_cooldown_pct | Both values are `%` (Lang). | Page: it cuts every item cooldown, passive and active, but not charge-up items (Tankbuster, Mercurial Magnum). | 8 |
| upgrade_regenerating_bullet_shield | Battle Vest | 204414 | toggle_buff | BaseAttackDamagePercent, BonusFireRate, LifeThreshold | While **you** are above a health threshold: weapon damage % and fire rate. | none | PA5, PA1 | Page: rename trivia only; the tooltip decides. | 6 |
| upgrade_magic_shield | Enchanter's Emblem | 204444 | toggle_buff, cooldown_duration | TechPower, CooldownReduction, LifeThreshold | While **you** are above a health threshold: flat spirit power and ability cooldown reduction %. | none | PA5 | Page: rename trivia only; the tooltip decides. | 6 |
| upgrade_return_fire | Return Fire | 215726 | escalate | BulletDamageReflectedPct, SpiritDamageReflectedPct, AbilityDuration, AbilityCooldown | While active, you fire back a % of the pre-mitigation damage that attackers deal to you. | other:incoming_damage_model | — | **Question:** this is damage you deal, but it depends on incoming damage, which the calculator doesn't model. Defer to project 2 (proposed), with modelNotes saying so? Or `no_damage` for now? Page: it returns pre-mitigation damage and ignores your weapon-damage debuffs on the attacker. | 8 |
| upgrade_spirit_bubble | Spirit Shielding | 214709 | no_damage | — | A barrier and spirit resist after you take heavy spirit damage. | none | — | **Reason:** defensive only. Page: the resist outlasts the barrier. | 8 |
| upgrade_weapon_shielding | Weapon Shielding | 204580 | no_damage | — | A barrier and bullet resist after you take heavy weapon damage. | none | — | **Reason:** defensive only. Page: melee counts toward the threshold. | 8 |
| upgrade_counterspell | Counterspell | 245415 | toggle_buff | SpiritPower, BuffDuration | A successful spell parry heals you and gives flat spirit power for a few seconds. | none | PA4 (off: needs an enemy ability to parry). | Page: the cooldown starts only on a successful spell parry. | 6 |
| upgrade_fury_trance | Fury Trance | 214682 | toggle_buff | ActiveBonusFireRate, AbilityDuration, AbilityCooldown | The active gives fire rate % (and resist and speed) but silences you while it lasts. | none | Proposed: default off, because while it's on your abilities can't be cast in the same window. Needs a ruling (PA4 would otherwise say on). `ActiveBonusFireRate` is `%` (Lang). | Tooltip (data): you are silenced while it is active. Page: it doesn't cancel abilities already cast. | 6 |
| upgrade_warp_stone | Warp Stone | 214686 | no_damage | — | A short teleport plus bullet resist. | none | — | **Reason:** movement and defence only. | 8 |
| upgrade_colossus | Colossus | 214661 | toggle_buff | BonusMeleeDamagePercent, AbilityDuration, AbilityCooldown | The active makes you bigger: melee damage %, resists, and slows enemies nearby. | none | PA4 (on); `melee_damage_pct` (A17). | Page: melee-scaling abilities benefit. | 6 |
| upgrade_diviners_kevlar | Diviner's Kevlar | 214655 | toggle_buff, cooldown_duration, ability_bonus | TechPower, BuffDuration, UltimateCooldownReduction, AbilityCooldown | Casting your ultimate gives a barrier and flat spirit power for a while. Innate: ultimate cooldown reduction % (not applied today). | ability_filter (E3: ultimate cooldown) | PA4 (on). Proposed: the spirit power applies to all damage while active, including the ult's own later ticks; the page calls this inconsistent. | Page: the spirit power outlasts the barrier; some abilities use the spirit power current at damage time. | 8 |
| upgrade_healbuff | Healing Tempo | 214649 | toggle_buff | BonusFireRate, BuffDuration | Healing yourself (or an ally) gives the healed hero fire rate for a few seconds. | none | PA4 (off: needs a heal). The ally part is out of scope. | Page: lists the heals that trigger it. | 6 |
| upgrade_infuser | Infuser | 214648 | toggle_buff | BonusSpirit, AbilityDuration, AbilityCooldown | The active gives flat spirit power (and big spirit lifesteal) for a few seconds. | none | PA4 (on) | The page is empty; Lang condition "after proc". | 6 |
| upgrade_inhibitor | Inhibitor | 245337 | no_damage | — | A bullet build-up lowers the target's outgoing damage and healing. | none | — | **Reason:** it cuts the enemy's damage, which is survivability (project 2). Spec §2 named it as a build-up example; its build-up triggers only that debuff. | 8 |
| upgrade_phantom_strike | Phantom Strike | 214637 | active_instant | ImpactDamage, AbilityCooldown | Teleports to an enemy and slams them for spirit damage (and slows and disarms them). | none | — | Page: cast delay and teleport behaviour only. | 7 |
| upgrade_spellbreaker | Spellbreaker | 221900 | no_damage | — | The next big spirit hit you take is reduced. | none | — | **Reason:** defensive only. | 8 |
| upgrade_absorbing_armor | Witchmail | 214635 | escalate, cooldown_duration | CooldownReductionPerHit, DamageThreshold, CooldownReduction | Heavy spirit hits you take cut a random ability's cooldown; the data also carries a flat cooldown reduction % prop. | other:incoming_damage_model | — | **Question:** (1) The per-hit cooldown cut depends on incoming damage: defer to project 2 like Return Fire? (2) `CooldownReduction` 7 (Lang "Ability Cooldown Reduction %") is in the data but in no tooltip section, and the page doesn't mention it. Is it a real passive stat to apply as `ability_cooldown_pct`? | 8 |
| upgrade_escalating_exposure | Escalating Exposure | 204445 | amp, ramping_stacks | MagicIncreasePerStack, MaxStacks, ProcCooldown, AbilityDuration | Dealing spirit damage puts stacking spirit-amp on the target. Each stack adds a % to your spirit damage against it, up to a cap. | none (ramp stored, E2) | A22 (the old amp model). PA10: full stacks (12 × 4.5%). Proposed: modelled as `amp_instance` (stat) with `scope: spirit`, `target: enemy`, value per stack through a `stacks` condition, because the page says the amplified damage is its own instance applied after the original hit. `MagicIncreasePerStack` is `%` (Lang), though the dataset says unknown. Stack rate is 1 per `ProcCooldown`. If a teammate has Mystic Vulnerability too, this one wins (page), which the calculator can't see. | Page: the amplified damage is a separate damage instance after the original spirit damage. Tooltip: stacking spirit amp on your spirit damage to the target. | 8 |
| upgrade_bullet_resist_shredder | Bullet Resist Shredder | 204422 | shred | BulletArmorReduction, AbilityDuration | Your spirit damage puts a bullet-resist reduction on the target, refreshed by each hit. | derived gate (E18: `spirit_damage`) | PA3 (always on while you deal spirit damage). Innate weapon damage % and bullet resist already apply. | Page: not stacking; repeat hits refresh the duration; teammates benefit too. Tooltip: triggers on dealing spirit damage, so a build with no spirit damage never applies it. | 8 |
| upgrade_magic_vulnerability | Mystic Vulnerability | 204508 | shred | TechArmorDamageReduction, AbilityDuration | An enemy that takes spirit damage has its spirit resist reduced. | none | PA3. | Page: not stacking; extra hits refresh the duration; Escalating Exposure takes priority if both are on the target. The only effect on your damage is a spirit-resist reduction on spirit damage, so no gate is needed. | 8 |
| upgrade_spirit_sap | Spirit Sap | 204551 | shred, toggle_buff | MagicResistReduction, AbilityDuration, AbilityCooldown | The active lowers a target's spirit resist (and their spirit power, which doesn't change your damage). | none | PA4 (on: you cast it yourself). `TechPowerReduction` is an enemy stat; unused. | The page has no notes. Tooltip: reduces the target's spirit resist and spirit power for the duration. | 8 |
| upgrade_headshot_booster2 | Weakening Headshot | 204579 | shred | BulletResistReduction, DebuffDuration | Landing a headshot lowers the target's bullet resist for a while. | derived gate (E18: `headshots`) | PA3 with the E18 gate (off when the headshot rate is 0, per the headshot-stack ruling). `DiminishingMultiplier` (0.5, no label) isn't explained by the page or Lang; it is unused and the modelNote says so. | Page: only that Graves and Deadman Danny can't buy it (no crits). The first headshot itself isn't reduced (Crippling Headshot's page says so for its twin). | 8 |
| upgrade_banshee_slugs | Crippling Headshot | 205024 | shred | BulletResistReduction, MagicResistReduction, DebuffDuration | Landing a headshot lowers both the bullet resist and the spirit resist of the target. | derived gate (E18: `headshots`) | As Weakening Headshot. The healing-reduction props are out of scope. Two modifiers (bullet and spirit). | Page: the headshot damage lands before the debuff, so the first headshot doesn't benefit; it doesn't stack with itself. | 8 |
| upgrade_bullet_armor_reduction_aura | Hunter's Aura | 205020 | shred, context_distance | BulletArmorReduction, Radius, SingleTargetPlayerMultiplier | An aura that lowers bullet resist (and fire rate) of enemies within a radius; with only one enemy hero nearby the effect doubles. | context (E1) | PA2. Proposed: the calculator has one target, so the doubled case is the default. It uses a `stacks` condition (1 or 2, max from `SingleTargetPlayerMultiplier`, default 2) that multiplies the value, so it needs no new engine feature. The page says doubling means -20%, not two -10% stacking to -19%, so one modifier with a x2 value is right. Proposed: the radius isn't scaled by ability range (as the Stalker ruling), though the page says it is. Default distance 0, so on. | Page: radius is affected by ability range; doubled means -20% bullet resist and -30% fire rate additively; several copies on a team don't stack. | 8 |
| upgrade_withering_whip | Rusted Barrel | 221876 | shred, toggle_buff | BulletArmorReduction, AbilityDuration, AbilityCooldown | The active lowers the target's bullet resist (and fire rate) for a few seconds. | none | PA4 (on). The fire-rate slow is an enemy stat; unused. | Tooltip: reduces the target's fire rate and bullet resistance. The page notes only projectile speed. | 8 |
| upgrade_greater_withering_whip | Disarming Hex | 221877 | shred, toggle_buff | BulletArmorReduction, AbilityDuration, AbilityCooldown | The active disarms the target and lowers its bullet resist. | none | PA4 (on). The disarm doesn't change your damage. | Tooltip: disarms and reduces bullet resist. The page covers disarm interactions only. | 8 |
| upgrade_extra_charge | Extra Charge | 204452 | ability_bonus | BonusSpiritForChargedAbilities, BonusAbilityCharges | Adds a charge to abilities that have charges (already a modifier), and gives them flat spirit power. | ability_filter (E19: charged abilities) | `BonusSpiritForChargedAbilities` has no postfix in Lang, so it is flat spirit power, applied to abilities that have charges only. It isn't in the tooltip text, so the modelNote cites the data and the label. | Page: abilities that start without charges are not affected until an upgrade gives them charges. | 8 |
| upgrade_rapid_recharge | Rapid Recharge | 204521 | ability_bonus, cooldown_duration | BonusSpiritForChargedAbilities, CooldownReductionOnChargedAbilities, CooldownBetweenChargeReduction, BonusAbilityCharges | Adds two charges (already a modifier), flat spirit power and a cooldown reduction % for abilities that have charges, and a faster time between charges. | ability_filter (E19: charged abilities) | Both values are as in Extra Charge; the cooldown reduction is `%` (Lang). `CooldownBetweenChargeReduction` (30%, "Faster Time Between Charges") affects only the time between charges, which the engine doesn't use; stored in a modelNote, not applied. | Page: abilities that don't start charged are unaffected until they gain charges. | 8 |
| upgrade_ability_power_shard | Echo Shard | 204443 | cooldown_duration, ability_bonus | AbilityCooldown, ImbuedCooldownMultiplier | Imbue: the active resets the cooldown of the imbued non-ultimate ability, and this item's cooldown grows by that ability's cooldown. | ability_filter (E3); other:combo_second_cast (E20) | Proposed, by analogy with the Refresher ruling: a toggle "Echo Shard used in combo", default off. It adds a second cast of the imbued ability to `fullComboDamage`; sustained adds one extra cast per (`AbilityCooldown` + the imbued ability's cooldown × `ImbuedCooldownMultiplier`/100). `ImbuedCooldownMultiplier` is `%` (Lang), though the dataset says seconds. PA9. | Page: resets only one charge for charged abilities; the cooldown is based on the human form of Silver's ability. The tooltip says the item's cooldown increases by the imbued ability's cooldown. | 8 |
| upgrade_cheat_death | Cheat Death | 214664 | toggle_buff | DeathImmunityDamageReduction, DeathImmunityDuration, AbilityCooldown | After a lethal hit you become death-immune for a few seconds, but you deal less damage while it lasts. | none (an `amp_additive` negative on your outgoing damage, as Cursed Relic) | A22; PA4 (off: it is a penalty and needs lethal damage). `DeathImmunityDamageReduction` is `%` (Lang), though the dataset says unknown. | Tooltip: while death-immune you deal reduced damage and have reduced healing. The page has only interaction notes. | 8 |
| upgrade_burst_fire | Burst Fire | 204423 | toggle_buff | ActivatedFireRate, AbilityDuration, AbilityCooldown | A bullet that hits a hero gives a short fire-rate buff (and speed), with a cooldown. The innate fire rate is already a modifier. | none | PA4 (on: your own bullet triggers it). `ActivatedFireRate` is `%` (Lang), though the dataset says unknown. | The page has no notes. Tooltip: triggers when one of your bullets hits a hero. | 6 |
| upgrade_fervor | Frenzy | 204459 | toggle_buff | FervorFireRate, LowHealthThreshold, AbilityDuration, AbilityCooldown | Below a health threshold you gain a fire-rate buff for a while. The innate fire rate, health and lifesteal are already modifiers. | none | PA4 (off: you need to be hurt by an enemy to reach the threshold). `FervorFireRate` and `LowHealthThreshold` are `%` (Lang). | Tooltip (Lang passive text): below the health threshold, stat bonuses for a duration. The page has only a quotation. | 6 |
| upgrade_glass_cannon | Glass Cannon | 204464 | ramping_stacks | FireRatePerKill, MaxStacks | Each hero kill gives permanent fire rate, up to a cap; death loses a stack. The innate weapon damage % is already a modifier. | none (stacks) | PA10 and the stack ruling: default full (8 × 7%), because kills come from your own attacks. `FireRatePerKill` is `%` (Lang). `BonusClipPerKill` (Lang "Bonus Ammo Per Kill", 2) isn't in the tooltip, and it isn't clear whether it is permanent max ammo or a refill on kill; unused, modelNote says so. | Tooltip: permanent fire rate per hero kill, up to the cap; death removes one stack. The page is empty. | 6 |
| upgrade_surging_power | Vampiric Burst | 204576 | toggle_buff | ActiveBonusFireRate, AbilityDuration, AbilityCooldown | The active gives fire rate (and lifesteal and extra ammo) for a few seconds. Innate weapon damage %, lifesteal and resist are already modifiers. | none | PA4 (on). `ActiveBonusFireRate` is `%` (Lang). The ammo (`ActiveReloadPercent`) isn't modelled. | Page: using it mid-reload stops the reload and doesn't trigger Active Reload; added ammo scales with bonus ammo. | 6 |
| upgrade_siphon_bullets | Siphon Bullets | 246734 | on_hit_proc, percent_health | HealthStealPctHero, ProcCooldown, StealDuration | Shooting an enemy hero deals a % of its max health as damage (and steals max health), at most once per short cooldown. Falls off with distance. The innate weapon damage % and resist are already modifiers. | other:instant_pct_max_health_ignoring_amps (E21) | Proposed: `HealthStealPctHero` (Lang "Hero Lifesteal %", but the page says it is the max-health damage) is the % of the target's original max health per proc; the max-health reduction from earlier procs isn't tracked. Falloff applies (page). The cooldown is an item cooldown, so `item_cooldown_pct` applies. The steal duration doesn't change your damage. | Page: the damage ignores bullet resist, spirit resist and every amp; it doesn't trigger item procs; it needs the initial bullet to do damage; the amount is reduced by falloff. | 5 |
| upgrade_aprounds | Armor Piercer | 204412 | escalate, on_hit_proc | ProcChance | Each bullet has a chance to become unavoidable and ignore the target's bullet resist; the innate bullet speed and weapon damage % are already modifiers. | other:bullet_resist_ignore_chance (E22) | none yet | **Question:** the page says that when the proc fires, bullet resist is bypassed and all bullet-resist reduction on the target becomes additive instead of diminishing. How should the calculator combine this with enemy bullet resist and shred? Proposed: a proc bullet uses an effective resist of minus the sum of all shred (no positive resist, shred added, not multiplied); a non-proc bullet is as normal; the result is the expected value at `ProcChance` 60%. Is that the intended reading, or does ignoring resist also ignore the shred? | 5 |
| upgrade_focus_lens | Focus Lens | 221882 | escalate, active_instant | PercentDamage, AbilityDuration, AbilityCooldown, MagicResistReduction, ResistReductionDuration | The active silences a target; when the silence ends, the target takes a % of the damage that was dealt to it during the silence. It also lowers spirit resist for a while. Innate fire rate is already a modifier. | other:window_damage_echo (E23) | none yet | **Question:** (1) What damage type is the echo, and do resist and amps apply to it? The tooltip and page don't say. (2) Is the base all damage the target took from every source (page: "damage taken by all enemies", credited fully to the caster), or only your own? Proposed: your own damage only (the only damage the calculator knows), as pure damage unaffected by resist, with the amount = `PercentDamage` × your damage to the target within `AbilityDuration` (combo: your combo damage inside that window). The spirit-resist reduction (`MagicResistReduction`, 12 s) is then a toggle default on (PA4: you cast it). | 7 |
| upgrade_melee_rebuttal | Rebuttal | 245294 | escalate, toggle_buff | BonusDamagePercent, BuffDuration | A successful parry heals you, returns the parried damage and gives you a temporary bonus to damage. | none (if resolved) | PA4 (off: needs a parry of an enemy attack) | **Question:** which damage does `BonusDamagePercent` (30%, Lang "Bonus Damage %") scale: all your outgoing damage, weapon damage only, or melee only? Neither the tooltip nor the page says. Proposed: your outgoing damage of all types, as an `amp_additive` on the A22 pool (like Cursed Relic's inverse), default off. The returned parry damage depends on incoming damage and is out of scope (as Return Fire). | 6 |
| upgrade_rechargingbullets | Recharging Rush | 214692 | escalate, cooldown_duration | DamageThreshold, DamageWindow, AbilityCooldown | Dealing enough weapon damage in a short window gives back one charge for each of your charged abilities, with a cooldown. Innate ammo and weapon damage % are already modifiers. | other:combo_second_cast (E20) | none yet | **Question:** it increases burst damage the way Refresher does (extra casts of abilities that have charges), but it needs 200 damage in 3.5 s and is limited to charged abilities. Should it be a toggle "Recharging Rush triggered in combo", default off, adding one more cast of each charged ability to `fullComboDamage` (and sustained adding one per `AbilityCooldown`), as the Refresher ruling does? Or `no_damage`? | 8 |
| upgrade_non_player_bonus | Monster Rounds | 218116 | no_damage | — | More weapon damage and bullet resist against non-player units only. | none | — | **Reason:** the bonus works on troopers, neutrals and structures; the calculator targets heroes. Page lists them. | 8 |
| upgrade_reinforcing_casings | Escalating Resilience | 204447 | no_damage | — | Hits on heroes grant stacking bullet resist. Innate weapon damage %, ammo and health are already modifiers. | none | — | **Reason:** the stacks are defensive. Page: one stack per shot. | 8 |
| upgrade_weighted_shots | Weighted Shots | 204582 | no_damage | — | Your bullets build up a movement slow. Innate weapon damage % is already a modifier. | none | — | **Reason:** a slow doesn't change your damage. Page: per-hero build-up and crowd-control shortening. | 8 |
| upgrade_suppressor | Suppressor | 204562 | no_damage | — | Your spirit damage slows the enemy's fire rate. Innate spirit power is already a modifier. | none | — | **Reason:** a cut to the enemy's fire rate is survivability (project 2). | 8 |
| upgrade_juggernaut | Juggernaut | 214640 | no_damage | — | Enemies that shoot you lose fire rate. | none | — | **Reason:** defensive. | 8 |
| upgrade_boxing_glove | Lifestrike | 214675 | no_damage | — | A melee attack slows and heals; the melee damage % is already a modifier. | none | — | **Reason:** the only damage prop is the innate melee damage %, already applied. The heal and slow don't change your damage. | 8 |
| upgrade_lifestrike_gauntlets | Melee Lifesteal | 214693 | no_damage | — | A melee attack heals; the melee damage % is already a modifier. | none | — | **Reason:** as Lifestrike. | 8 |
| upgrade_goose_egg | Golden Goose Egg | 245025 | no_damage | — | Hatching gives souls and permanent buffs, with an outgoing damage penalty that is already a modifier. | none | — | **Reason:** the permanent buffs depend on the match clock. The penalty is already `amp_additive`. | 8 |
| upgrade_healbane | Healbane | 238837 | no_damage | — | Your spirit damage cuts the enemy's healing. Innate spirit power is already a modifier. | none | — | **Reason:** healing reduction doesn't change your damage. | 8 |
| upgrade_restorative_locket | Restorative Locket | 244336 | no_damage | — | An active heals you from stacks stored when enemies cast nearby. | none | — | **Reason:** healing and stamina only. | 8 |
| upgrade_trophy_collector | Trophy Collector | 214712 | no_damage | — | Kills and assists give stacking sprint, ability range and souls, and reduce damage to NPCs. | none | — | **Reason:** the range stacks have no damage effect and the NPC penalty doesn't apply to heroes. Page: the in-game UI numbers are rounded wrongly. | 8 |
| upgrade_veil_walker | Veil Walker | 214667 | no_damage | — | Cosmic veils give stealth, a heal and speed. Innate spirit power and health are already modifiers. | none | — | **Reason:** movement and healing; the spirit power is already applied. | 8 |

## Engine additions required

Each entry gives the semantics, the items that need it and the reason. The gate rules on each one.

- **E1 `context` condition** (spec §6): `source` (distance or targetHealthPct), `op`, `threshold: ValueRef`, as in
  plan Task 3.
  - Items: Close Quarters, Point Blank, Long Range, Sharpshooter (distance); Opening Rounds (target health); Stalker
    (`ProcRadius`), Torment Pulse (`DamagePulseRadius`) and Scourge (`AuraRadius`) (distance ≤ radius).
  - The tooltips say "beyond" and "above". If the gate wants those strict, `op` needs `gt`/`lt` as well (PA2).
- **E2 `ramp` on stacks** (spec §6): stored, unused in project 1.
  - Items: Intensifying Magazine, Berserker, Spellslinger, Spirit Rend, Crushing Fists, Ballistic Enchantment, Split
    Shot.
  - Intensifying Magazine is a smooth ramp, not whole stacks. It gives "seconds to max" (`ShootDurationForMax`), which
    `perSecond: ValueRef` can't hold without arithmetic. Proposal: add `secondsToMax: ValueRef` as an alternative,
    and model the item as a toggle "at full ramp" (default on).
- **E3 `ability_filter`:** a modifier or proc that applies to one ability slot.
  - Two forms:
    - **chosen slot**, for imbues and "next ability" buffs: Compress Cooldown, Duration Extender, Surge of Power,
      Quicksilver Reload, Mercurial Magnum, Mystic Reverb, Arcane Surge;
    - **ultimate only:** Lightning Scroll, and Diviner's Kevlar's ultimate cooldown reduction.
  - Semantics: the modifier's stat (`spirit_power`, `ability_cooldown_pct`, `ability_duration_pct`) changes only that
    ability's resolution context, and the proc fires only on that ability's hits.
  - Needs a ruling on where the chosen slot lives. Proposal: a new ConditionDef kind `ability_slot` (value 1–4, stored
    in the existing `conditions` record, so share links don't change).
  - Needs a ruling on the default. Proposal: the eligible slot with the highest per-use damage, computed; or "none
    chosen" until the user picks.
- **E4 `new_stat:item_cooldown_pct`:** scales item `AbilityCooldown` by (1 − x/100), skipping charge-up items (those
  with `AbilityChargeUpTime`). Transcendent Cooldown. Page basis: it cuts every item cooldown except charge-up items.
- **E5 `new_stat:reload_time_pct`:** a negative value shortens reload time in sustained DPS (M4). Spellslinger.
- **E6 `new_stat:heavy_melee_damage_pct`:** applies to the heavy melee source only. Melee Charge, Crushing Fists. Needs
  a ruling on how it combines with `melee_damage_pct`. Proposal: they add, then multiply as A17.
- **E7 proc amount as a % of another damage:** a new field on `on_hit_proc`, e.g. `amountPct` with `of` set to
  `hit_precrit`, `base_bullet` or `ability_hit_premitigation`, plus an optional separate amount for extra
  targets.
  - Lucky Shot: 100% of the bullet's non-crit damage at 25% chance.
  - Ricochet: 65% of the hit, to extra targets.
  - Mercurial Magnum: a %, scaling with spirit power, of base bullet damage.
  - Mystic Reverb: 50% of the first ability hit, pre-mitigation.
  - Express Shot, if the ruling makes it a %-of-shot proc.
  - Tesla Bullets and Capacitor: `BonusPerChain` for jumps (equal to `DamagePerChain` today).
- **E8 proc rate for chance plus cooldown:**
  - The Tesla Bullets and Capacitor pages give procs per second = fire rate ÷ floor(fire rate × cooldown +
    1/chance), in place of A11's min(rate × chance, 1/cooldown).
  - The page decides how, so adopt it for these two items (proposed), cited to their pages. The gate should also
    decide whether it replaces A11 for every chance-plus-cooldown proc.
- **E9 ramping DoT:** start DPS, an increase per tick and a cap, with a damage instance on contact and then every tick.
  Alchemical Fire.
- **E10 compounding current-health DoT:** each tick takes a % of the target's *remaining* health; the total is
  1 − (1 − p)^ticks. Decay.
- **E11 proc that fires nested profiles:** let `on_hit_proc` (and E12's trigger) name `onTrigger` profiles, as
  `build_up` does: Stalker's on-hit DoT and shred, and Spirit Burn's explosion and burn.
- **E12 ability-damage triggers with thresholds and per-cast counting:**
  - Today an `ability_damage` proc has no rate and no threshold.
  - Mystic Burst and Tankbuster need `minTriggerDamage` (a prop), checked against an ability hit's base damage, under
    each page's rule about which modifiers count. They proc at most once per charge-up, on each hero the cast hits.
  - Spirit Burn needs accumulated spirit damage ≥ threshold within a window.
  - For project 1, all three count once in `fullComboDamage` if the combo qualifies.
- **E13 instant % of current health:** applied after the triggering hit, and "ignores spirit resist" (an `ignoreResist`
  flag, or damage type pure while amps still apply). Tankbuster.
- **E14 light and heavy melee triggers:** the `melee` trigger split into light and heavy, or carrying a light-melee
  multiplier for cooldown or effect.
  - Spirit Strike: `LightMeleeCooldownMult`. Spirit Snatch: `LightMeleeReduction`. Crushing Fists:
    `HeavyMeleeMultiplier` stacks.
  - Without it, PA6 (heavy melee only, once per combo) is enough for project 1.
- **E15 build-up that triggers a buff (optional):** Spiritual Overflow. A plain toggle (PA4) is enough for project 1;
  the build-up shots could still be shown.
- **E16 item duration scaling:** item props with a `duration` card type, used as a profile duration, scale with
  `ability_duration_pct`. No item prop carries a duration scale in the data today.
  - Items: Superior Duration, plus every item DoT (Toxic Bullets, Alchemical Fire, Decay, Scourge, Spirit Burn,
    Stalker).
- **E17 passive periodic pulse:** an always-on pulse with no duration. Per second = per-pulse ÷ interval, with one
  pulse in the combo (or pulses over a combo window; ruling). Torment Pulse.
- **E18 derived gates (Task 10):** an optional `requires: 'headshots' | 'spirit_damage'` on a modifier, evaluated by
  the engine from the inputs: `headshots` is true when the headshot rate is above 0; `spirit_damage` is true when the
  build has any spirit-damage row. The modifier is off otherwise. Same rule as the headshot-stack ruling.
  - Items: Weakening Headshot and Crippling Headshot (`headshots`), Bullet Resist Shredder (`spirit_damage`).
  - Spirit Rend (Task 6) fits the same gate for its base debuff if the architect wants it; the gate rulings left it
    ungated.
- **E19 charged-ability filter (Task 10):** extends E3's `appliesTo` with `{ kind: 'charged' }`: the modifier applies
  to abilities that have charges (an `AbilityCharges` prop, or `AbilityChargesConditionally` once its condition is met).
  - Items: Extra Charge (flat spirit power), Rapid Recharge (flat spirit power and ability cooldown %).
  - Rapid Recharge's "Faster Time Between Charges" (`CooldownBetweenChargeReduction`) acts on `AbilityCooldownBetweenCharge`,
    which the engine doesn't use today; Task 8 records it in a modelNote only.
- **E20 combo second cast, optional slot filter (Task 10):** the Refresher ruling (a toggle that adds a second cast of
  each ability to `fullComboDamage`; sustained adds the per-use sum ÷ cooldown) gets an optional filter:
  - Echo Shard: one chosen non-ultimate ability (E3 slot), sustained per (item cooldown + imbued cooldown ×
    `ImbuedCooldownMultiplier`/100).
  - Recharging Rush (if allowed): every ability that has charges (E19 filter), one extra cast.
- **E21 instant % of max health, ignoring resist and amps (Task 10):** E13 generalised. A hit-proc profile amount of
  `pct` of the target's original max health, with flags `ignoresResist` and `ignoresAmps`, falloff on. Siphon Bullets:
  `HealthStealPctHero` per proc, at most once per `ProcCooldown`. The "reduce max health" part isn't tracked.
- **E22 chance-weighted bullet-resist ignore (Task 10, only if Armor Piercer is allowed):** a weapon modifier
  `resistIgnoreChance: ValueRef`: the expected bullet multiplier is (1 − p) × normal + p × the proc form (the form is
  the open question on that row).
- **E23 window damage echo (Task 10, only if Focus Lens is allowed):** an active whose damage is a % of the damage
  dealt to the target during a window; for the combo, the engine sums the damage of rows that land inside the window.
- Not needed: Cursed Relic's self penalty can be an `amp_additive` −% with `target: 'enemy'`, which is the same thing
  under A22's single additive pool. A true "self outgoing" amp only matters once the 2026-11-26 amp model lands.

## Proposed batches

Every item is in exactly one batch.

- **Task 5: on-hit procs, build-ups and percent-health (13, plus 2 from Task 10, see below):** upgrade_crackshot, upgrade_weapon_backstabber,
  upgrade_express_shot, upgrade_chain_lightning, upgrade_toxic_bullets, upgrade_capacitor, upgrade_critshot,
  upgrade_ricochet, upgrade_magic_burst, upgrade_acolytes_glove, upgrade_spirit_snatch, upgrade_magic_shock,
  upgrade_spirit_burn.
- **Task 6: context, headshot, ramping stacks and toggle buffs (29):**
  - context, headshot and stacks: upgrade_close_range, upgrade_headshot_booster, upgrade_intensifying_clip,
    upgrade_long_range, upgrade_pristine_emblem, upgrade_split_shot, upgrade_bulletshredimbue, upgrade_berserker,
    upgrade_headhunter, upgrade_close_quarter_combat, upgrade_sharpshooter, upgrade_spellslinger_headshots,
    upgrade_enchanted_holsters;
  - toggle buffs: upgrade_active_reload, upgrade_kinetic_sash, upgrade_blood_tribute,
    upgrade_non_player_bonus_sacrifice, upgrade_dps_aura, upgrade_hollow_point_rounds, upgrade_cloaking_device_active,
    upgrade_tech_overflow, upgrade_self_bubble, upgrade_regenerating_bullet_shield, upgrade_magic_shield,
    upgrade_counterspell, upgrade_fury_trance, upgrade_colossus, upgrade_healbuff, upgrade_infuser.
  - This is the largest batch. It splits cleanly into 6a (the first 13) and 6b (the toggle buffs) if the controller
    prefers.
- **Task 7: damaging actives (8):** upgrade_thermal_detonator, upgrade_cold_front, upgrade_rupture,
  upgrade_targeted_silence, upgrade_tech_damage_pulse, upgrade_arctic_blast, upgrade_discord, upgrade_phantom_strike.
- **Task 8: ability bonuses, amps, shred, cooldown and duration, and the rest (28):**
  - curated: upgrade_melee_charge, upgrade_tech_defense_shredders, upgrade_crushing_fists, upgrade_arcane_surge,
    upgrade_magic_tempo, upgrade_arcane_extension, upgrade_quick_silver, upgrade_cooldown_reduction,
    upgrade_imbued_duration_extender, upgrade_magic_storm, upgrade_glitch, upgrade_ultimate_burst,
    upgrade_ethereal_bullets, upgrade_transcendent_cooldown, upgrade_diviners_kevlar;
  - escalated: upgrade_mystic_reverb, upgrade_ability_refresher, upgrade_return_fire, upgrade_absorbing_armor;
  - no_damage: upgrade_proc_silence, upgrade_magic_reach, upgrade_soaring_spirit, upgrade_tech_range,
    upgrade_spirit_bubble, upgrade_weapon_shielding, upgrade_warp_stone, upgrade_inhibitor, upgrade_spellbreaker.

### Task 10 additions (34 items, each in exactly one batch)

- **Task 5 (2):** upgrade_siphon_bullets (curated, E21); upgrade_aprounds (escalated, E22).
- **Task 6 (5):** curated: upgrade_burst_fire, upgrade_fervor, upgrade_glass_cannon, upgrade_surging_power; escalated:
  upgrade_melee_rebuttal.
- **Task 7 (1):** upgrade_focus_lens (escalated, E23).
- **Task 8 (26):**
  - curated, amps and shred: upgrade_escalating_exposure, upgrade_bullet_resist_shredder,
    upgrade_magic_vulnerability, upgrade_spirit_sap, upgrade_headshot_booster2, upgrade_banshee_slugs,
    upgrade_bullet_armor_reduction_aura, upgrade_withering_whip, upgrade_greater_withering_whip;
  - curated, ability and cooldown: upgrade_extra_charge, upgrade_rapid_recharge, upgrade_ability_power_shard,
    upgrade_cheat_death;
  - escalated: upgrade_rechargingbullets;
  - no_damage (confirm the auto status): upgrade_non_player_bonus, upgrade_reinforcing_casings,
    upgrade_weighted_shots, upgrade_suppressor, upgrade_juggernaut, upgrade_boxing_glove,
    upgrade_lifestrike_gauntlets, upgrade_goose_egg, upgrade_healbane, upgrade_restorative_locket,
    upgrade_trophy_collector, upgrade_veil_walker.

## Task 14 (2026-12-01): follow-ups applied

Engine and schema: `ValueRef` negate (Spellslinger, retires A63); `appliesTo: not_ultimate` (Diviner's Kevlar, retires A104) and
`ability_slot.allowUltimate: false` (Echo Shard); `magazineLimited` on procs and clip modifiers (Mercurial Magnum, Kinetic Dash;
A103 and A61 narrowed); accumulating ability-damage trigger (Spirit Burn, now curated, A120); `percent_health.afterTrigger`
(Tankbuster, retires A46); page_chain floor tolerance. Notes are in [mechanics.md](mechanics.md) M33-M35 and the M1, M19 and M23 notes.
Ingest: Return Fire is registered `unmodelled` with the note "damage depends on incoming damage; project 2" (ruling 8); offline runs
take curated source pages' revids from the curation instead of querying, online runs still query them and flag a stale curation.

## Final whole-branch review (2026-12-01)

Triggered rows follow their trigger (M26 note: a Tankbuster or Spirit Burn that does not fire shows 0 in its nested rows, no
per-second rate); `procDps` is firing-only and `procSustainedDps` the sustained base (M15); Lightning Scroll fires only with an
unlocked damaging ultimate (`ultimateOnly`, M36); Toxic Bullets refreshes (`refreshOnHit`, M37); negative ability damage is
clamped to 0 with a `negative_damage_clamped` warning; Hollow Point and Alchemical Fire shred use scope `weapon` (melee takes
bullet resist, M8); `exceptUltimate` with `appliesTo` is rejected by the schema; A7 is listed but not approximate; the web
assumption list is read from docs/assumptions.md; `--item-pages` always merges into data/item-pages.json.

## Lane mode: enemy-output debuffs and crossing (Task 3)

Curated `enemy_fire_rate_pct` / `enemy_weapon_damage_pct` (target `enemy`, inert for your own damage; valued by `laneTrade`, A127):

| Item | Key | Rev | Stat | Value | Gate |
| --- | --- | --- | --- | --- | --- |
| Rusted Barrel | upgrade_withering_whip | 221876 | enemy_fire_rate_pct | -FireRateSlow (-32) | "on the target" toggle |
| Disarming Hex | upgrade_greater_withering_whip | 221877 | enemy_weapon_damage_pct | -100 for the disarm (A131) | "on the target" toggle |
| Hunter's Aura | upgrade_bullet_armor_reduction_aura | 205020 | enemy_fire_rate_pct | -FireRateSlow (-15), x strength 0-2 (A106) | aura strength stacks |
| Suppressor | upgrade_suppressor | 204562 | enemy_fire_rate_pct | -FireRateSlow (-28) | new toggle, default on (lane: the owner deals spirit damage, PA4) |
| Juggernaut | upgrade_juggernaut | 214640 | enemy_fire_rate_pct | -FireRateSlow (-40) | new toggle, default on (lane: enemies shoot you, A125) |

Suppressor and Juggernaut move from `no_damage` to `curated`; their innate stats are unchanged.

Not curated: Inhibitor (data: `OutgoingDamagePenaltyPercent` -30 "reduce the target's outgoing damage", weapon or spirit not stated), Silencer (`TechDamageReduction`, spirit only), Spirit Sap, Focus Lens and Spirit Snatch (`TechPowerReduction`, spirit power cuts), Cursed Relic's disarm (the item also cuts your own damage and silences; not valued).

`NO_CROSS` (`packages/optimiser/src/lane/cross.ts`): Cursed Relic, Cheat Death and Rebuttal (owner-only outgoing-damage amps stored as enemy-target amps) and Juggernaut (only slows enemies that shoot the owner). Escalating Exposure and Focus Lens are target debuffs and do cross.
