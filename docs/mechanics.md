# Mechanics: formulas and sources

Every formula in `packages/engine` must cite an entry here (`// M3: Weapon Damage § Weapon Damage Formula`)
and its `CitationId` in the trace. Anything the wiki doesn't state is in [assumptions.md](assumptions.md),
not here.

Revisions pinned 2026-11-26. Ingest records live revids in `dataset.meta.wikiPages` and warns when a cited
page changed since the revid below. When that happens, re-read the page and update this file.

| CitationId | Page | Pinned revid | Edited |
|---|---|---|---|
| `spirit_power` | [Spirit Power](https://deadlock.wiki/Spirit_Power) | 244313 | 2026-11-23 |
| `weapon_damage` | [Weapon Damage](https://deadlock.wiki/Weapon_Damage) | 244451 | 2026-11-24 |
| `damage_resistance` | [Damage Resistance](https://deadlock.wiki/Damage_Resistance) | 221898 | 2026-11-08 |
| `damage_amplification` | [Damage Amplification](https://deadlock.wiki/Damage_Amplification) | 218863 | 2026-11-05 |
| `boon` | [Boon](https://deadlock.wiki/Boon) | 181839 | 2026-10-06 |
| `scaling` | [Scaling](https://deadlock.wiki/Scaling) | 108383 | 2026-08-11 |
| `falloff_range` | [Falloff Range](https://deadlock.wiki/Falloff_Range) | 244343 | 2026-11-23 |
| `build_up` | [Build-Up](https://deadlock.wiki/Build-Up) | 184688 | 2026-10-09 |
| `stack` | [Stack](https://deadlock.wiki/Stack) | 203432 | 2026-10-22 |
| `items` | [Items](https://deadlock.wiki/Items) | 244252 | 2026-11-22 |
| `module_level_tables` | [Module:LevelTables](https://deadlock.wiki/Module:LevelTables) | 184411 | 2026-10-07 |
| `module_item_investment_table` | [Module:ItemInvestmentTable](https://deadlock.wiki/Module:ItemInvestmentTable) | 194435 | 2026-10-15 |

---

## M1. Spirit power scaling (`spirit_power`, `scaling`)
`value = base + SpiritPower × coef` for every `Scale` of type `spirit`. It is linear and applies to any property
(damage, duration, range), not only damage.

## M2. Total spirit power (`spirit_power`, `boon`, `module_item_investment_table`)
```
flatSP  = perBoon.spiritPower × boons + Σ item flat SP (TechPower) + spiritInvestmentBonus(spend)
totalSP = flatSP × Π(1 + pctᵢ/100)
```
- Flat bonuses from all sources add together.
- Percent sources (e.g. Boundless Spirit `TechPowerPercent`) "stack multiplicatively with other bonus % sources,
  and apply to the player's current spirit power at all times" (Spirit Power § Bonus Spirit Power).

## M3. Bullet damage (`weapon_damage`, `damage_amplification`, `boon`, `module_level_tables`)
```
baseBullet = weapon.bulletDamage + perBoon.bulletDamage × boons                 (Module:LevelTables line 154: base + level × count)
perBullet  = [ baseBullet × (1 + weaponDmgPct/100) × (1 + ΣadditiveAmps/100) + flatWeaponDamage ]
             × Π(1 + multAmpᵢ/100) × Π(1 + instanceAmpᵢ/100)
             × falloff(distance) × (1 − finalResist/100) × critMult
```
- `weaponDmgPct` = items' `BaseAttackDamagePercent` + Weapon investment bonus. How these combine is A1.
- Flat weapon damage is not multiplied by weapon %, and additive amps don't apply to it. Falloff, resist and crit do
  (Weapon Damage § Flat Weapon Damage; Damage Amplification § Bugs).
- Pellets: the formula applies to each pellet, unless `hitOnceAcrossAllBullets` (Weapon Damage § Spreadshots).

## M4. Fire rate, DPS, sustained DPS (oracle: Deadbot `Weapon.DPS` / `SustainedDPS`)
```
dps          = perBullet × bulletsPerShot × roundsPerSecond
sustainedDps = (clipSize × perBullet × bulletsPerShot) / (clipSize / roundsPerSecond + reloadTime)
```
Checked against the data: Haze 5.26 × 9.5238 = 50.095 ✔; 131.5 / (2.625 + 2.35) = 26.432 ✔.
- Burst weapons: `roundsPerSecond` already counts bullets, not bursts (Seven: 10.8 × 5.8309 = 62.974 ✔).
- Reload time: `reloadTime + reloadDelay` normally, and `reloadDelay + reloadTime × clipSize` when `reloadSingle`. Both forms
  reproduce Deadbot's oracle (Abrams, Silver), so they're treated as verified against the oracle, not as assumptions.
- `hitOnceAcrossAllBullets`: count 1 pellet (Weapon Damage § Spreadshots; oracle agrees).
- **Spin-up weapons** (`weapon.spin` non-null; McGinnis, Victor): DPS and sustained DPS use `spin.roundsPerSecondAtMaxSpin`,
  which is what Deadbot's oracle uses (McGinnis 6.08 × 11.905 = 72.381 ✔). Spin-up time isn't modelled, so the weapon source
  carries a trace note "assumes full spin". The base `roundsPerSecond` is shown as a stat.
- The engine must reproduce the oracle for **every** released hero. With spiritScaling, the oracle expectation is
  `oracle + perBoon.oracleDps × boons + spiritScaling.oracleDps × SP`.
- How fire-rate % and clip-size % items apply is A10.

## M5. Melee (`weapon_damage`)
Melee is weapon damage and scales with weapon damage % at **50%**. Bullet resist and melee resist both apply.

## M6. Falloff (`falloff_range`)
Linear from `startScale` (1.0) at `startRange` down to `endScale` (0.1) at `endRange`, and constant beyond that.
- Exceptions: Apollo and Graves have no falloff and deal 0 damage beyond max range; Bebop and Drifter deal 0 beyond max range.
  Engine: `hero_fencer` (Apollo) and `hero_necro` (Graves) use falloff 1. The data has no "max range" field, so zero damage beyond
  max range isn't modelled. For those four heroes (plus `hero_bebop`, `hero_drifter`), when distance > `falloff.endRange`, the weapon source is
  `approximate` with a note "may deal no damage at this range".
- Falloff also scales build-up per shot (Build-Up page). `bias` is ignored (A3).

## M7. Crit / headshot (`weapon_damage`)
```
critMult = 1 + 0.65 × (1 + critBonusScale/100) × (1 + critResist/100)
```
- `critBonusScale` comes from the hero's `CritDamageBonusPercent` (e.g. Violet −20).
- `critResist` is the target's crit reduction. **Sign convention is A12.**
- No crits when `weapon.canCrit` is false.
- Abilities with their own crit % replace the 0.65.
- Headshot-only flat damage (Headshot Booster) is added on headshots only.

## M8. Resist and shred (`damage_resistance`)
```
totalResist = 1 − Π(1 − Rᵢ)       totalShred = 1 − Π(1 − rᵢ)       finalResist = totalResist − totalShred   (may be < 0)
damageTaken = 1 − finalResist
```
- Bullet resist covers all weapon damage, including melee.
- Spirit resist covers spirit damage. Melee resist covers melee only. Pure damage ignores bullet and spirit resist.
- **Sign convention (data):** the raw data stores reductions as negative numbers (e.g. Sleep Dagger T1
  `BulletResistReduction: -10`, Spirit Strike `TechArmorDamageReduction: -6`). A shred modifier's strength is `|value|`.
  Engine: `rᵢ = |value| / 100`.

## M9. Damage amplification (`damage_amplification`)
> **Outdated since the 2026-11-26 game update (page revision 246656, read 2026-12-01).** The wiki now splits amps into
> outgoing, incoming and instance categories: different categories multiply, most amps in one category add, and
> non-instance outgoing amps "stack diminishingly with themselves". The page marks its own formula as outdated and does not
> give the diminishing formula yet, so the engine keeps the rules below as assumption **A22** until it does.
- **Additive amps** and standard damage *reductions* sum into one pool: `(1 + Σ/100)`.
- **Multiplicative amps** multiply one by one. **Instance amps** multiply too (and create a new damage instance).
- **Spirit-specific damage reduction** (Silencer, Afterburn T2) adds with itself, then multiplies against everything else.
- Pure damage is affected by additive amps but not by multiplicative ones.
- Bonus-weapon-damage-scaling abilities aren't affected by additive amps.

## M10. Boons and levels (`boon`, Data:SoulUnlockData)
- There are 35 boons (levels 1–35). Each boon adds `perBoon.*` linearly.
- Ability unlocks come at levels 0, 2, 4 and 7. Every other level gives 1 ability point.
- Tiers cost 1, 2 and 5 ability points.
- Community build stages (docs/specs/community-builds.md §6) take boons, ability unlocks and ability points from the
  last `levels` row whose soul total is at or below the stage's souls. Which items are owned at each stage rests on
  assumptions A18–A21.

## M11. Item investment (`items`, `module_item_investment_table`)
Spending per category is the sum of the costs of the **owned** items in that category ("total value of items
owned per type", Items § Investment bonuses). Every threshold reached gives that row's **cumulative** `bonus`.

| Category | Bonus unit |
|---|---|
| Weapon | weapon damage % |
| Spirit | flat spirit power |
| Vitality | max health % |

(Module:ItemInvestmentTable column headers.)

## M12. Build-up (`build_up`)
- Each hit adds its build-up %, scaled by falloff. The effect triggers at 100%.
- The meter decays after 2 s without new stacks, at 20%/s.
- Toxic Bullets doesn't build up from melee.

## M13. Spirit scaling of DoTs, procs and items (`spirit_power`)
Item and ability damage uses the same M1 rule. Examples cited on the page: Tesla Bullets 33 + 0.19 × SP; Lash's Flog 65 + 0.8 × SP.

---

## Item-effects additions (2026-12-01)

Added for the item-effects project (Task 3). Page revids are the item pages' revids from
[item-effects.md](item-effects.md) ("Classification table", `data/item-pages.json`); they are not in `CITATIONS`, so
trace steps carry the closest `CitationId`.

## M1 note (Task 14). `ValueRef` negate
`{ prop, negate: true }` resolves like `{ prop }` (upgrades, scaling, A14/A15/A16 as usual) and then returns −(the resolved
value). It is for props the data stores with the opposite sign to the stat: Spellslinger's `ReloadSpeedMultipler` is −10 per
stack and `reload_time_pct` is positive for a shorter reload (M16). A trace step "Negated" records the flip. It retires A63.

## M14. Context conditions (E1)
A `context` condition has `source` (`distance` or `targetHealthPct`), `op` (`lt`, `lte`, `gt`, `gte`) and a
`threshold`. It is **on** when `input.combat.distanceMeters` (or `input.target.currentHealthPct`) `op` the threshold.
User input for its id is ignored with no warning, and it never multiplies by stacks. The threshold resolves with zero
spirit power and no ability stats, because those depend on which conditions are on.
- Ops follow each page's wording; "beyond" and "above" are strict (`gt`, `lt`).
- Pages: Close Quarters (rev 204425, "within Range"), Point Blank (rev 204517), Opening Rounds (rev 204512, target
  health above a threshold). The ranged ones (Long Range, Sharpshooter) and radius ones (Stalker, Torment Pulse,
  Scourge) use `gt` / `lte` against the data's range or radius prop.

## M15. `summary.procDps` (`items`, `build_up`)
Two sums over item sources, one per time base (final review):
- `procDps` (while firing, the base of `weaponDps`) = Σ `perSecond` (magazine-limited procs count their per-bullet `perSecond`);
- `procSustainedDps` (over the reload cycle, the base of `weaponSustainedDps`) = Σ `sustainedPerSecond`, a row with no sustained
  figure (a plain A11 proc) carrying its `perSecond`.
The web shows "Weapon DPS incl. procs" = `weaponDps + procDps` and "Sustained incl. procs" = `weaponSustainedDps + procSustainedDps`.
Both sums run over:
- `on_hit_proc` profiles with trigger `bullet` or `headshot`;
- `build_up` profiles with a bullet trigger. The build-up source reports the damage of its `onTrigger` profile:
  triggers per second = bullets that hit per second ÷ `shotsToTrigger` (M12; the firing rate for `perSecond`, the
  rate over the reload cycle for `sustainedPerSecond`), capped at 1 ÷ the triggered effect's duration when it has
  one (A24), times that profile's `perUse`. The `onTrigger` row is not also summed on its own. With `refreshOnHit` the cap
  and the shot count do not apply (M37).

Extra-target damage (chains) is not included. Active items, melee and ability-damage procs and abilities are excluded.

**`fullComboDamage` and item damage (Task 13).** The combo is one cast of each ability plus one trigger of each on-hit
proc. Item rows with profile kind `instant`, `dot`, `pulse` or `percent_health` add their `perUse` once (a passive pulse
with no duration adds one pulse). `build_up` rows add nothing, and a row reached through any `onTrigger` (a build-up's
triggered profile, or a proc's nested profile, which M26 adds once per proc) is never added on its own. A build-up's
triggered damage is therefore not part of the combo. Extra-target damage stays excluded.

**Assumption propagation (Task 13).** A row's `assumptions` come from its profile's own list plus the engine behaviour
applied to that row (A5 tick rounding, A11, A13, A14, A24, A28, A29, A30 ...). The engine never adds a curation choice
such as A2 (max vs current health) itself. An active modifier that carries `assumptions` or `approximate: true` (self or
enemy) adds them to the rows its **stat** changes, intersected with its `scope` (`spirit`, `bullet`/`weapon`, `melee`,
`all`) and `appliesTo` (matching abilities only), and marks them approximate (A3 and A13 alone do not). Stat to rows:
weapon stats to weapon, alt-fire and bullet/headshot-proc rows; melee stats to melee rows; amps to every non-pure row;
shred and spirit damage reduction to the matching type. The scaling stats follow the row's **actual scaling**:
`spirit_power(_pct)` marks rows that read a prop with a `spirit` scale at the current tier (any damage type, nested
`onTrigger` profiles included), the heavy-melee row when the hero's `spiritScaling.heavyMelee` is non-zero, and the
weapon rows when the hero has non-zero spirit scaling on bullet damage, fire rate or clip (A8). `ability_duration_pct`
marks rows whose duration is a prop with a `duration` scale, and every item row that has a duration (M29);
`ability_range_pct` marks rows reading a `range` or `radius`-scaled prop (usually none). Cooldown and charge stats only
**list** their assumptions, on ability or item rows with a cooldown (or an `AbilityCharges` prop), without setting
approximate. Health, resist and lifesteal stats touch no row.

## M16. `reload_time_pct` (E5) (`weapon_damage`; Spellslinger rev 246606)
`reload = baseReload × (1 − pct/100)` inside the M4 sustained formula. A **positive** pct shortens the reload, like
`ability_cooldown_pct`. Only sustained DPS changes; `dps` while firing doesn't. The Spellslinger page says its stacks
shorten reload; the item's prop is a negative "Reload Time %" per stack, so its curation must negate it.

## M17. `heavy_melee_damage_pct` (E6) (`weapon_damage`; Melee Charge rev 204496, Crushing Fists rev 204432)
Heavy melee only. The pages say heavy-melee-scaling abilities benefit from the passive. How it combines with
`melee_damage_pct` is **A23**.

## M18. `item_cooldown_pct` (E4) (`items`; Transcendent Cooldown rev 204572)
Item cooldowns (the item's `AbilityCooldown` and an item damage profile's own cooldown, e.g. `ProcCooldown`) are
multiplied by `(1 − pct/100)`. The page: it cuts every item cooldown, passive and active, **except charge-up items**
(items with an `AbilityChargeUpTime` prop). Ability cooldowns are unaffected.

## M19. Ability filter (E3, E19) (Lightning Scroll rev 230392, Extra Charge rev 204452, Rapid Recharge rev 204521)
A modifier with `appliesTo` leaves the build-wide stats and applies only to the matching ability's resolution
(spirit power, cooldown, duration, range, charges, and enemy-side modifiers it carries):
- `{ kind: 'ultimate' }`: the ability in slot 4.
- `{ kind: 'slot_condition', condition }`: the ability whose slot equals the value of an `ability_slot` condition
  (1–4 in the conditions record; an unusable value falls back to the condition's default).
- `{ kind: 'charged' }`: abilities whose `AbilityCharges` prop (at the current upgrade tier) is above 0. The page
  (Extra Charge, Rapid Recharge): abilities that don't have charges are unaffected. `AbilityChargesConditionally` is
  not checked, because whether its condition is met is not known here.

- `{ kind: 'not_ultimate' }` (Task 14): the abilities in slots 1–3 (every ability except the ultimate). Diviner's Kevlar's
  after-ult spirit power uses it, so the ultimate that triggers the buff does not get it (retires A104).
- `exceptUltimate: true` on a modifier (no `appliesTo`): the modifier stays build-wide (shown stat, items, weapon, other
  abilities) and only the slot-4 ability's own resolution leaves it out. Diviner's Kevlar's after-ult spirit power uses it:
  the buff comes after that ultimate is cast, but items and the weapon still see it. (`not_ultimate` would have removed it from the
  global stats; it stays available for filters that really are per ability.)
- An `ability_slot` condition with `allowUltimate: false` accepts only 1–3: a value of 4 falls back to the default. Echo
  Shard uses it ("imbued non-ultimate ability").

Modifiers without `appliesTo` behave as before. Items' own damage profiles are never filtered.

## M20. Derived gates (E18) (Bullet Resist Shredder rev 204422, Weakening Headshot rev 204579)
`requires: 'headshots'` is active only when `combat.headshotRate > 0`. `requires: 'spirit_damage'` is active only when
the build has an active spirit-damage source: an unlocked ability, or an owned item, with a damage profile of type
`spirit` whose tier and condition are met. It is decided from the presence of sources, never their magnitudes, so it
can't be circular.

## M21. Stack ramps (E2) (Intensifying Magazine rev 245040, Ballistic Enchantment rev 244360)
`ramp: { perSecond | secondsToMax, cap }` on a `stacks` condition is stored in the dataset only. The engine doesn't
use it yet (spec §6; stacks default per the gate rulings).

## Damage-profile extensions (2026-12-01, Task 12)

Page revids are the item pages' revids from [item-effects.md](item-effects.md); like M14-M21 they are not in `CITATIONS`.
All new schema fields are optional: absent, a profile behaves exactly as before.

## M22. Proc amount as a % of the triggering hit (E7) (`damage_amplification`; Lucky Shot rev 238850, Ricochet rev 241902, Mystic Reverb rev 245086)
`on_hit_proc.amountPctOfHit` replaces `amount`: amount = pct/100 × the triggering hit's damage **after amps, before
mitigation** (the page wording for Lucky Shot: its bonus equals the bullet's damage after modifiers, except the crit
multiplier). The proc's own amps are skipped, since they are already in the hit; falloff (if the profile has it), crit (if
it can), resist and shred then apply as for any hit. `amountPctOf: 'base_bullet'` takes the % of base bullet damage
instead (Mercurial Magnum), with the proc's own amps applied. `extraTargetsOnly` (Ricochet): the main-target `perHit`, `perUse`,
`perSecond` and the combo share are 0; the damage is only in `extraTargets` (count × perTarget), which `procDps` and
`fullComboDamage` exclude. Which hit triggers is **A30**.

## M23. `page_chain` proc rate (E8) (`items`; Tesla Bullets rev 245434, Capacitor rev 241876)
`rateModel: 'page_chain'` on a bullet or headshot proc with a cooldown: procs per second =
`fireRate ÷ floor(fireRate × cooldown + 1 ÷ chance)`, with the chance as a fraction and the fire rate the weapon's hits
per second (times the headshot rate for a headshot trigger). Without a cooldown it falls back to A11, as does
`rateModel: 'expected'` or no `rateModel` (A11 stays the default).

Task 14: the floor is taken with a relative tolerance, `floor(x + 5e-5 × fireRate × cooldown + 1e-9)`. `roundsPerSecond` is stored
to 3-4 decimals (Haze 9.5238, true 9.5238095), so a product that is a whole number in the game, such as Haze × 1.05 = 10, arrives
as 9.99999 and floor(6.999998) gave 6 instead of 7; 13.605 × 1.47 × 0.2 + 5 = 8.99987 must floor to 9. The earlier `1e-9` only
absorbed float noise.

## M24. Ramping DoT (E9) (`items`; Alchemical Fire rev 221885)
`dot.ramp = { increasePerTick, cap }` with a `tickInterval`: ticks = floor(duration ÷ interval) (A5), the first on contact;
tick k = 0, 1, … deals `min(dps + k × increasePerTick, cap) × interval`. The page's own numbers (384 total, 50% of max
at the start) don't reproduce from the data, so, as the gate ruled, the page's tick model is used with the data values:
at 10 SP, start 47, +7.4, cap 99, 5 s at 0.5 s gives 390.6. The tick model is **A29**. Resist, amps and falloff are linear
in the damage, so the mitigated total is the ramp's Σ dps × interval × the mitigation of one unit.

## M25. Compounding current-health DoT (E10) (`items`; Decay rev 238812)
`percent_health.compounding` with `of: 'current'`: total = health × (1 − (1 − f × p)^T), f = the mitigation factor of one unit of damage (health falls by the damage actually
dealt; f = 1 with no resist), p = `percentPerSecond`/100, T the
duration (with a `tickInterval`, T = floor(duration ÷ interval) × interval). The page: "total = 1 − (1 − rate)^duration of
current health". The non-lethal floor is ignored: **A28**.

## M26. `onTrigger` on a proc (E11) (`items`; Stalker rev 204557, Spirit Burn rev 204546)
`on_hit_proc.onTrigger` names other profiles on the same owner. They stay their own rows. The proc row's `perSecond`
becomes rate × (its own hit + the nested profiles' `perUse`), with the rate capped at 1 ÷ the nested duration (A24).
`fullComboDamage` adds the nested `perUse` once per proc. The nested rows are not added to `procDps` again.
**Triggered rows follow the trigger (final review).** For a proc with a counted trigger (M27, M34, M36) the nested rows are
scaled by the count once it is known: count 0 sets their `perUse`, `perSecond` and `sustainedPerSecond` to 0 and adds the trace
step "Trigger fires 0 times" (a Tankbuster whose trigger never reaches `MinimumDamage` shows no current-health damage); count n
multiplies `perUse` and `sustainedPerSecond` by n. A counted trigger is a number of casts, not a firing rate, so their
`perSecond` is null (a one-tick percent-of-health row must not read as a rate). The combo then adds the scaled `perUse`.

## M27. Ability-damage trigger with a threshold (E12) (`items`; Tankbuster rev 218884, Mystic Burst rev 218807)
`on_hit_proc` with trigger `ability_damage` and `minTriggerDamage`: the proc fires once per ability **cast** whose
single-hit damage (after additive and multiplicative amps) reaches the threshold, never once per hit. The row's
`hitsPerUse` is the count and `perUse` is hit × count; the combo uses `perUse`. Details and limits are **A25**.

**Task 14, `accumulate` (M34) and `afterTrigger` (M33):** see below.

## M28. `ignoresResist`, `ignoresAmps` (E13, E21) (`damage_amplification`, `damage_resistance`; Tankbuster rev 218884, Siphon Bullets rev 246734)
`ignoresResist` skips the M8 step (resist and shred). `ignoresAmps` skips the M9 additive pool and the multiplicative
and instance amps. Falloff (M6) and crit (M7) still apply when the profile asks for them. Any profile kind can carry them.

## M29. Item duration scaling (E16) (`spirit_power`; Superior Duration rev 204563)
An item damage profile's duration (`dot`, `pulse`, `percent_health`) is multiplied by `1 + ability_duration_pct/100`,
as A14 does for abilities. The tooltip: a longer duration for "abilities and items". A prop that already has a
`duration` scale is scaled by A14 and is not scaled again.

## M30. Passive pulse with no duration (E17) (`items`; Torment Pulse rev 236255)
`pulse` with `duration` null or absent: one pulse per use (`hitsPerUse` 1, `perUse` = one pulse), and
`perSecond` = `sustainedPerSecond` = perPulse ÷ interval. The cooldown isn't used.

## M31. Combo second cast (E20) (`items`; Refresher rev 204523, Echo Shard rev 204443, Recharging Rush rev 214692)
A modifier with `extraCast: true`, active through its condition (a toggle, default off), adds one more cast of each
matching ability to `fullComboDamage`. `appliesTo` is the M19 filter (absent = every ability). The modifier's stat and
value aren't used. A source row `<item>.extra_cast` reports the per-use sum, with sustained = per-use sum ÷ the item's
cooldown (M18 applies). Limits: **A26**.

## M32. Armor Piercer (E22) (`damage_resistance`; Armor Piercer rev 204412)
A modifier with `resistIgnoreChance` (percent): a proc bullet bypasses the target's bullet resist and every bullet-resist
reduction is added instead of combined, so its effective bullet resist is −Σ|shred| and damage taken is `1 + Σ shred/100`.
Bullet damage (the weapon and bullet-type profiles) takes the expected value `(1 − p) × normal + p × proc form`.
Several chances combine as independent events. The expected value is **A27**.


## Task 14: curation follow-ups (2026-12-01)

## M33. `afterTrigger` on a current-health `percent_health` (`items`; Tankbuster rev 218884)
`percent_health` with `of: 'current'` and `afterTrigger: true`: the health base is (the target's current health − the
triggering hit's final damage), floored at 0. The page: "the current health damage is calculated after the triggering
damage is applied". The triggering hit is the ability hit that fires the item's `ability_damage` proc: the first spirit
ability hit that reaches the item's `minTriggerDamage` (else the first ability hit); its `perHit.final` is after resist, so
a resisted hit subtracts less. Applies to the compounding form too. Retires A46.

## M34. Accumulating ability-damage trigger (`items`; Spirit Burn rev 204546)
`on_hit_proc` with trigger `ability_damage`, `minTriggerDamage` and `accumulate: { windowSeconds }`: the proc fires once per
combo when the SUM of the combo's spirit ability damage on the target reaches the threshold. The sum is over ability rows
only (item rows are never summed, so the explosion and burn do not feed their own trigger), after additive and
multiplicative amps (each row's `perUse` scaled back by its afterAmps ÷ final ratio, so resist does not count). The row's
`hitsPerUse` is 0 or 1, and `onTrigger` profiles join the combo once if it fires (M26). **A120**: the whole combo lands within
`windowSeconds`; the proc's cooldown (`ImmunityDuration`, per target) allows one proc.
## M36. Ultimate-only ability-damage proc (`items`; Lightning Scroll rev 230392)
`on_hit_proc.ultimateOnly: true` with trigger `ability_damage`: the proc is the ultimate's, so it fires (once) only when the
build has an unlocked slot-4 ability that deals damage (its row's `perHit.afterAmps` above 0). Otherwise `hitsPerUse` and
`perUse` are 0 and the combo drops it (a Lightning Scroll with every ability locked used to add its full damage). With
`minTriggerDamage` only the slot-4 hit may reach the threshold. The proc's condition toggle still applies.

## M37. Refreshing build-up (`items`; Toxic Bullets rev 218362, section "Buildup Per Shot")
`build_up.refreshOnHit: true`: "subsequent shots on a bleeding enemy refresh the duration of the bleed", so after the first
trigger the effect stays up while you keep firing. The controller's ruling: the build-up row's `perSecond` is the triggered
row's `perSecond` (steady state; the shots to the first trigger and A24's `1 / duration` cap do not apply), and
`sustainedPerSecond` = that × `min(1, (magazine fire time + effect duration) ÷ reload cycle)`, with fire time = clip ÷
rounds per second and the cycle = fire time + reload (the M4 sustained cycle). `shotsToTrigger` is still reported. A42 stays.



## M35. Magazine-limited procs and clip bonuses (`items`; Mercurial Magnum rev 204498, Kinetic Dash rev 204484)
- `on_hit_proc.magazineLimited: true` on a bullet or headshot proc: per use the effect covers at most one magazine, that is
  `clipSize × pellets` bullets (clip after clip modifiers), times the proc chance (and the headshot rate for a headshot
  trigger). `hitsPerUse` is that expected proc count and `perUse` is hitsPerUse × (hit + nested profiles). `sustainedPerSecond`
  = perUse ÷ the item's `AbilityCooldown` (M18 applies), else its `AbilityChargeUpTime`; with neither there is no sustained
  value and `procDps` falls back to `perSecond`. `perSecond` while firing stays per bullet (M15 / A11 as before).
  Mercurial Magnum (Inferno, 6400 spent): clip floor(27 × 1.2) = 32, 32 × 2.274272 ÷ 15 s = 4.8518 per second (was 26.42).
- `Modifier.magazineLimited: true` on a `clip_size_flat` modifier (currently unused by any item: Kinetic Dash assumes a dash
  before each magazine, A61): the rounds count in the shown clip and in the first
  magazine (`perUse` of the weapon row), but the sustained reload cycle (M4) uses the clip without them, because they last
  one magazine per trigger and the item has no cooldown to say how often it is renewed (Kinetic Dash, A61).

## Item curation — batch 5 (procs, build-ups, percent-health)

Per-item notes and citations added by the batch.

- **Mystic Shot** (`upgrade_crackshot`, rev 204504): `on_hit_proc` on a bullet trigger, spirit damage `ProcBonusMagicDamage`, chance `ProcChance` (100), cooldown `AbilityCooldown` (the tooltip's 8 s; `ProcCooldown` unused). No falloff (PA7: the page never says it falls off) and it can't crit (page). Rate is A11, so cooldown-capped: 1/8 per second. Citation `items`.
- **Stalker** (`upgrade_weapon_backstabber`, rev 204557): a context condition (target distance ≤ `ProcRadius`, inclusive) gates a zero-damage proc once per `AbilityCooldown` that fires the `wound` DoT (`DPS` for `AbilityDuration` at `TickRate`, M26) and a bullet-resist reduction (`BulletResistReduction`, scope weapon, PA3). The radius isn't scaled by ability range (A43). Citation `items`, `damage_resistance`.
- **Express Shot** (`upgrade_express_shot`, rev 204451): two bullet procs sharing the cooldown, as ruled: one copy of the triggering hit (`amountPctOfHit` 100) plus `ProcBaseAttackDamagePercent`% of base bullet damage (`amountPctOf: base_bullet`), which together equal base × (1 + weapon damage % + bonus %). No crit. Alt-fire bonus (`ProcBaseAttackDamagePercentAltFire`), burst weapons and the ammo cost aren't modelled, because procs follow the primary weapon (A40). Citation `items`.
- **Tesla Bullets** (`upgrade_chain_lightning`, rev 245434) and **Capacitor** (`upgrade_capacitor`, rev 241876): spirit shock `DamagePerChain`, chance `ProcChance`, cooldown `ProcCooldown`, `rateModel: page_chain` (M23: rate = fire rate ÷ floor(fire rate × cooldown + 1/chance)), falloff on (page). `ChainCount` is the extra-target count and each jump is the first hit's damage (A41). Capacitor adds the `Damage` active (instant spirit, in its own `active` row; the engine's `fullComboDamage` does not sum item actives yet). Owned items use only their own props. Citation `items`.
- **Toxic Bullets** (`upgrade_toxic_bullets`, rev 218362): `build_up` (`BuildUpPerShot`, bullets only, falloff scales it, M12) triggering a `percent_health` bleed of `DotHealthPercent`/s of max health for `DotDuration` in `TickRate` ticks (data, not the page's older 6 × 1.2%: 8 ticks, 7.6%). Spirit damage, no falloff on the bleed, duration lengthened by ability duration % (M29). Build-up uses the hero scale 1 (A42). Citation `build_up`, `spirit_power`.
- **Lucky Shot** (`upgrade_critshot`, rev 238850): `amountPctOfHit` = `CritDamagePercent` of the weapon bullet hit (M22, A30), chance `ProcChance`, falloff on, can't crit (page and tooltip). Citation `weapon_damage`.
- **Ricochet** (`upgrade_ricochet`, rev 241902): `amountPctOfHit` = `RicochetDamagePercent`, `extraTargets` = `RicochetTargets`, `extraTargetsOnly` (M22): the main target takes nothing and the damage is the extra-target row (not in `procDps` or the combo). Non-headshot copy (A44). Citation `items`.
- **Mystic Burst** (`upgrade_magic_burst`, rev 218807): `ability_damage` proc, `Damage` flat spirit, `minTriggerDamage` = `MinimumDamage` (M27), once per combo (charge-up, A25). Citation `items`.
- **Spirit Strike** (`upgrade_acolytes_glove`, rev 204555): `melee` proc (PA6, once per heavy melee in the combo), `SpiritDamage`, plus a spirit-resist reduction (`TechArmorDamageReduction`) behind a toggle, default on. Citation `items`, `damage_resistance`.
- **Spirit Snatch** (`upgrade_spirit_snatch`, rev 241715): as Spirit Strike with `SpiritDamage`, the `TechArmorDamageReduction` shred and `TechPowerGain` flat spirit power behind one "steal" toggle, default on (A47). Citation `items`, `damage_resistance`.
- **Tankbuster** (`upgrade_magic_shock`, rev 218884): `ability_damage` proc (`Damage`, threshold `MinimumDamage`, M27) with a nested `percent_health` row of `CurrentHealthDamage`% of current health as one 1 s tick; both `ignoresResist` (tooltip and page). `ReProcLockoutTime` (5 s) is shorter than the 14 s charge-up, so the charge-up is the proc cadence (once per combo, A25). The % is of the health left after the triggering hit (`afterTrigger`, M33). Citation `items`.
- **Siphon Bullets** (`upgrade_siphon_bullets`, rev 246734): bullet proc once per `ProcCooldown` (item cooldown %, M18) firing a nested `percent_health` row of `HealthStealPctHero`% of max health as one tick, `pure`, `ignoresResist` and `ignoresAmps` (M28), falloff on. Max-health steal and decay aren't tracked (A45). Citation `items`.
- **Spirit Burn** (`upgrade_spirit_burn`, rev 204546; Task 14): an `ability_damage` proc with `minTriggerDamage` = `DamageThreshold` and `accumulate` over `DamageThresholdDuration` (M34, A120), cooldown `ImmunityDuration`, firing a nested `ExplosionDamage` instant and a `DPS` burn (`DebuffDuration`, `TickRate`, A5). Healing reduction and half damage on non-heroes are not modelled. Citation `items`.
- **Armor Piercer** (`upgrade_aprounds`, rev 204412): a modifier with `resistIgnoreChance` = `ProcChance` (M32, A27). Citation `damage_resistance`.
- **Spirit Burn** (`upgrade_spirit_burn`, rev 204546): not curated. Its trigger is spirit damage dealt to one enemy within `DamageThresholdDuration`, a running total, while M27 compares one ability hit with the threshold. See the batch 5 report.

## Item curation — batch 6 (context/headshot bonuses, ramping stacks, toggle buffs)

Per-item notes and citations added by the batch. Page revids are from `data/item-pages.json`. Effects are added to the
automatic innate modifiers; a conditional prop is added only here, never twice. Weapon-damage bonuses use
`weapon_damage_pct` (the % joins the A1 pool and reaches melee at 50%, M5). Toggle defaults follow the gate rulings
(self-triggered on, needing an enemy action or a heal off).

- **Context bonuses (M14).** Close Quarters (rev 204425) and Point Blank (rev 204517): `distance lte`
  `CloseRangeBonusDamageRange` ("within", inclusive). Long Range (rev 204490) and Sharpshooter (rev 204537): `distance gt`
  `LongRangeBonusWeaponPowerMinRange` ("beyond", strict). Opening Rounds (rev 204512): `targetHealthPct gt`
  `EnemyLifeThreshold` ("above", strict); off at 0% and at exactly 50%, on at 100%. Cited: Weapon Damage.
- **Headshot procs (A60).** Headshot Booster (rev 204468) and Headhunter (rev 204472): `on_hit_proc` with trigger `headshot`, `HeadShotBonusDamage`,
  `ProcChance` and `AbilityCooldown`. Falloff applies (the pages say so); `canCrit: false`; additive amps skipped. Cited: Falloff Range.
- **Stacks (M21).** Intensifying Magazine (rev 245040): one full-ramp stack, `ramp.secondsToMax` = `ShootDurationForMax`, label "assumes full
  stacks" (A62). Split Shot (rev 204556): `WeaponDamagePerStack` x stacks up to `MaxStacks`, default 0. Ballistic Enchantment (rev 244360):
  `WeaponPowerPerStack` x stacks, max const 3 from the page's note, default 1. Berserker (rev 245437): default 0. Glass Cannon (rev 204464):
  `FireRatePerKill` x stacks, default 0. Spirit Rend (rev 204549): the base shred is always on and a second shred modifier per headshot stack
  `requires: 'headshots'`; the two combine as in M8, which is the page's formula (33.76% at 4 stacks). Spellslinger (rev 246606): `BonusFireRate`
  and `reload_time_pct` = the negated `ReloadSpeedMultipler` (M1 note), default 6 stacks (M16). Cited: Stack where the effect is the stack.
- **Weapon toggles.** Active Reload (rev 204409), Blood Tribute (rev 204419), Heroic Aura (rev 205023), Burst Fire (rev 204423), Vampiric Burst
  (rev 204576): `fire_rate_pct`, on. Kinetic Dash (rev 204484): fire rate plus `clip_size_flat` (A61: a dash before each magazine), on. Fury Trance (rev 214682), Frenzy
  (rev 204459), Healing Tempo (rev 214649): fire rate, off. Cultist Sacrifice (rev 218993): weapon damage % with boon scaling (A15) and
  `ability_charges` (A64), on. Shadow Weave (rev 222386): +50% weapon damage and flat +25 spirit power at full ambush (A65), on. Spiritual
  Overflow (rev 204558): fire rate and flat spirit power (A67), on. Colossus (rev 214661): `melee_damage_pct` (A17), on.
- **Your own health.** Hollow Point (rev 204474, weapon damage % and bullet shred), Battle Vest (rev 204414, weapon damage % and fire rate)
  and Enchanter's Emblem (rev 204444, flat spirit power and ability cooldown %) use `global.self_health_high` (default on).
- **Spirit toggles.** Ethereal Shift (rev 204450) and Infuser (rev 214648): flat spirit power, on. Counterspell (rev 245415): flat spirit power, off.
- **Rebuttal (rev 245294).** `BonusDamagePercent` as an `amp_additive` on all outgoing damage under A22, off; cites Damage Amplification
  rev 246656, "Outgoing Amplifiers" (A66). The returned parry damage is out of scope.

## Item curation — batch 7 (damaging actives)

Per-item notes and citations added by the batch. Spirit damage rows use citation `items`; damage per use is the item's
prop (base + spirit scale), sustained = per use ÷ the item cooldown (A13, M18).

- **Alchemical Fire** (rev 221885): ramping DoT (M24, A29) with the data values, 390.6 at its own +10 spirit power; the
  page's 384 and "50% at the start" do not reproduce, so the gate ruling applies. `BulletArmorReduction` is a
  bullet-resist reduction on the target, behind a toggle (default on) for standing in the flask.
- **Cold Front, Arctic Blast, Silence Wave** (revs 228955, 228956, 221881) and **Phantom Strike** (rev 214637): one spirit
  hit per use, from `Damage` / `ImpactDamage`. Slows, freeze, silence and disarm are not modelled.
- **Decay** (rev 238812): compounding current-health DoT (M25, A28), mitigation inside the exponent. The page's rule
  that Decay applies no item procs except Spirit Burn is not enforced (no schema flag).
- **Torment Pulse** (rev 236255): endless pulse (M30) every `AbilityCooldown`, gated by a context condition on
  `DamagePulseRadius` (A80). The pulse interval does not take `item_cooldown_pct`.
- **Scourge** (rev 221886): max-health percent DoT (self-cast) while the target is within `AuraRadius` (A80). The
  resist and debuff-resist it grants are defensive and not modelled.
- **Focus Lens** (rev 221882; Damage Amplification rev 246656, "Post-Mitigation Amplifiers"): by the Task 10 ruling, a
  toggle (default off) giving `PercentDamage` as a multiplicative amp on all your damage (A22) plus the
  `MagicResistReduction` spirit shred. Not an echo.

## Item curation — batch 8 (ability bonuses, amps, shred, cooldown/duration, rest)

Per-item notes and citations added by the batch.

Page revids are the item pages' revids. Values are the item's own props; every `{ prop }` is checked at ingest. Items marked
(slot) carry an `ability_slot` condition (default slot 1, PA9) so the effect applies to the imbued slot only (M19).

**Melee and heavy melee.** Melee Charge (rev 204496): `heavy_melee_damage_pct` = `BonusHeavyMeleeDamage`, once per combo (PA6), A23.
Crushing Fists (rev 204432): the same, plus a bullet-resist shred of `BulletResistReduction` per stack (stacks default to
`MaxStacks`, A100), scope `weapon` so melee takes it.

**Shred.** Citation `damage_resistance`. Spirit Shredder (rev 204553), Mystic Vulnerability (rev 204508): spirit shred, always on
(PA3). Spirit Sap (rev 204551): spirit shred behind a toggle, default on. Rusted Barrel (rev 221876), Disarming Hex (rev 221877):
bullet shred behind a toggle, default on. Bullet Resist Shredder (rev 204422): bullet shred with `requires: spirit_damage` (M20).
Weakening Headshot (rev 204579): bullet shred with `requires: headshots`; Crippling Headshot (rev 205024): bullet and spirit shred,
both with `requires: headshots`. Hunter's Aura (rev 205020): bullet shred times a `stacks` strength, default 2 (A106).

**Amps and penalties** (A22, citation `damage_amplification`). Escalating Exposure (rev 204445): `amp_additive` scope spirit, per stack
`MagicIncreasePerStack`, stacks default to `MaxStacks` (own spirit damage builds them); no ramp is stored because the stack rate
isn't a prop. Cursed Relic (rev 245121) and Cheat Death (rev 214664): a negative additive amp on your outgoing damage, toggled,
default off (penalties).

**Cooldown and duration.** Superior Cooldown (rev 204560): `ability_cooldown_pct`. Superior Duration (rev 204563):
`ability_duration_pct`, which also scales item profile durations (M29). Transcendent Cooldown (rev 204572): ability cooldown
and `item_cooldown_pct` (M18; charge-up items excluded). Compress Cooldown (rev 204429), Duration Extender (rev 204438), Surge of
Power (rev 204567): the same stats on the imbued slot (slot), Surge of Power adding `ImbuedTechPower` spirit power and a fire
rate toggle (default on). Arcane Surge (rev 204410): spirit power and duration on one slot behind a toggle, default on (A107).
Diviner's Kevlar (rev 214655): ultimate cooldown reduction via `appliesTo: ultimate`, plus a flat spirit power toggle with `exceptUltimate` (global, but not for the ultimate's own cast).

**Charged abilities** (M19, E19). Extra Charge (rev 204452): `BonusSpiritForChargedAbilities` as spirit power for `charged`
abilities. Rapid Recharge (rev 204521): the same, plus `CooldownReductionOnChargedAbilities` as cooldown %;
`CooldownBetweenChargeReduction` isn't applied.

**Spirit procs.** Quicksilver Reload (rev 204516): an `ability_damage` proc of `Damage` (once per combo, A101) and a fire rate
toggle. Mercurial Magnum (rev 204498): the same, plus a bullet proc of `BulletsBonusMagicDamage` % of base bullet damage (M22, A30,
M35, A103). Lightning Scroll (rev 230392): an `ability_damage` proc of `Damage`, once per combo (A102). Mystic Reverb (rev 245086):
`TechDamagePercent` % of the imbued hit (M22), threshold `MinimumDamage` (M27, A25, A105), cooldown `AbilityCooldown`;
`MaxHealthDamage` is unused.

**Extra casts** (M31, A26). Refresher (rev 204523), Echo Shard (rev 204443, imbued slot, 1–3 only), Recharging Rush (rev 214692, charged
abilities): a toggle (default off) with `extraCast: true`.

**Witchmail** (rev 214635): curated with no new modifiers; its innate stats stay and the incoming-damage cooldown cut is deferred
(`CooldownReduction` is not applied: nothing supports it). **Return Fire** (rev 215726) is registered as `unmodelled` with the note
"damage depends on incoming damage; project 2" and no effects (`Curation.modelStatus: 'unmodelled'`).

**no_damage** (`Curation.modelStatus`): Silencer, Mystic Expansion, Improved Spirit, Greater Expansion, Spirit Shielding, Weapon
Shielding, Warp Stone, Inhibitor, Spellbreaker. The page and tooltip of each were read; none changes your damage.

## Build optimiser (2026-12-01)

## M38. Damage over a fight window (`fightDamage`; spec build-optimiser §6.1)
Built on one `computeBuild` report (its sources: `perUse`, `perSecond`, `sustainedPerSecond`, `durationSeconds`, `cooldownSeconds`). No
new damage formula: it only decides how often each existing figure is counted inside `[0, T)`. **A121** (ideal rotation) covers all of it.
- **Weapon (primary):** the exact magazine timeline. It fires from t = 0 at the firing rate (max-spin rate for spin-up weapons, M4): the
  first magazine holds the shown clip (M35 limited rounds included), then a reload (M16 applies), then magazines of the cycle clip (M35)
  with a reload between. Damage = the weapon's `perSecond` × seconds of firing inside T. For a long window this tends to
  `sustainedPerSecond` × T; a short window is higher because it starts with a full magazine. Alt fire and melee are excluded.
- **Casts:** an ability, an item active or an extra cast (M31) is cast at t = 0 and again every `cooldownSeconds` while t < T (no cooldown: once).
  An ability with charges (M53) casts on the charge timeline instead; channel locks (M49), zone coverage (M42) and
  ability-triggered procs read the same times.
  Each cast adds `perUse`; a cast with a `durationSeconds` (DoT, pulse) adds `perUse` × min(1, (T − t) / duration), the ticks landing before T
  (a zone row spreads over min(duration, stay) instead, M42).
  Overlapping casts of one DoT stack. A passive endless pulse (M30) adds `perSecond` × T. Extra targets are excluded.
- **Bullet and headshot procs, build-ups** (M15 `procIds`): `perSecond` × seconds of firing. A magazine-limited proc (M35) is capped at
  `perUse` per use, a use every `perUse ÷ sustainedPerSecond` seconds. Rows an `onTrigger` reaches are counted through their parent.
- **Ability-damage procs** (M25, M27, M34, M36): one fire per qualifying cast inside T (the qualifying abilities are the ones M27/M36
  select; M34 fires per combo, once per cooldown of the qualifying ability with the longest cooldown, also when it is charged, M53), at most once per the proc's cooldown (M18
  applies) or the item's charge-up time. Fire damage = the report's per-fire figure, nested profiles included. Melee-triggered procs are excluded.
- **Stacks with a stored `ramp`:** a stacks condition the build's conditions do not set takes the time-averaged stack value instead of its
  default: from 0 at t = 0, rising linearly to `cap` (at `perSecond`, or `cap ÷ secondsToMax`), average = `cap × (1 − tMax ÷ 2T)` when
  T > tMax = `cap ÷ rate`, else `rate × T ÷ 2`. The build is evaluated again with that (fractional) stack count. A value the build sets
  wins. `cap` is limited to the condition's `max`.
- `measure` kinds: `fight` = this total (window 3 to 30 s), `weapon` = `weaponSustainedDps + procSustainedDps`, `combo` = `fullComboDamage`.

## M39. Effective health (`effectiveHp`; spec build-optimiser §6.4)
`EHP = maxHealth × (w ÷ (1 − bulletResist%/100) + (1 − w) ÷ (1 − spiritResist%/100))`, with `maxHealth`, `bullet_resist` and `spirit_resist`
from the build's resolved stats (M8 combines item resist; hero scaling per A8) and w = the share of enemy damage taken as bullets (default 0.5,
clamped to 0 to 1). A resist above 99% counts as 99% so the figure stays finite. Example: 2500 HP, 20% bullet, 0% spirit, w 0.5 gives
2500 × (0.5 ÷ 0.8 + 0.5 ÷ 1) = 2812.5. **A122**: healing, lifesteal, barrier and shields are not counted (the data has no flat barrier stat).

## M40. Phase-2 upper bound (`upperBound`, `boundWith`, `tangentBound`; spec build-optimiser §5.3, §6.6.1–3)
Not a game formula: the proof device behind "Proven best". It adds no mechanic and no assumption; every step below is an
inequality about the engine's own formulas (M1–M39). Code: `packages/optimiser/src/bound.ts`, comments name the step.

**Claim.** Let P be a partial build (locks included), R the candidates that may still join it, B the souls left and K the slots
left. For every search-feasible completion C (P ⊆ C, C ∖ P ⊆ R, cost ≤ souls, |C| ≤ slots, the green minimum, `minEhp`) and every
valid ability-tier set τ (spec 5.2), `boundWith(P, R)` ≥ measure(C, τ). Phase 2 prunes a node only when its bound is at most
the incumbent (plus a relative 1e-9 for float noise), so "proven" means no feasible build beats the incumbent by more than that,
under the engine's model and the current settings.

**M40.1 Data preconditions** (checked once per problem; if any fails the bound is +∞, so nothing is ever proven; none fails for
any hero in today's dataset):
- hero spirit scaling of bullet damage, rounds per second, fire rate % and clip size is ≥ 0;
- every prop a damage profile reads (abilities at every upgrade tier, A6, read with the engine's own step `applyUpgradeDelta`
  so a scale-only `Multiply` scales the existing coefficient as in the engine, and items): spirit, duration, range, radius and
  max-charges coefficients are ≥ 0 on damage inputs (amount, hits, DPS, per-pulse, percent, extra targets, % of hit, ramp, crit
  bonus, chance, build-up per hit, duration); **M54:** `melee`, `heavy_melee`, `weapon_damage_increase` and `weapon_power`
  coefficients are ≥ 0 on damage inputs at every reachable tier (Puddle Punch's T3 `Damage` was −24 before the A6 fix; any
  negative one makes the bound +∞ unless the ability is left `unmodelled`, whose props no row reads), and when a damage input
  carries a `heavy_melee` scale the hero's heavy melee spirit scaling is ≥ 0; tick and pulse intervals do not scale; cooldowns
  (a profile's cooldown, a build-up's per-target cooldown (M59), `AbilityCooldown`, `AbilityChargeUpTime`) can only shrink (cooldown coefficients ≥ 0, spirit
  coefficients ≤ 0, no other scale, a weapon or melee scale included);
  an ability's gap between charges (`AbilityCooldownBetweenCharge`, M53) follows the same rule (it is not cut by cooldown
  reduction, so in practice it is fixed; a gap that grew with spirit power would give fewer casts at the ceiling);
  item props scale only with spirit power and boons;
- no item has a magazine-limited clip modifier (M35), and stack caps (`max`, `ramp.cap`) do not scale with spirit power;
- **ability modifiers (M56)** are allowed, and each is an item-like ingredient source, under these preconditions (any failing
  one makes the bound +∞, with the reason `<ability>…` in `reasons`): (a) no ability modifier is an extra cast (`extraCast`,
  M31: a row, which D⁺ would lose with the modifiers) or a magazine-limited clip modifier (M35); (b) no product (M50) in an
  ability modifier or in a condition it reads; (c) a modifier's value, and its resist-ignore chance, is affine in spirit power
  and boons at every tier 0–3 (the check reads all of them, not only the tiers a problem can reach): a scale of another type (weapon, melee, duration, range, cooldown, charges)
  with a coefficient other than 0 fails (A16's inert types cannot move a value and are allowed), and a spirit coefficient
  below 0 after `negate` fails (the value would fall as spirit power rises: not needed by the argument in M40.2.5, but the
  data has none and the fence keeps every ability ingredient non-decreasing in spirit power); (d) the `max` and `ramp.cap` of a
  stacks condition a modifier reads scale only with boons (a stack cap does not scale; the spirit power ceiling reads it), and a
  context condition's threshold only with spirit power and boons (the engine reads it at zero spirit power and no weapon or
  melee figures); (e) **no stat is ignored without a reason, and a penalty is dropped only where that is provably safe** (the
  table in the next paragraph; it applies to items and abilities alike, and is checked once the spirit power ceiling is known,
  for every modifier that counts under the settings and the reachable tiers). A modifier's condition is a toggle, stacks or context condition (or an ability slot), fixed by the settings
  as for an item (M40.2.1); the one build-dependent gate, `requires: 'spirit_damage'` (M20), counts as met;
- **timed conditions (M57)** need no precondition of their own: D⁺ drops `lasts` from every ability condition, so a timed condition
  is plainly on there (its share is at most 1, so the boosters' full-value ingredient is at least the engine's value × share,
  for every stat whatever its sign: a penalty is dropped or fails as untimed, since value × share lies between the value and 0).
  The Dataset check keeps the shapes that would escape that argument out of the data (a timed modifier that moves its own window
  or carries a resist-ignore chance or an extra cast; a timed condition on anything but a modifier or a bullet-triggered row; a
  channel row on an ability with a timed condition; a timed spirit power buff in a hero whose window or cooldown scales with
  spirit power);
- **ability-owned bullet-triggered rows (M58)** take the item-row envelopes, which read the chance and the proc's own cooldown as
  item values: those two refs carry only spirit and power_increase scales at every tier (A16's inert types allowed), and the row
  is not magazine-limited, not a page-chain rate, and has no %-of-hit amount (an ability row has no triggering hit); any failing
  one gives +∞ with the reason `<ability>.<row>…` (`abilityBulletProblems`). Every other input is a damage input, held to the
  rules above;
- **M59 / M60 and the `cooldown`-scaled damage input (Task 4).**
  *A `cooldown` scale on a damage input* (Card Trick's `CardResourceGenPctScale`, coefficient −1, a factor of the `product` in a
  build-up's `perHitPct`). What the engine computes: after the additive scales (spirit, boons, weapon, melee) the value is multiplied
  by `1 − coef × C/100`, C the ability cooldown % of the resolution context (A14; no step at C = 0), so with coef −1 it is
  `(base + additive) × (1 + C/100)`. **Condition:** such an input is non-decreasing in the boosters when (i) its `cooldown` coefficient is ≤ 0
  (the factor `1 + |coef| × C/100` is ≥ 1 and rises with C), (ii) its additive part (base + boons, sign included, at every tier) is ≥ 0 (the
  existing "negative value under a multiplicative scale" rule) and its other coefficients obey the damage-input rules (spirit etc. ≥ 0; in a
  product or percent bonus, no negative coefficient of any other type), and (iii) the engine pass reads C at the node's ability cooldown %
  ceiling, which is ≥ every completion's C (the ceiling sums non-negative ingredients: penalties count 0, M40.2.3, and carries what the abilities
  give, M40.2.5). Then value(C_real) ≤ value(C_ceiling) for each factor, each is ≥ 0, so the product and the rows built on it are
  non-decreasing. A `cooldown` coefficient > 0 on a damage input (the value falls as C rises) fails, as does a negated ref whose effective
  coefficient is then > 0, and any non-zero `charge_cooldown` scale (never applied, M53). Before this task every non-zero `cooldown` scale on a
  damage input failed. Evidence: `packages/optimiser/test/ae9-bound.test.ts` (Infernus with a Card-Trick-shaped build-up and a cooldown-limited
  build-up at different tiers: brute force over small pools for weapon, combo and fight measures; the property run; failing cases).
  *A build-up's per-target cooldown* is a cooldown field: it can only shrink (coefficient of `cooldown` ≥ 0, spirit ≤ 0, no duration, range,
  charge or weapon scale), and the per-node check (`cooldownsStayPositive`) reads it like any other cooldown. Ability cooldown % cuts it only through a
  `cooldown` scale the prop carries: the bound's value is the prop's affine part at its smallest over the spirit range times `1 − coef × C/100` at
  the ceiling C (the engine's, smaller, real percent gives a larger value). A build-up cooldown on an **item** row fails (the item envelopes and the
  tangent bound read none; the Dataset check keeps it off items too).
  *A per-hit stack ramp* (M60) adds no precondition: it counts at min(cap, max) like any stored ramp (M40.2.1) because the average over firing
  seconds never exceeds the cap; its `perHit` and `headshotBonus` are never read by the bound. The stacks condition's cap and max follow the M56
  rules (they scale only with boons).
- **M40.1 (e), every self or enemy stat a modifier can name.** *Fails (+∞) when the value can be below 0 over [0, SP̄]:*
  `fire_rate_pct`, `clip_size_pct`, `clip_size_flat` and `reload_time_pct` (the fight bound anchors the rate at `rpsLow`, the
  clip at `clipLow` and the reload at its base; a build that fires slower, holds less or reloads slower than the base is below
  them, so dropping the penalty is not an upper bound: found by counterexample, Infernus −30% fire rate and Atlas −2 rounds, bound
  below the truth); an enemy `spirit_damage_reduction` (M9: the damage factor is 1 − Σ/100, so a negative one raises the damage
  taken); and **any** `spirit_power` / `spirit_power_pct` whose value can be below 0, for every hero, items and abilities alike
  (total spirit power must stay ≥ 0 so that every value is read inside [0, SP̄]: with spirit power below 0 a spirit-scaled value
  that is ≥ 0 on [0, SP̄] goes negative and the anchors read spirit power 0 as the least; found by counterexample, Atlas with
  clip 1 + 0.01 SP and −320 spirit power; no item in the dataset has such a value). *A penalty counts as 0, provably safe because every engine step is
  non-decreasing in the stat (M40.4) and no anchor reads it:* `weapon_damage_pct`, `flat_weapon_damage`, `crit_bonus_scale_pct`,
  `melee_damage_pct`, `heavy_melee_damage_pct`, `ability_duration_pct`, `ability_range_pct`, `ability_cooldown_pct` (the per-node
  check, M40.1, only guards the large positive side), `ability_charges`, `item_cooldown_pct`, `amp_additive`,
  `amp_multiplicative`, `amp_instance` (enemy; a negative amp lowers the damage taken), a positive
  enemy `spirit_damage_reduction` (it cuts your damage), `max_health`, `max_health_pct`, `bullet_resist`, `spirit_resist`
  (effective health is monotone in them, so the booster ceiling holds). *Shred* stats count `|value|` (M8 takes the strength).
  *Resist-ignore chance* clamps to [0, 100] (a negative chance is 0); a modifier that carries one also keeps its own stat and
  value, which the engine applies, so that stat and value go through this table like any other (a fire rate −30 with a chance fails). *Inert for your damage, ingredient irrelevant:*
  `headshot_flat_damage` and `falloff_range_pct` (not applied, notApplied), `bullet_speed_pct`, `melee_resist`, the two
  lifesteal stats (displayed only), `enemy_weapon_damage_pct` and `enemy_fire_rate_pct` (lane output only), a self amp and an
  enemy modifier on a non-enemy stat (the engine ignores both). Fields: `scope` and `appliesTo` key the ingredient;
  `exceptUltimate` counts for the ultimate too (optimistic); `requires: 'headshots'` is fixed by the settings;
  `requires: 'spirit_damage'` counts as met; `extraCast` and `magazineLimited` fail (above); `negate` flips the value before
  all of this.
- a ref with `negate` (M1) is read with every slope's sign flipped, so a negated prop whose value falls as spirit power
  rises fails the damage-input rule above (gate finding I3);
- a prop with a multiplicative scale (A14: duration, range, radius, cooldown) has an additive part (base + boons, sign
  included) ≥ 0 at every tier, since a multiplicative scale moves a negative value the wrong way;
- a refreshing build-up (M37) triggers a row whose per-second damage cannot fall as its duration grows: a DoT without a ramp, a
  pulse, or a percent-of-health row that is not compounding on current health (M40.6 bounds the build-up by that per-second
  damage);
- **ability-pass Stage 2 forms (M50–M52)** appear on ability rows only (the Dataset check rejects them on an item, and the bound
  fails here on one too, on an item damage profile and on a `product` in an item modifier or condition alike, since its item
  terms read item values as affine in spirit power); so the item preconditions above are
  unchanged. On ability rows: every factor of a `product` (M50) and every percent bonus `multipliers[].pct` (M51) is ≥ 0 at
  zero stats (base + boons, sign included, every tier; a const one ≥ 0) and has no negative coefficient of any scale type.
  Then each is ≥ 0 and non-decreasing in every stat, so a product of them is too. A row with percent bonuses holds its
  amount refs (amount, dps, per-pulse, percent rate, % of hit, ramp increase and cap, `maxAmount`, `percent`) to the same
  rule, so (amount) × Π(1 + pct/100) is a product of non-negative non-decreasing values (a negative amount would fall as the
  bonus grew). A product sits only in a damage-input field or a fixed field (not in a cooldown, whose rule is "can only
  shrink"). The bonuses' conditions are toggles or context conditions (no stacks; Dataset check), fixed by
  the settings as every condition is (M40.2.1). `healthScaling.maxAmount` and `amountPctOfHealth.percent` are damage inputs
  (the rule above); `healthScaling.fromPct` / `toPct` are fixed fields (they may not scale). Target health is a setting, so
  the interpolation weight w ∈ [0, 1] is fixed and (1 − w) × amount + w × maxAmount is non-decreasing; a percent-of-health
  hit is percent × a fixed health, non-decreasing in percent. Evidence: `soundness.test.ts` ("M50–M52": Infernus with every
  form, brute force at 100%, 40% and 20% target health, combo and fight; one failing case per precondition, bound +∞),
  `bound-property.test.ts` (the same hero, random problems with target health drawn from 100% down to 10%).

**Per node** (`cooldownsStayPositive`, checked in `boundWith`): the engine reads a cooldown ≤ 0 as "no cooldown" (A14 lets
(1 − c × cooldown%/100) go below 0; M18 floors item cooldowns at 0), which means one cast: fewer casts, not more, so the
engine is monotone in cooldown reduction and spirit power only while every cooldown stays positive. Each cooldown-like
value the measure can read (an ability's or item's `AbilityCooldown`, `AbilityChargeUpTime`, a profile `cooldown`, at every
tier) that is positive with no stats must stay positive at the node's ceilings (the boosters' spirit power, the sum of every
ability cooldown % ingredient, the sum of every item cooldown % ingredient), and no factor 1 − c × cooldown%/100 may reach 0.
Since M56 the ceilings already include what the abilities give (the boosters carry the ability vector, so the spirit power and the
ability cooldown % ingredient sums contain it): an ability that gives 100% cooldown reduction makes every node +∞, as an item would.
Then the value is positive in every completion (each is at or below the ceilings) and the steps below hold. When the check
fails the node's bound is +∞: the node is never pruned, so its whole subtree is explored and scored exactly, and "proven"
still means what it says. (Today's largest ability cooldown % across every item is 97% with coefficient 1, so it never fires
on the data.)

**Phase 2 safeguards.** A bound that is NaN counts as +∞ (`sane`), in phase 2 and inside `boundWith` (an item value that is
NaN would otherwise drop out of the knapsack); a NaN comparison never prunes (gate finding I1). The incumbent phase 2 starts
from (and `optimise`'s "Keep proving" incumbent) is re-scored under the current request, exhaustive tiers and `minEhp`, before
it can prune anything, so a value carried over from other settings is never reported as proven (I2).

**M40.2 Ingredients.** Every item i becomes a vector aᵢ ≥ 0 of additive "ingredients", one per (stat, target, damage scope,
ability filter), plus its listed cost on its category's spend (M11):
1. A modifier counts when the engine would count it under the settings. Toggles, stack counts, context conditions (distance,
   target health, M14) and ability slots are functions of the settings alone, identical for every build, so they are taken
   exactly. (Spec 6.6.3 said "conditions count as on"; the exact state is tighter and equally valid because it does not vary
   between builds, and the spec now records this as an amendment. Close Quarters at 20 m adds nothing to any build, real or
   bound.) The two build-dependent states are taken optimistically: `requires: 'spirit_damage'` (M20) counts as met, and in a
   fight a stored ramp (M38) counts at min(cap, max), at least its time average; this holds everywhere the bound reads a
   condition, including the gate of an extra cast (M31) in the fight.
2. Values are affine in spirit power (M1, A15), so the largest value over [0, SP̄] is at an end; SP̄ is a spirit power ceiling
   for every build: M2's (boons + flat + investment) × Π(1 + %), with the flat sum and Σ ln(1 + %) each at their M40.3 knapsack
   maximum over the pool under the souls and slots, and the spirit spend at min(souls, every spirit item's cost); **M56:** plus
   what the abilities give: the flat sum gains Σ over the abilities of the largest, over the tiers the ability can reach, of
   its flat spirit power modifiers (each at zero spirit power, ≥ 0, times its stack ceiling), and the Σ ln(1 + %) gains the
   same for spirit power % (a modifier below its tier, or an ability left locked, gives 0; conditions are not looked at, a
   superset). Each ability's term is ≥ its contribution in every tier set, so SP̄ ≥ the spirit power of every build. (It was every
   pooled item at once; Thermal Detonator's shred, the only spirit-scaled modifier today, read 44% there against about 8% in a
   real Early build.) Shred strength is |value| (M8).
3. **Penalties count as 0** (spec 6.6.3) only for the stats M40.1 (e) lists as safe: a negative contribution to such a
   stat is dropped (Cursed Relic's and Cheat Death's −amp), a positive enemy spirit damage reduction is dropped, and self-target
   amps (which the engine ignores) are ignored. A penalty on fire rate, clip, reload, any spirit power penalty, or a negative enemy
   spirit damage reduction fails M40.1 instead.
4. Combination: additive stats sum. Spirit power % and multiplicative/instance amps multiply, so their ingredient is
   Σ ln(1 + v/100). Shred combines to 1 − Π(1 − rᵢ) ≤ Σ rᵢ, so its ingredient is Σ|v|. Armor Piercer chances combine as independent
   events (M32), so the ingredient is Σ −ln(1 − p).
5. **Ability modifiers (M56).** An ability's modifiers are ingredient sources by the same four rules, with three differences:
   they cost nothing (no spend ingredient), they read the ability's props as its tier leaves them (A6, the engine's
   `applyUpgradeDelta`) and they count only from their `minTier`. For ability i and tier t, let c_{i,t} be the vector of its
   modifiers' contributions at tier t (the sum over its modifiers, per ingredient, each by rules 1–4 with the item helpers read
   at that tier: the ability's conditions at their settings, its values at the larger end over [0, SP̄]). Let T_i be the tiers of
   ability i that appear in some valid tier set (spec 5.2; `locked` is absent and contributes 0). The **ability vector** is
   A_I = Σ_i max_{t ∈ T_i} (c_{i,t})_I, per ingredient I. For a valid tier set τ the engine counts c_{i,τ_i} for each unlocked
   ability i and nothing for a locked one, and every c ≥ 0 (penalties count 0), so (Σ_i c_{i,τ_i})_I ≤ A_I. A is added to x(P)
   at every node, to X (M40.3), to the booster values (M40.4) and to the tangent bound's x(P) (M40.10).
So for every completion and every valid tier set τ, each stat the engine resolves is at most a fixed non-decreasing function of
x(C) + a(τ) ≤ x(C) + A, where a(τ) = Σ_i c_{i,τ_i} and x(C) = Σ_{i∈C} aᵢ. This holds because the engine pools modifiers of items
and abilities alike (`collectActive` over every owner, M56), so each stat's combination rule (sum, Σ ln(1 + v/100), shred ≤ Σ|v|,
chance Σ −ln(1 − p)) acts on the union, and each rule is monotone in every term.

**M40.3 Ingredient ceilings.** X = x(P) + A + LP(R) (A: the ability vector, M40.2.5; 0 when no ability carries a modifier), per ingredient, where LP is the smaller of two relaxations of
max Σ vᵢzᵢ (Σ cᵢzᵢ ≤ B, Σ zᵢ ≤ K, zᵢ ∈ {0, 1}): Dantzig's fractional knapsack on the souls alone, and the top-K values on the slots
alone. Each drops a constraint and relaxes integrality, so each is ≥ the integer maximum, and X ≥ x(C) for every completion.
**Green split:** while P still needs n greens, every completion owns at least n greens of R, which cost at least G = the n
cheapest greens' costs, so its non-green items fit in B − G souls and K − n slots. Its value is then at most LP(greens of R; B, K)
+ LP(non-greens of R; B − G, K − n), and the bound takes the smaller of that and the plain LP. (With the default minimum of 3
greens the plain LP lets the whole budget go to damage items, so without the split no node can be bounded below the
unconstrained optimum.) Component exclusions only shrink the set of completions and are ignored. Every knapsack below (the row
knapsack of M40.9 and the LPs of M40.10, where an item's rows are bounded with the item bought and n, G recomputed) uses this.
**Exact knapsack** (`dpRoom`, Part C of the gate fix round): the row knapsack of M40.9 and the knapsacks of M40.10 take the
integer maximum of Σ vᵢzᵢ over z ∈ {0, 1} with Σ cᵢzᵢ ≤ B, Σ zᵢ ≤ K and at least n greens of R, by dynamic programming over
(cost units, item count, greens) when the costs share a unit (today every item costs 800 × 1, 2, 4 or 8) and B is at most 64
units; otherwise the LP above. It relaxes only the component exclusions, so it is ≥ the maximum over the completions, and it is
≤ the LP. Items with v ≤ 0 are dropped except the n cheapest zero-value greens, the only ones a completion needs for the quota.
The ingredient ceilings X stay on the LP (a programme per ingredient per node would cost more than it saves).

**M40.4 One optimistic engine pass.** A transformed dataset D⁺ scores one build: three synthetic "booster" items whose constant
modifiers are X (multiplicative ingredients as e^X − 1; shred as pieces of at most 100 whose sum is Σ, which combine to at least
the real M8 value; the chance as 1 − e^−X) and whose costs are the spend ceilings (so M11 gives at least the real investment),
plus each row item reduced to its damage rows (cost 0, stat modifiers removed, extra casts kept), **and (M56) every ability with
its modifiers removed**: the boosters carry them (A in X), so nothing is counted twice, and the abilities' rows read the same
node-wide stats at every tier, whichever tier set is scored. Counted triggers are relaxed:
M27/M34/M36 procs fire once (the real count is 0 or 1 for every limited proc; an unlimited counted proc is multiplied by
min(unlocks, 4) in M40.8), and M33's health base is the full current health (larger than the base after the triggering hit).
Every engine step is non-decreasing in the booster values: M2; M3 (base, weapon %, additive amps); M4 (sustained =
c·h·p/(c/r + R) rises with r, and with c because R is constant or d + t·c); M7 (crit reduction ≤ 100, so the blend rises with crit
bonus scale); M8 (damage taken rises with shred; with Armor Piercer and a resist ≥ 0 the A27 blend rises with the chance since
the proc form 1 + Σshred is at least the normal form; with a negative resist the chance is dropped and one shred piece makes
the normal form at least both forms, and past 100 shred there is no bound); M9; M11 (steps); M18; A14 and A15 (by M40.1);
M19; M22 (linear in a non-decreasing triggering hit); M24–M26; and every row kind (ticks = floor(duration/interval) rise with
duration). **M54:** the figures an ability prop's weapon or melee scale reads are non-decreasing in the boosters: L = (base +
boons) × (1 + 0.5 W/100) × (1 + M/100) and H = (base + boons + h·SP) × (1 + 0.5 W/100) × (1 + (M + HM)/100) rise with weapon % W,
melee % M, heavy melee % HM and (h ≥ 0, M40.1) spirit power, each factor positive (the boosters' percentages are ≥ 0, penalties
counting 0, M40.2); B = (bullet + boons + b·SP) × (1 + W/100) rises with W and (b ≥ 0, M40.1) spirit power, and leaves out flat
weapon damage; weapon % is itself a booster stat (items plus the M11 investment step of the weapon booster's spend ceiling);
boons are fixed by the souls. With the coefficients ≥ 0 (M40.1) base + c·L, base + c·H, base + c·W and B × burst × (1 + Σc/100)
are non-decreasing, and the row's mitigation after them is unchanged. The engine pass reads them from the boosters' own
stats, so no new envelope is needed. The engine steps that are not monotone are replaced by envelopes in M40.6–M40.8.

**M40.5 Ability tiers.** In D⁺ no ability carries a modifier (M40.4, M56), so an ability's rows depend only on its own tier and
the stats, and the engine runs once per uniform tier vector [t, t, t, t] and reads each ability's rows at each tier it can reach
alone. (Without that, ability j's tier would change ability i's stats, and so its rows: the old precondition. With it, the
coupling is carried by A, M40.2.5: ability i at tier t reads stats ≥ those of any real tier set, because A takes the best
tier of every ability, including j's and i's own, ingredient by ingredient; the rows are non-decreasing in the stats, M40.4, so
the row read at tier t in D⁺ is ≥ the row of any tier set that gives ability i tier t.) "The stats" include, since M54, the
weapon and melee figures (L, H, B, weapon %): they come from the node's boosters (items, investment and the ability vector),
not from any ability prop, so the rule holds. The weapon measure reads no ability rows, only (M56) the stats the abilities
give, which the boosters carry: its D⁺ pass runs with every ability locked. The bound never reuses an ability row across nodes: every node's engine pass (the tier variants
with its boosters) builds them again, and the engine's own caches key rows by the resolved stats. An ability row stays
spirit delivery (M43) whatever its damage type, so in a Spirit build the weapon, melee and heavy melee boosters now raise the
weighted ability sums, and in a Gun build those rows weigh 0 as before; both are the engine's own weights, so no step changes.
Item relevance (spec 5.1, `relevance.ts`) keeps weapon and melee items for a hero with such scales in every measure that reads
ability rows and every build type, so no completion that owns them is dropped before the bound sees it. A sum that
separates by ability (the combo's ability per-use × charges, the fight's ability casts) is maximised exactly over the problem's valid tier
sets: tighter than spec 6.6.1's "each ability at its best tier on its own", and valid. Terms that couple abilities (extra casts,
ability-triggered procs, the largest triggering hit) use each ability's best reachable tier on its own, summed over the best
`unlocks` abilities (spec 6.6.1). (The M20 gate already counts as met.)
**Charges (M53).** Whether an ability is charged, and its base count N0, are fixed by its tier (the `AbilityCharges` prop with
the tier's upgrades, no stat scaling; `AbilityCooldown` at the tier), so the per-tier rows read at the node's ceilings carry
N = N0 + the node's `ability_charges` ceiling (a sum ingredient, M40.2; possibly fractional, only whole charges count, and
⌊N0 + x⌋ is non-decreasing in x) and the gap (no stat moves it, M40.1). Each tier's term uses that tier's own count, so the
"highest reachable tier" is taken by the tier maximisation itself. The combo term of an ability is its per-use sum × ⌊N⌋;
an extra cast (M31) still repeats one cast (the per-use sum alone).

**Ability-owned bullet rows (M58).** An ability's bullet or headshot procs and build-ups (and the rows they fire) are not casts
in any measure: the ability sums of M40.5 skip them (`castless`), including the largest triggering hit and the extra-cast per-use,
as the engine does. Their value at tier t, read from the engine's D⁺ report of the uniform tier vector [t, t, t, t], is the
item-row envelope of M40.6 (weapon), M40.8 (combo: the hit and its nested rows once) or M40.7 (fight: a rate row over firing
seconds, weighted by `deliveryOf('ability', profile)` = gun), with the ability's tier as in M40.5: the row's value at each tier is
added to that ability's weapon / combo / fight map and the tier sets maximise the sum exactly. The weapon measure therefore runs
the tier variants (it ran with every ability locked before) for a hero with such a row. A timed gate (M57) is plainly on, so the
envelope is the unwindowed one, at least the windowed real value: the fight counts firing seconds inside windows, which are at
most all of them, and outside a fight the steady share is at most 1. The tangent bound (M40.10) has no model for these rows, so
for such a hero the weapon measure takes the separable bound alone (`weaponRows` returns null): still valid, looser. Relevance
keeps weapon items for the combo of such a hero (`heroHasBulletRow`).

**M40.6 Weapon measure** (`weaponSustainedDps + procSustainedDps`). The weapon row is the engine's (M40.4). Per item:
- bullet/headshot proc: r₀ × (main hit + nested per-use), r₀ = min(hits per second × c′, 1/cooldown) with c′ the chance (A11), or
  for M23 page_chain (`pageChainEnvelope`) c′ = min(1, c/(1 − c)) for c < 1, with the cooldown cap; c′ = 1 with the cap for c = 1;
  c′ = 1 without the cap for c > 1. Derivation: the engine's max(1, floor(…)) makes the page rate ≤ h for every c;
  floor(h·cd + 1/c + δ) > h·cd + 1/c − 1, so for c < 1 the rate h/floor(…) < h/(h·cd + 1/c − 1) ≤ min(h·c/(1 − c), 1/cd); with
  c = 1 the floor is ≥ floor(h·cd + 1) > h·cd, so the rate < 1/cd; with c > 1, 1/c < 1 and floor(h·cd + 1/c) can be below h·cd
  (h·cd = 2.1, c = 2: floor 2), so only the rate ≤ h remains (gate finding I3). The envelope is non-decreasing in c, so the
  largest chance over the spirit power range is used. M35's magazine count uses the chance itself (no rate model). The weapon
  measure also keeps the step before the last relaxation (`pageChainRateCeil`): for c ≤ 1 the rate is
  < h/(h·cd + 1/c − 1) = 1/(cd + K/h) with K = 1/c − 1, and ≤ h, the smaller kept (Tesla Bullets at 15 hits/s and cd 0.2:
  1.73/s against the engine's 1.67/s, where c/(1 − c) gives 2.6/s).
  A24's cap (rate ≤ 1/nested duration) is dropped: with a nested DoT it is not monotone in duration %.
- magazine-limited proc: the engine's sustained value (clip × chance × hit ÷ cooldown, monotone).
- build-up: with `refreshOnHit` (M37) the triggered row's per-second damage (uptime ≤ 1; the uptime term is not monotone in fire
  rate); otherwise bullets per second over the reload cycle ÷ shots × the triggered per-use damage (A24's cap dropped). With a per-target cooldown (M59, abilities only) the rate is
  min(bullets per second over the reload cycle ÷ shots, 1 ÷ the smallest cooldown): the engine's rate is the same minimum with A24's cap
  and a larger or equal cooldown (M40.1), both factors of the minimum are non-decreasing in the ingredients (shots shrink with the per-hit %,
  the cooldown with cooldown reduction).

**M40.7 Fight measure** (M38). Weapon: hit × pellets × A, where A is the rounds fired in [0, T). The time to fire amount a is
a/r + (reloads before a) × reload, non-increasing in the fire rate r and, when the reload does not depend on the clip, in the clip;
so A is largest at the ceilings. For reload-single heroes (reload = delay + time × clip) A is maximised over every whole clip
between the base clip and the ceiling. Rate rows (procs, build-ups): rate × firing seconds = min(chance × pellets × A,
firing seconds ÷ cooldown) × damage, with firing seconds ≤ min(T, A_max ÷ base fire rate) (firing time can fall as r rises, so it
gets its own ceiling); magazine-limited rows also ≤ per-use × uses; refresh build-ups per-second × firing seconds; others
pellets × A ÷ shots × triggered per-use; a build-up with a per-target cooldown (M59) min(pellets × A ÷ shots, ⌈T ÷ the smallest cooldown⌉) × triggered per-use (the
engine's triggers are at least one cooldown apart from the first, so at most the cast count of a row with that cooldown, M38; and each needs
shots hits, so at most the hits ÷ shots). Casts: each cast at t adds perUse × min(1, (T − t)/duration), not monotone in duration
(ticks are floored); it is bounded by min(perUse, ρ × (T − t)) with ρ the row's steady per-second damage (DoT without ramp, pulse,
non-compounding percent of health, where perUse ≤ ρ × duration), else perUse; a zone row (M42) takes perUse (it spreads over
min(duration, stay), so near T it can outrun ρ × (T − t)); a passive endless pulse adds perSecond × T.
The cast times are the engine's own (`castTimes`, exported as `abilityCastTimes`), charges included (M53). The k-th cast time
is t_k = max(t_{k−1} + gap, r_{k−N}) (r_j = the end of the j-th recharge, r_j = max(r_{j−1}, t_j) + cooldown; t_k = max(t_{k−1}
+ gap, 0) for k ≤ N), a max-plus recursion, so by induction on k every t_k and r_j is non-decreasing in the cooldown and the
gap and non-increasing in N (r_j is increasing in j, and a larger N reads an earlier r). At the ceilings (largest bonus
charges, shortest cooldown; the gap does not move) every cast comes no later than in any completion and at least as many fall
in [0, T); each term min(perUse, ρ × (T − t)) is non-increasing in t, so the sum is a ceiling. The weapon term ignores the locks
of charged channels as it ignores every lock (A only falls with locks). Evidence: `soundness.test.ts` ("M53": a synthetic Pocket
with a charged instant, a charged channel, and a charged zone row whose toggle gates a bonus, brute force for combo and
fight any / spirit / gun, partials with Extra Charge, Rapid Recharge and cooldown reduction; Seven and McGinnis on the real
data; the gap precondition fails at +∞), `bound-property.test.ts` (the synthetic hero with Extra Charge always in the pool;
six real charged heroes with Extra Charge and Rapid Recharge). With the bound of the previous commit the brute-force cases fail.
Ability-triggered procs: fires ≤ min(the best `unlocks` abilities' cast counts, 1 + floor(T ÷ the proc's period)) × the per-fire
damage (M38's greedy firing is not monotone in cooldowns, its count is). Extra casts: the item's cast count × the extra per-use.

**M40.8 Combo measure** (`fullComboDamage`). Abilities as M40.5. Item rows: a proc adds its hit and its nested rows once (M15,
M26), times the count ceiling of M40.4; an ability-triggered %-of-hit proc (M22, Mystic Reverb) is scaled from the engine's
first triggering hit to the largest hit any reachable tier gives, in the imbued slot when the item has one (the proc is linear
in that hit); instant, DoT, pulse and percent rows add their per-use; build-ups add nothing; an extra cast (M31) adds the
per-use of the best `unlocks` matching abilities at their best tiers.

**M40.9 Assembly.** U = base (weapon row, or the tier maximum of M40.5) + Σ over P's row items + the M40.3 knapsack over R's row
items with values wᵢ. Each wᵢ is at least item i's row contribution in any completion that owns it (it is evaluated at X ≥ x(C)
and every envelope is monotone), and R's row items in a completion satisfy the souls and slots, so the knapsack covers them.
A node is infeasible (−∞) when the slots, the souls or the cheapest greens still needed do not fit, or when the boosters'
effective health (M39 is non-decreasing in max health and resists) is below `minEhp`.

**M40.10 Tangent bound (weapon measure).** Each row of the weapon measure is at most exp(ℓ(x)) with ℓ concave in the ingredient
vector x:
- weapon: ℓ = log B₀ + log(1 + (W + h_w(spend_w))/100) + log(1 + A⁺/100) + Σ ln(1 + mᵢ) + log crit(CB) + log taken + log S + const,
  where B₀ = base + boons + spirit scaling × SP(x), SP(x) = P̄ (boons + flat SP + h_s(spend_s)), h = the upper concave hull of the
  investment table (≥ every step), P̄ = the node's ceiling of Π(1 + spirit power %); crit is affine in crit bonus scale; taken ≤
  1 + S_h/100 − ρ e^(−Y) for resist ρ ≥ 0 (since (1 − p)(1 − ρ + C) + p(1 + Σ) ≤ 1 + S_h − ρ(1 − p), C ≤ Σ ≤ S_h, p = 1 − e^(−Y)) and
  ≤ 1 − ρ + S_h/100 for ρ < 0; S = rounds per second over the reload cycle = 1 / (1/r + R/c), so log S = −log(e^(−u) + d̄ e^(−v) + t̄)
  with u = log r(x), v = log c(x) concave (clip without its floor; with spirit clip scaling c̃(1 + CP) + CF ≤ c̃(1 + CP)(1 + CF/c₀)),
  and −log-sum-exp is concave and non-decreasing in u and v. The fire rate factor is 1 + (FR + a·SP(x))/100, with a = the hero's
  fire rate % spirit scaling when its rounds-per-second scaling is 0 (A8, as the engine applies it), else a = 0. Reload % ρ is
  in the model (Part C): M16's factor 1 − ρ/100 has a concave log, which on [0, ρ̂] (ρ̂ the node ceiling, ≥ ρ in every
  completion) lies above its chord κρ, κ = log(1 − ρ̂/100)/ρ̂, so e^(κρ) ≤ the real factor and
  log S ≤ −log(e^(−u) + d̄ e^(κρ − v) + t̄ e^(κρ)): every exponent is convex, so the log-sum-exp is convex and its negative
  concave, non-decreasing in u, v and ρ (ρ̂ ≥ 100: no reload, as before). Item cooldown % and spirit power % are held at the
  node's ceiling (the model is non-decreasing in each; they are not log-concave). Each piece is the log of a positive concave
  function, a linear function, or −log-sum-exp of convex arguments, so ℓ is concave; every piece is also non-decreasing in
  every ingredient.
- props: an item prop the model treats as a constant is taken at its optimistic end over [0, SP̂], SP̂ = SP(ceiling) the node's
  spirit power ceiling (gate finding I3; it was spirit power 0, the worst end for a cooldown with a spirit coefficient ≤ 0 or a
  damage input with one ≥ 0): cooldowns and charge-up times at their smallest, proc chance, crit bonus and build-up per hit at
  their largest. Hits and durations are affine pieces log(b + k·SP(x)) (k ≥ 0 by M40.1), durations times log(1 + duration %/100).
- procs: log(rate) = min(u + log(pellets × c′), −log cooldown) (a minimum of concave functions), and for a page chain also
  −log(cd + K e^(−w)) with w = log of the trigger's hits per second (M40.6; concave and non-decreasing in w, w concave in x),
  plus the log of the damage built
  the same way (amount affine in SP; % of the weapon hit after amps; DoT ≤ DPS × duration × (1 + duration %); one magazine for
  M35). A proc's hit and each nested row are separate rows, because a sum of log-concave functions need not be log-concave.
For a concave ℓ, ℓ(x) ≤ ℓ(x₀) + g·(x − x₀) for any x₀ where ℓ(x₀) is finite and supergradient g. With x(C) = x(P) + Σ aᵢ, the
largest right-hand side over the completions is at most ℓ(x₀) + g·(x(P) − x₀) + knapsack(g·aᵢ) (M40.3, the exact knapsack where it
applies). Any such x₀ is valid; eight Frank-Wolfe steps pick x₀ (x₀ moves by 2/(k + 2) towards the LP optimum of the last
linearisation; the earlier full step zig-zagged between two vertices) and the smallest bound is kept. A point where
ℓ = −∞ gives no tangent (gate finding C1: a 100% resist and no shred in P makes the damage-taken piece log 0): the first
point then moves to the node ceiling X̂ (M40.3, X̂ ≥ x(C) for every completion); since ℓ is non-decreasing, ℓ(X̂) = −∞ means
the row is 0 in every completion and its bound is 0; a later Frank-Wolfe point with ℓ = −∞ is skipped; with no finite point,
or a NaN, the row's bound is +∞, never 0. An item's rows are bounded with the item bought
(its ingredients added, its cost and slot taken), and a knapsack chooses which of R's row items are bought ("separate").
**Joint relaxation** (Part C): the separate form gives every row the whole budget. For a row with best tangent
t(z) = lin₀ + Σ vᵢzᵢ (z the choice of R's items), t(z) ≤ t⁺(z) = lin₀ + Σ_{vᵢ>0} vᵢzᵢ ∈ [lo, hi] for every completion, with
lo = lin₀ and hi = its bound's log. exp is convex, so on [lo, hi] it lies below its chord: e^t ≤ e^lo + β(t − lo),
β = (e^hi − e^lo)/(hi − lo), a linear function of z. A row that exists only when item k is bought is at most
e^lo·z_k + β Σ_{i≠k} vᵢzᵢ (≥ 0 at z_k = 0; the chord at z_k = 1, where lo and hi already include k). The sum over the rows is
one linear function of z, and one knapsack over it (souls, slots, greens shared by every row) bounds every completion.
`tangentBound` returns min(separate, joint) and `boundWith` min(M40.9, M40.10): all are valid.

**Evidence** (`packages/optimiser/test/phase2.test.ts`): the bound is at least the brute-force optimum of every completion of 200
random partial builds (budgets ≤ 9,000, six candidates, all three measures, Cursed Relic with its curse on, Escalating Exposure,
Close Quarters at 0 m and 20 m, Tesla Bullets, completions crossing the 4,800 weapon investment step); the tangent bound alone
on 60 more (reload-single, spin-up and clip-scaling heroes, headshots, negative resist, Armor Piercer, procs); phase 2 proves and
equals brute force on 20 small problems, and under a `minEhp` floor. `soundness.test.ts` and `phase2-nan.test.ts` hold the gate
findings' regression cases (100% resist for bullet and spirit, NaN bounds, stale incumbents, and each I3 hole on a modified
dataset). The randomized property run (`scripts/bound-property.ts`, a seeded slice in `bound-property.test.ts`): random heroes
(all 44), all three measures, fight windows 3 to 30 s, souls 3,000 to 20,000, green minimum 0 to 2, `minEhp` on about 15% of
problems, target resists from −30% to 100% (exactly 100% on about a third of problems), crit reduction, distance, headshots,
target health, random toggles, stack counts and ability slots, 3 to 5 of 39 "tricky" items per problem. On the final bound
(Part C included): 700 problems (seeds 1 to 10 with 7 candidates and 8 partials; seeds 11 to 13 with 9 candidates and 12
partials; seeds 21 and 22, weapon only, 11 candidates and 12 partials), 4,577 partial builds and 1,645 tangent-only checks:
0 violations; the smallest bound ÷ optimum is 1 − 3e-16 (float noise at leaves). The same run on the bound before the gate
fixes finds 6, 4 and 18 violations on seeds 1 to 3, every one at a 100% resist. `dpRoom` equals a brute-force integer knapsack
(souls, slots, green quota) on 400 random instances and never exceeds the LP.

## Lane mode (2026-12-02)

## M41. Lane trade (`laneTrade`, `debuffUptime`; spec lane-mode §5.2–5.4)
Not a new game formula: it combines existing engine figures (M5, M8, M9, M18, M38) for up to four heroes over a window T
(3 to 30 s). Code: `packages/engine/src/lane.ts`. **A125** to **A133** cover the modelling choices (A125 to A130 the trade,
A131 Disarming Hex, A132 the loadouts, conditions and current health, A133 the recommender's tier search).
1. **Each hero once.** `computeBuild` of its own build gives its resolved stats and its own target debuffs (`targetDebuffs`: its
   active `target: 'enemy'` modifiers, without the parry amp).
2. **A hero as a target** is the victim's resolved stats: `maxHealth`, `bullet_resist`, `spirit_resist`, `melee_resist` (M8)
   and `critReductionPct` = the victim hero's `base.critDamageReceivedPct` (M7, A12), at 100% current health whatever the
   attacker's own target says (controller ruling R14, **A132**). `heroAsTarget(dataset, input)` gives this target for a build.
3. **Debuffs cross between teammates, both ways, on both sides.** Damage into enemy i: `fightDamage(you, target_i)` with
   `targetMods` = your partner's debuffs, plus `fightDamage(partner, target_i)` with `targetMods` = yours. Incoming:
   `fightDamage(enemy_i, you)` with `targetMods` = the other enemy's debuffs. Received mods combine with the attacker's own by
   M8 (shred, `combineMultiplicative`) and M9 (amps), as if the attacker owned them. Mods whose owner key is in `noCross`
   (self-amps the data stores as enemy mods, such as Rebuttal's parry amp) do not cross. **Ruling R4 (A130):** a debuff from an
   item both teammates own counts once: a teammate's mod does not cross to an attacker who owns an item with the same owner key
   (the attacker's own copy already applies).
4. **Heavy melee.** `heavyMeleePer10s × T ÷ 10` hits, each the `melee.heavy` row's `perHit.final` (M5, M8: melee takes the
   victim's bullet and melee resist combined) from the evaluation `fightDamage` used for that attacker and target (same
   `targetMods`; M38's averaged ramp stacks). `fightDamage` itself leaves melee out (A121). Cadence: **A126**.
5. **Enemy-output debuffs, both ways (controller ruling R3).** For each hero on the other side, every
   `enemy_weapon_damage_pct` (`enemy_fire_rate_pct`) mod of one side, × `debuffUptime` of its owning item, is summed and added to
   that hero's `extra.weaponDamagePct` (`extra.fireRatePct`) for its damage in the trade: your side's mods cut each enemy's
   damage to you, the enemy side's mods cut your and your partner's damage into the enemies. So a mirror match where both
   sides own the same debuff item still gives trade = 1. The uptime reads the item's `AbilityDuration` and `AbilityCooldown`
   at the owner's stats (A14 on the props), the cooldown × (1 − the owner's `item_cooldown_pct` ÷ 100) (M18; not for charge-up
   items); an item without both props, or a debuff whose owner is not an item, is always on (**A127**). **Ruling R4 (A130):**
   each owner key counts once per side: if both teammates own the item, the copy with the larger magnitude counts (equal
   magnitudes: the longer uptime), × its own owner's uptime. A `noCross` owner's enemy-output mods (Juggernaut, which slows
   only enemies shooting its owner) count only from a hero the other side shoots: the enemies shoot only you (A125), so your
   partner's cut nothing; your side shoots both enemies (A129), so each enemy's count. `fromEnemy[i].weaponCutPct` and
   `fireRateCutPct` are the cuts as positive percents.
6. **`debuffUptime(d, cd, T)`:** casts at t = 0, cd, 2·cd, … while t < T (as M38), each covering min(d, T − t); covered time ÷ T,
   capped at 1; cd ≤ 0 gives 1. Examples: (5, 16, 10) = 0.5; (5, 4, 10) = 1; (3, 4, 10) = (3 + 3 + 2) ÷ 10 = 0.8. When d ≥ cd the
   casts tile the window, so the result is 1.
7. **Scores.** outgoing_i = your `fight + melee` + your partner's `fight + melee` into enemy i;
   out = mean over the enemies present of outgoing_i ÷ enemy i's max health (**A129**); in = Σ over the enemies present of
   their `fight + melee` into you ÷ your max health (**A125**); trade = out ÷ in, `Infinity` when in = 0. A missing partner
   adds nothing; a missing enemy 2 drops out of the mean and the sum. Healing and the rest: **A128**.
8. **`laneTrader(dataset, lane)`** gives the same numbers as `laneTrade` for many builds of you in one lane: the partner and
   enemies are evaluated once, the partner's damage is cached by the debuffs that cross to it from you, and each enemy's damage
   to you by your target stats (item 2) and your side's enemy-output cuts (item 5). No new formula.
9. **Lane recommender tier search** (`recommendLane`, spec §6): each evaluated item set takes the ability-tier set that
   maximises the trade, ties by `preferTiers`, searched over the valid tier sets (M10) that no other valid set dominates (at
   least as high in every slot, locked < 0 < 1 < 2 < 3). **A133** (ruling R7): the trade is taken as non-decreasing in unlocks
   and upgrades, so the dominated sets cannot win.

## Ground effects (2026-12-02)

## M42. Time in ground effects (`items`; Alchemical Fire rev 221885; spec ground-effects, piece 2)
The flask "explodes on contact, creating an area that does increasing Spirit Damage per second and reduces enemy Bullet Resist":
the damage and the reduction hold only while the target stands in the area. How long it stays is a setting,
`combat.groundStaySeconds` (s, 0 to 30, default 1.5), the same for every ground effect; the stay is **A134**.
- **Zone profiles** (`dot` or `pulse` with `zone: true`): each use counts only the ticks that land in the first
  L = min(duration, s) seconds. Tick k lands k × interval after contact, the first on contact (as M24, A29), and a tick at exactly
  L counts, so ticks = min(floor(duration ÷ interval), floor(L ÷ interval) + 1). A ramp (M24) sums only those ticks. A continuous
  DoT deals dps × L. s = 0 is the contact tick only; s ≥ duration is the full duration, identical to the number without `zone`.
  This changes `hitsPerUse`, `perUse`, the combo and the fight; `sustainedPerSecond` = the new `perUse` ÷ cooldown (A13);
  `perSecond` (while active) and `durationSeconds` are unchanged. A pulse with no duration (M30) is not a ground area: unchanged.
  Example (W-G1): Alchemical Fire at its own +10 SP, s = 1.5: ticks at 0, 0.5, 1, 1.5: (47 + 54.4 + 61.8 + 69.2) × 0.5 = 116.2
  (390.6 over the full 5 s); s = 1.2: 3 ticks, 81.6; s = 0: 23.5.
- **Fight** (M38): a zone row's cast spreads its `perUse` over L instead of its duration (L = 0: all of it at the cast time).
  A `toggle` condition with `zone: true` that is on counts as on only for its covered seconds: each cast of its owner (the
  owner's zone row, else its first row with a cooldown, else its first row; no row or a global condition: one cast at t = 0)
  covers [t, t + min(duration, s)), clipped to [0, T), overlaps merged. The window splits at the edges of the covered seconds;
  each piece is scored by M38 with the zone conditions that are not covered there turned off (several zone conditions: one
  build per combination that occurs): the weapon and rate rows by their firing seconds inside the piece (their share of the
  firing seconds for a magazine-limited row), a cast by its spread inside the piece (an instant one by its cast time), an
  ability-triggered proc by its fire times. The firing timeline is the build's as set. A zone condition that is off is off for
  the whole fight, with no blending. Other measures keep the condition as set.
  Example (W-G7): Haze fixture, a zone toggle with 20% bullet shred, one cast at t = 0, s = 1.5, T = 10: firing seconds 1.5
  covered and 3.8 not, weapon = 5.26 × 9.5238 × (1.2 × 1.5 + 3.8).
- **Bound** (M40): zone ticks are non-decreasing in duration (M40.4 holds); M40.7 takes a zone row's `perUse` per cast; a zone
  condition is taken as set, i.e. on for the whole fight, which is at least the split (the split only turns conditions off, and
  every engine step is non-decreasing in the stats they give, M40.4). Evidence: `soundness.test.ts` and
  `bound-property.test.ts` (Alchemical Fire in every problem, the flask toggle on, stays 0 to 30 s).

## M43. Fight damage by delivery: build type (`fightDamage`, `measure`, `deliveryOf`; spec build-type)
Best build can score only gun-delivered or only spirit-delivered fight damage. Each row the fight counts (M38, M42) is in one
class, by how it is delivered, not by its damage type (**A135**):
- **gun**: the weapon row; every item proc triggered by a bullet or a headshot and every build-up (Tesla Bullets, Toxic Bullets,
  Mystic Shot, Siphon Bullets), including magazine-limited ones, whatever their damage type. Their nested rows are inside the
  parent row (M38) and so in its class.
- **spirit**: ability rows; item actives, DoTs and pulses; ability-triggered procs (Mystic Reverb, Spirit Burn) and their
  nested rows (a nested row takes its parent's class, whatever its own profile); extra casts (M31).
- Rows the fight excludes (melee, alt fire, melee-triggered procs) are in neither.

`fightDamage` returns `gun` and `spirit` (the class sums of `bySource`, so `gun + spirit = total` within float error, with M42
blending too: each source keeps its class in every piece) and `abilities`, the part of `spirit` from the hero's ability rows
(ability-triggered procs are not in it). `measure` with `{ kind: 'fight', damage }` returns `gun` for `'gun'`, `spirit` for
`'spirit'` and `total` for `'any'` or no `damage` (unchanged, bit for bit). `weapon` and `combo` ignore `damage`. The
classification is one function, `deliveryOf(origin, profile)`, with `deliveryWeight(damage, class)` ∈ {0, 1}; the
optimiser's bound applies the same weights to its row terms.
Example (W-B5): Haze fixture, Sleep Dagger 65 every 4 s, an ability-damage proc of 10 with a nested 5 (bullet type), T = 10:
abilities = 3 × 65 = 195, spirit = 195 + 3 × 10 + 3 × 5 = 240, gun = 5.26 × 9.5238 × 5.3.
- **Bound** (M40.7): the fight bound is a sum of row terms, each ≥ that row's damage in every completion and each row ≥ 0, so
  Σ weight × (row bound) ≥ Σ weight × (row damage) for weights in [0, 1]. The bound applies `deliveryWeight(damage,
  deliveryOf(…))` to every row term: the weapon term (0 in Spirit); each ability row inside the tier envelope, so the
  exact tier maximisation (M40.5) runs on the weighted sums (0 in Gun); each item profile, with a proc's or build-up's nested
  rows weighted as their parent; extra casts as spirit. A zero-weight term is skipped. The ingredient ceilings, knapsacks
  and M40.1 preconditions are unchanged. With `any` every weight is 1 and the bound is unchanged. The optimiser's result
  carries the best build's (and each alternative's) `{ total, gun, spirit, abilities }` for the fight measure. With Gun or
  Spirit, tier sets the score can't tell apart are common (with Gun every ability tier ties), so for those final results only
  the shown tier set is, among the valid sets with the same score (within 1e-9 relative) that keep the build feasible, the one
  with the most total fight damage, then `preferTiers`; the score is unchanged, and past a 120 ms budget (or 1,024 tier sets)
  the search's own tiers stay.
  Evidence: `packages/optimiser/test/build-type.test.ts` (brute force and the bound property once per build type, with
  Alchemical Fire's zone toggle, always-on only).

## Ability pass, Stage 1 (2026-12-02)

Rules for curated abilities ([ability-effects.md](ability-effects.md), gate rulings R1–R12 and their amendments; per-ability
notes in [ability-pass/](ability-pass/)). No new engine formula: every row uses an existing profile kind (`instant`, `dot`,
`pulse`, `percent_health`) and an ordinary toggle. These sections say how the wiki's descriptions were mapped onto them.

## M44. Channels as a dot over the channel (R6; Dynamo rev 244406, Seven rev 246824, Bebop rev 247426)
A channelled ability that damages while it is held is a `dot` of its per-second figure over the channel's duration
(`AbilityChannelTime`), ticking every interval the page gives (`TickRate`, `DamageInterval`, `Interval`, `TickInterval`;
A5), or continuous (`tickInterval: null`) when no tick prop exists (Combo). The full channel is counted (**A139**) and the
target stays in it throughout (**A140**). A channel centred on the caster, aimed by the caster or holding the target (Singularity,
Storm Cloud, Hyper Beam, Combo, Still Life) is not a ground zone (R7), so M42 does not cut it.
- **Exception: payoff at the end.** When the page says the damage lands when the channel ends (Feed The Birds: the pigeons strike
  after the bread ticks, rev 245406), the row is one `instant` hit of the full-charge prop, not a dot. A charge-up released as
  one hit (Power Slash's 1.4 s stage, Assassinate fully scoped) is the same. In the fight (M38) such a hit lands at the cast time,
  `AbilityChannelTime` earlier than in the game.
- A completion bonus (Still Life's `Damage` when the sketch completes) is a separate `instant` next to the channel dot.
- Units: `DPS`-labelled props are per second; the page's "each tick deals that fraction" (Lightning Ball, Storm Cloud,
  Singularity) confirms it. Example: Singularity at T0, `DPS` × `TickRate` per tick for floor(`AbilityChannelTime` ÷ `TickRate`)
  ticks; its T3 `DPSPercentHealth` 6% per second × 0.25 s = 1.5% of max health per tick, the page's per-tick figure.

## M45. One-per-cast floors (Light Eater rev 246748, Strix Salvo rev 246578, Borrowed Decree rev 245407)
Where the page leaves open how many of an ability's hits, projectiles or summons reach one target, the curated row counts
**one per cast** (one per cooldown, R8) and is `approximate: true`. Where the damage grows with a quantity the calculator has
no input for (flight time, missing health, fall height), it counts the **low end** (A144). Each such reading is its own
assumption: A142 (Luggage Cart), A145 (Threadsap), A146 (Granny Long Legs), A148 (Borrowed Decree), A149 (Leech Therapy),
A150 (Light Eater), A152 (Strix Salvo), A153 (Chimera Mk1, Jettison Fuel). The rule: a floor never counts more than any
reading of the page allows, so a curated ability can only be under-, never over-scored by it. Abilities where even one per cast
could over-count (Card Trick, whose cards come from hits, not the cooldown) stay `unmodelled` (M48).

## M46. Stationary summons and slow areas are zones (R7 amended; McGinnis rev 244415, Seven rev 246824, Paradox rev 244420)
R7 makes ground areas `zone: true` (M42: each use counts only the ticks in the first min(duration, `combat.groundStaySeconds`)
seconds; **A134**). The gate amended it (review of batch 2): a **stationary summon** that damages targets inside its range,
such as McGinnis's Mini Turret, is also a zone: the target can leave its range, the turret retargets, and it can be destroyed,
so counting the whole lifetime per use is too generous (**A143**). A **slow-moving area** the target can step out of
(Lightning Ball) and a **grenade that stops and pulses** (Pulse Grenade, **A154**) are zones too. Not zones: an effect that
moves with the caster or the target (an aura, a spin, a cone in front of the caster, a tether, attached leeches, a burn
debuff applied by a throw, A155).
Example: Mini Turret at 100 SP, `TurretDPS` 66 continuous, default stay 1.5 s: 66 × min(35, 1.5) = 99 per use; at the
30 s maximum stay, 1,980 (the setting cannot reach the 35 s lifetime).

## M47. Partial curation and "Not counted" notes (R2, R3, R5)
An ability whose main damage is expressible today is curated now; any part that needs a later engine addition (AE2–AE10) or a
ruling is left out and named in the ability's `modelNotes` as "Not counted: … (AEn)" or "(R5)" with the reason. Every
profile of a curation that leaves a part out is `approximate: true`. Two batch rules follow from "nothing is guessed":
- An amount with a `melee`, `heavy_melee`, `weapon_damage`, `weapon_damage_increase` or `weapon_power` scale (A16: not resolved
  at Stage 1; M54 resolves all but `weapon_damage`) is never curated as its flat base alone, since that silently drops the larger part. Only a separate spirit prop of
  its own is curated (Rend's `BonusDamage`, Bashdown's shockwave, Chimera Mk1's `ExplosionDamage`, Jettison Fuel's
  `ScorchDamage`, A153); with no such prop the ability is `unmodelled` (Puddle Punch, Gutshot, Scrap Grenade).
- A curation replaces the ability's automatic rows entirely; an auto row that is still right is re-added in the curation.
  The auto rows that over-counted (Card Trick, Lil Helpers, Shocking Reanimation's blast from t = 0) or read the wrong prop
  (Serrated Knives' `ImpactDamage`, Aura of Suffering's `Damage`, Rend's `Damage`) are gone.
The web app shows `modelNotes` with the ability; Best build lists the hero's `unmodelled` abilities as "Not counted yet".

## M48. Ability curation statuses (AE1)
Each ability has one `modelStatus`:
- `auto`: rows classified automatically from the card's props (spec §5.3); unchanged by this pass except where an auto
  ability was re-curated (R9, batch 7: Pulse Grenade, Baba's Brew, Crow Familiar).
- `curated`: rows from a hand-written curation in `packages/ingest/src/curation/abilities/batchN.ts`, with `source` (page,
  url, revid). Fully or partially (M47) modelled.
- `unmodelled`: a documented exception: no damage rows and no modifiers, `modelNotes` naming the engine addition (AE) or
  ruling it waits for (R3), including buff-only abilities (R4), which stay `unmodelled` rather than `no_damage` so they are
  still named as not counted until AE5.
- `no_damage`: only for an ability with nothing damage-relevant at all (none in Stage 1).
An ability curation may set `modelStatus: 'unmodelled' | 'no_damage'`; the ingest then keeps that status and requires empty
`damage` and `modifiers` and a non-empty `modelNotes` (it fails otherwise). Ability curations set no `modifiers` in Stage 1
(the bound handles them since M56, under the M40.1 preconditions on ability modifiers). The seven batches are merged in
`curation/abilities/index.ts`; a key in two batches fails at import.

## Channels (2026-12-02)

## M49. The weapon is locked while a channel runs (`fightDamage`; ability-effects.md "Channels (weapon locked)")
In the game a hero cannot shoot while channelling. A `dot` or `instant` profile may carry `channel`: `true` on a dot (the lock
is the row's own duration, after duration scaling) or `{ duration: ValueRef }` (an instant that ends a channel or charge-up, or
a dot whose lock differs from its damage time; the ref resolves like any other prop of the owner, with the ability's own M19
stats). **A157** covers all of it.
- **Locks:** for each channel row the build counts (unlocked tier, its condition on), each M38 cast at t locks [t, t + lock),
  clipped to [0, T); the locks of every channel row merge into one sorted set L. With no channel row L is empty and the fight
  is M38/M42 unchanged, bit for bit (`channel.test.ts` holds goldens from the code before M49).
- **Firing timeline:** it pauses during a lock: neither firing nor reloading advances. With u(t) = t − |L ∩ [0, t)| the
  unlocked time before t, the firing seconds in [0, t) are M38's firing seconds of u(t), and in [a, b) the difference. Only the
  rows that read firing seconds change: the weapon row and every bullet- or headshot-triggered rate row (procs, build-ups, the
  magazine-limited cap of M35 unchanged). Casts (ability rows, the channel itself, item actives) and ability-triggered procs
  are unchanged; so are `fullComboDamage` and the weapon-DPS measure.
- **Extra casts never repeat a channel.** In the fight, the part of an extra-cast row (M31: Refresher, Echo Shard, Recharging
  Rush) that comes from an ability with a counted channel row counts 0, whether that ability is cast or not: a second channel
  would need its own lock and its own time in the window, and the fight has no timeline for it. The other abilities' shares
  are unchanged. The engine meta keeps each extra-cast row's per-ability shares (`extraCastShares`); `computeBuild`'s row and
  the combo measure keep the full per-use. Example (W-C18): a 20-damage channel and a 100 ultimate under a one-use Refresher:
  the extra-cast row is 120 per use, the fight counts 100.
- **A channel is cast only when it helps.** For the build's abilities that own a counted channel row (k of them, at most a
  few), the fight is scored for every subset of them cast, and the subset with the largest measured value wins: the build
  type's class (`gun`, `spirit`) when `fightDamage(…, damage)` or `measure` gives one, else the total. Subsets are tried from
  the most cast to the fewest (then in bit order), and a later one replaces the best only when its value is higher by more
  than a relative 1e-9, so on a tie the subset that casts more wins. An ability left uncast counts 0 for every one of its rows (all
  rows of an ability move together: every curated row next to a channel depends on it, such as Singularity's T3 max-health
  damage, Still Life's completion hit, Hotel Guest's late checkout and Itani Lo Sahn's delayed hit), adds no lock and gives no
  cast time to ability-triggered procs. Under Gun a channel is cast only when its locks cost no gun damage (within the
  tolerance, e.g. a lock that falls wholly where the weapon would be reloading or past its last firing), since its rows are
  spirit; under Spirit it is always cast, since casting adds spirit rows and a lock only lowers gun rows. Toggle-gated
  modifiers and zone coverage owned by an uncast ability would still apply (the cast choice does not reach conditions); no
  marked ability owns one today, and the ingest validation test asserts that, with no `channel` on an item profile. The choice lives in `fightWithCore`, which `fightDamage` and `measure` both read, so the
  `FightResult` (its `gun`, `spirit`, `abilities` and `bySource`) is that of the chosen casts and `measure(…, damage)` is
  always the matching field; the optimiser passes the build type to `fightDamage` for the result it reports. No extra
  `computeCore` runs: each subset reuses the same reports (and M42 pieces) with other locks. Cost: about +0% per
  evaluation with one channel ability (Bebop: 41.5 µs against 43.0 µs per `fightDamage`), +28% with two (Baba: 48.4 against
  37.9 µs); one 10 s Full optimise run evaluates 103,188 builds for Bebop (102,294 before) and 81,313 for Baba (84,448).
  Example (W-C16): a 1.5 s, 10 dps beam every 6 s and a 200 hit after a 1 s channel: only the hit is cast. Evidence also
  covers an ability-triggered proc keyed on an uncast channel (W-C21, no fires from it) and the choice under M42 zone
  blending (W-C22).
- **With M42 zones:** the window still splits at the zone edges; each piece takes its firing seconds from the locked timeline
  (the locks come from the build as set, like the firing timeline). The class totals (M43) still sum to the total.
  Example (W-C1): Haze fixture, a 2 s channel cast at t = 0, T = 10: unlocked time 8, firing 2.625 + min(8 − 4.975, 2.625) =
  5.25 s instead of 5.3; weapon = 5.26 × 9.5238 × 5.25. A channel of 12 s locks the whole window: weapon and bullet procs 0.
- **Bound** (M40.7): the weapon term is hit × pellets × A, A the rounds fired in [0, T) with no lock at the stat ceilings, and
  rate rows use firing seconds ≤ min(T, A_max ÷ base fire rate). A lock only removes firing time (u(T) ≤ T and M38's firing
  seconds are non-decreasing in time), so for every completion and tier set the locked weapon and rate rows are at most their
  unlocked value at the same stats, which the terms already bound; casts and procs are unchanged. More cooldown reduction (or a
  longer channel) adds locks and lowers the weapon, so the fight is no longer non-decreasing in ability cooldown % or duration %
  as a whole. No bound step relies on that: M40.4's monotonicity is used for the engine steps that set stats and row values
  (unchanged), the weapon and rate terms are built from ceilings that ignore abilities, and the ability terms (M40.5, M40.7)
  bound each cast row by its own envelope. So the bound needs no change and stays valid. The cast choice keeps it valid: each
  subset's value is at most the sum of the row ceilings (an uncast ability's rows are 0 ≤ their envelope, and fewer casts
  only lower the proc fire counts), so the maximum over subsets is too. The bound's extra-cast term (M40.7) still counts every
  matching ability, channel ones included, so it over-estimates the fight's extra casts and stays valid; it is left as is. Evidence: `soundness.test.ts` (M49:
  Bebop, Dynamo, Seven, Mo & Krill, Yamato with Superior Cooldown and Superior Duration in a brute-forced pool, any / gun /
  spirit, and a check that cooldown reduction lowers Bebop's weapon damage), `ability-pass.test.ts` (Mo & Krill and Yamato
  added), `bound-property.test.ts` (channel heroes with cooldown and duration items owned, each build type): 0 violations.

## Ability pass, Stage 2: row forms (2026-12-03)

Three data forms for ability rows (plan `docs/plans/2026-12-03-ability-pass-stage2.md`, Task 2; AE7, AE8, AE10 in
[ability-effects.md](ability-effects.md)). None is a new game formula: each says how an ability page's own numbers combine,
and a curation uses one only where the page (or its props) states that combination; anything the page leaves open stays
"Not counted" (M47, R5). They are **ability rows only**: the Dataset check (`packages/schema/src/dataset.ts`, run by the
ingest) rejects any of them on an item row, a modifier or a condition of an item, so M40.1's item preconditions are
unchanged. Rows with none of these forms give exactly the numbers they gave before (no trace step is added, and the only new
arithmetic on them is a multiplication by exactly 1).

## M50. Products of props (AE7) (`scaling` in the trace)
A `ValueRef` may be `{ product: [ref, ref, ...] }`: two or more prop or const refs (no nesting). It resolves to the product
of its factors, each resolved as a ref of its own (upgrade deltas A6, spirit scaling M1, A14/A15/A16, `negate`), so a factor's
spirit scaling scales that factor only. Its `approximate` flag and assumptions are the union of the factors'; the trace starts
with the first factor's steps and adds one × step per later factor that names its resolution. It may stand wherever a
`ValueRef` may (amount, dps, duration, a threshold); the Dataset check verifies every factor's prop. Example: damage per
bullet `Damage` (40 + 1 × SP) × `Bullets` 3 at 50 SP: (40 + 50) × 3 = 270, then amps and resist as any amount
(`ability-forms.test.ts`).

## M51. Percent bonuses and damage that grows as the target loses health (AE7, AE8) (`scaling` in the trace)
**Percent bonuses (`multipliers`, every row kind except `build_up`).** Each entry `{ pct, condition, minTier }` whose tier is
reached and whose condition is on multiplies the row's amount by (1 + pct / 100); entries multiply together. The condition is
a toggle (a zone toggle works through M42 as any condition does) or a context condition (target health, distance; M14); the
Dataset check rejects every other kind (a `stacks` count has no meaning here, and an `ability_slot` value would read as always
on). Where "the amount" is, per kind:
- `instant`: the hit's amount after its scaling and after `healthScaling` (below) or `amountPctOfHealth` (M52), before amps
  and mitigation; `hits` is not multiplied.
- `dot`: the dps; on a ramp (M24) every tick (dps, `increasePerTick` and `cap` each × the factor).
- `pulse`: the per-pulse amount.
- `percent_health`: the percent rate (for a compounding row, M25, inside the exponent).
- `on_hit_proc`: the proc's own amount; rows it fires (`onTrigger`, M26) take only their own bonuses. Not with
  `amountPctOfHit` (M22): percent bonuses are on ability rows only, an ability row has no triggering hit (its % of a hit is
  always 0), so the Dataset check rejects `multipliers` together with `amountPctOfHit`.
- `build_up`: not supported (its value is a meter fill, not damage); the Dataset check rejects it.
Example: 90 with +25% below 50% target health: 90 at 100% health, 112.5 at 20%, then × 0.7 at 30% spirit resist = 78.75.

**Health scaling (`healthScaling`, `instant` only).** `{ maxAmount, fromPct, toPct }`, fromPct > toPct (the Dataset check
resolves both refs at every tier 0–3 of the ability, at zero stats, and rejects fromPct ≤ toPct): with h the target's
current health % (`input.target.currentHealthPct`), the amount is `amount` when h ≥ fromPct, `maxAmount` when h ≤ toPct, and
amount + (maxAmount − amount) × (fromPct − h) / (fromPct − toPct) in between (so exactly `amount` at h = fromPct and exactly
`maxAmount` at h = toPct). Percent bonuses then apply to that amount. The
form is a straight line between the two thresholds: a curation uses it where the page or card gives the damage at full health
and at (or below) a stated health. If the page also states that the growth is linear, nothing more is needed; if it states
only the two end points (and that the damage grows as health falls), the straight line is a declared assumption on the row and
the row is `approximate` (gate ruling S19: Lethal Venom, A163). A stated shape that is not a straight line needs a ruling (R5). Example: 90 at ≥ 80%,
200 at ≤ 20%: 90 at 100%, 145 at 50%, 200 at 10%.

## M52. Hits that are a percentage of the target's health, and executes (AE10) (`spirit_power` in the trace, as `percent_health`)
**`amountPctOfHealth` (`instant` only; not with `healthScaling`, schema refine).** `{ percent, of }`: the hit's amount is
percent / 100 × the target's max health (`of: 'max'`) or current health, max health × currentHealthPct / 100
(`of: 'current'`), or missing health, max health × (1 − currentHealthPct / 100) (`of: 'missing'`, gate ruling S10), in
place of `amount` (not read; curations set `{ const: 0 }`); `hits` still multiplies and percent
bonuses (M51) apply. Amps, falloff, crit, resist, shred, `ignoresResist` and `ignoresAmps` then apply exactly as on a
`percent_health` row (the same `finish` path in `sources/profiles.ts`): the percentage is of health, and the hit is then
amped and mitigated by its damage type like any other hit. Example: 10% of 2500 max health = 250 per hit, 175 at 30% spirit
resist; current at 40% health: 10% of 1000 = 100, 70 at 30% resist; missing at 40% health: 10% of 1500 = 150, 105 at 30%
resist (0 at full health).

**Executes (controller ruling).** An execute is an `instant` with `amountPctOfHealth: { percent: { const: 100 }, of: 'current' }`,
`damageType: 'pure'`, `ignoresResist: true`, `ignoresAmps: true`, gated by a `context` condition (`source: 'targetHealthPct'`,
`op: 'lte'`, threshold = the ability's threshold prop, resolved with zero spirit power as every context threshold, M14). It
deals the target's current health once per cast (`hits` 1). At the default target health of 100% the condition is off, so
the row does not exist and every number is unchanged; it counts only when the user sets target health at or below the
threshold. The gate reads the input target health before the cast's hits land; the pages check it after the hit, so a
target the ability's own damage pushes under the threshold is not executed here (an under-count, gate ruling S9). An
execute that is not a kill (Ira Domini, S9) is the same row with `percent` = the threshold prop and `of: 'max'`. In the fight (M38) target health is a fixed input, not reduced by the damage dealt, so each cast in the window
counts the same execute (the model has no target death) and the ability's other rows of the same cast count too. Example:
threshold 15%, target at 10% of 2500: 250, whatever the resist and amps; at 20%: nothing.

## M53. Ability charges (AE6) (`fightDamage`, `fullComboDamage`; Charges, Ability Cooldown pages, gate rulings S5–S7)
Wiki (Charges rev 197899, Ability Cooldown rev 236268 § Charged Abilities, Rapid Recharge 204521, Extra Charge 204452,
Omnicharge Signet 245286; research in `docs/ability-pass/stage2-research.md` § 3): a charged ability holds up to its charge count;
each cast spends one; while below the maximum it restores charges one at a time, each taking the ability's cooldown; after a cast
the next charge can be used only once the time between charges has passed. No new damage formula: it decides how many casts
an ability makes in a fight window and in the combo.
- **Which abilities, and N.** N0 = `AbilityCharges` with the upgrades of the ability's tier (A6) and no stat scaling. When
  N0 ≥ 1 the ability is charged and N = N0 + the `ability_charges` stat that applies to it (Extra Charge, Rapid Recharge, Cultist
  Sacrifice), with or without a `max_charges` scale on the prop (abilities that become charged at an upgrade get bonus charges
  once charged, S5); the scale itself is not read here, so nothing is counted twice. N0 = 0 or absent: not charged, no bonus
  charges. Only whole charges count (⌊N⌋). An ability with one charge (Bounce Pad, Consecrating Grenade T3) casts as before.
- **Event charges (S6).** An ability with `AbilityCooldown` ≤ 0 at its tier or an `AbilityChargesConditionally` prop (Jar of
  Dead, Healing Needles, Card Trick) gains charges from events, not time: not charged here; it casts as M38 says.
- **Charges that do not stack (gate ruling S17).** An ability curated `chargesStack: false` is treated as uncharged for its
  cast times and the combo (the N ≤ 1 path: no `charges` on its rows, bonus charges add nothing). It is still a charged
  ability in the game, so `appliesTo: charged` modifiers (M19: Rapid Recharge's cooldown reduction, the charged spirit power
  of Extra Charge and Rapid Recharge) still reach it from `AbilityCharges` as before. Used where the page does not say several
  casts can hit one target at once (R5): Life Drain (T3 tethers). An under-count when the hero casts again after the first
  drain ends (the later charges would then drain the same target in turn).
- **The gap.** `AbilityCooldownBetweenCharge` (0 when absent) is not reduced by cooldown reduction: the `charge_cooldown` scale
  resolves to the base value (A14 narrowed). The recharge time is the row's cooldown, `AbilityCooldown` with A14 and every
  cooldown reduction as before.
- **Fight timeline (M38).** N charges at t = 0. The ability casts whenever it holds a charge and at least the gap has passed
  since its own last cast; whenever it holds fewer than N, one recharge timer of one cooldown runs, and each time it ends one
  charge returns (the next starts at once if still below N). Casts at or after T are outside the window. With N ≤ 1 the times
  are exactly M38's 0, c, 2c, …. Example: N 2, gap 3, cooldown 10, 25 s: 0, 3, 10, 20 (four casts against three);
  N 3, gap 5, cooldown 2: 0, 5, 10, 15 (the gap sets the rhythm). Every row of the ability, its channel locks (M49: one lock
  per cast; the "cast only when it helps" choice still keeps or drops the ability as a whole), its zone coverage (M42: each cast
  covers min(duration, stay), overlaps merged) and the ability-damage procs it triggers (M38) read these times; overlapping
  casts of a DoT stack.
- **Combo.** `fullComboDamage` counts ⌊N⌋ casts of a charged ability (its per-use sum × ⌊N⌋). An extra cast (M31: Refresher,
  Echo Shard, Recharging Rush) still repeats one cast; M27/M34/M36 ability-damage procs still count one cast per qualifying
  ability (their thresholds and counts are per cast and per combo as before), so with charges the combo under-counts those
  procs (the fight counts the M27/M36 ones per cast).
- **Once-per-combo procs in the fight (M34 accumulate, Spirit Burn).** Such a proc repeats with the combo, not with each
  charged cast: its repeat times are one per cooldown of the qualifying ability with the longest cooldown, M38's uncharged
  rhythm 0, c, 2c, … whatever the charge count (a charged cast is not a new full combo), then at most one fire per the proc's
  own period. Example: cooldown 40, 2 charges, gap 25, proc period 20, 60 s: the ability casts at 0, 25, 50 and the proc fires
  at 0 and 40 (2 fires, not 3). The bound (M40.7) counts the charged casts of the qualifying abilities, at least as many as
  these times, so it stays an upper bound.
- **Sustained** (`sustainedPerSecond`) stays per-use ÷ cooldown: over a long fight charges restore one per cooldown.
- **Item actives** are never charged here (only ability rows read charges).
- **Not modelled:** Rapid Recharge's 30% cut of the time between charges (`CooldownBetweenChargeReduction`; an under-count for
  abilities whose casts wait on the gap); charge refunds and resets; overlapping casts of one ability on the same target are
  counted in full (a curation can say otherwise per ability).
- Each charged row carries `charges: { count, gapSeconds }` in the report and a trace step "N charge(s), at least g s apart".
  Tests: `packages/engine/test/charges.test.ts`; the bound with `chargesStack: false` equals the uncharged
  case (`soundness.test.ts`, "S17").

## M54. Weapon and melee scales on ability values (AE2) (`scaling`, `weapon_damage`; gate rulings S1–S4)
Wiki (Scaling rev 108383, Weapon Damage rev 246828 § Weapon Damage Scaling, Melee Damage 246822, Abilities 218990 § Melee Damage,
Module:Abilities/card 215364; research and the worked card numbers in `docs/ability-pass/stage2-research.md` § 2). Every
ability prop, curated or auto, wherever `resolveValue` reads it (rows, conditions' ability values, the unmodelled values
list), resolves these scale types from the hero's own weapon and melee figures:
- **`melee` (S1):** value = base + coef × L. **`heavy_melee`:** value = base + coef × H. L and H are the hero's light and heavy
  melee before mitigation, built by the same function as the `melee.light` / `melee.heavy` rows (`meleeFigure`): (base + per
  boon × boons [+ the hero's heavy melee spirit scaling × SP, A8]) × (1 + 0.5 × weapon %/100) × (1 + (melee % [+ heavy melee %,
  A23])/100) (M5, A17). No flat weapon damage, no crit, no falloff inside the scale. Rend 1.2 × 51.5 = 61.8; Bashdown 0.9 × 50 =
  45; Exploding Uppercut 0.01 + 63 = 63.01; the T3 switch to heavy melee (A6 note above): Rend T3 `Damage` 0 and
  `DamageHeavyMelee` 0.55 × 120 = 66, Puddle Punch T3 `DamageHeavyMelee` 40 + 0.6 × 116 = 109.6. The value carries the
  assumptions that change L or H in the build (A17 when weapon % or melee % is not 0, A8 with spirit power and hero heavy melee
  scaling, A23 with a heavy melee %); with none it is exact.
- **`weapon_damage_increase` (S2, reading W1):** value = base + coef × weapon %, the `weapon_damage_pct` stat in percent points
  (items, weapon investment, active conditional weapon items, the what-if extra; A1). No boons, no flat weapon damage.
  Gutshot at 50%: 60 + 0.7 × 50 = 95. Always `approximate` with A158 (no wiki number confirms the reading).
- **`weapon_power` (S3, reading P1):** a prop with one or more `weapon_power` scales is B × burst × (1 + Σcoef/100) in place of
  its base (the card adds no base), then its other scales as usual. B = the primary weapon's per-bullet damage without flat
  weapon damage (M3: (bullet + per boon × boons [+ A8 spirit part]) × (1 + weapon %/100)), burst = `bulletsPerBurst`. Kinetic
  Carbine: Min 7.07 × 5 × 1.1 = 38.885, Max 7.07 × 5 × 2.1 = 74.235, T3 (+40 appended) 7.07 × 5 × 2.5 = 88.375. Always
  `approximate` with A159.
- **`weapon_damage` (S4, reading D1):** a category marker, no numeric effect: base + its other scales; still noted under A16
  (with `healing`, `damage`, `parry_cd`).
- **Order, no cycle.** L, H, B and weapon % come from the resolved stats (M2, M3, M5), which are built from modifier values
  resolved with no weapon or melee figures; ability props are read only after. Contexts that deliberately resolve "at zero
  stats" (modifier values, condition thresholds, the M19 charged check) read every weapon and melee figure as 0. An ability's
  own stats (M19 `appliesTo`) give its own L, H, B and weapon %.
- **Mitigation afterwards, once.** The scaled amount is the row's amount; its damage type, amps, resist, crit and falloff then
  apply as for any row. No step after the scale multiplies an ability row by weapon % or melee % (weapon % enters only the
  weapon row, M3, and the melee rows, M5; amps are enemy-side, M9), so a melee- or weapon-scaled row counts weapon % once.
- **Assumption propagation.** A weapon %, melee % or heavy melee % modifier's assumptions reach an ability row whose props carry
  a matching scale, whatever the row's damage type and the modifier's scope (the scale reads the stat's total: a spirit-typed
  `weapon_power` row gets Intensifying Magazine's); spirit power's reach a `heavy_melee` row when the hero's heavy melee scales
  with spirit power and a `weapon_power` row when its bullet damage does.
- **A heavy melee bonus with its own cooldown (controller ruling S18, A160).** A heavy melee % from an owner with an
  `AbilityCooldown` prop (Melee Charge, Crushing Fists: the bonus is once per that cooldown; the modifier itself carries no
  cooldown, so the owner's prop is what is read) still enters H for every cast of a heavy-melee-scaled ability (the item page
  says such abilities get the bonus), but every `heavy_melee`-scaled value that reads a non-zero H part then carries **A160**
  and is `approximate`: an over-count when the ability is cast more often than the bonus recharges.
- Rows that read these scales today: Grapple Arm (Bebop, auto, melee 0.7: 0 → 44.1 at T0, no items), Leaping Slash (Calico,
  auto, melee 0.8: 10 → 60.4), Consecrating Grenade impact (Venator, auto, weapon % 1.0) and Rule, Ratannia! (Rat King, auto,
  weapon % 1.2): unchanged at 0 weapon %, approximate (A158). The curated and unmodelled abilities with such props (Rend,
  Bashdown, Puddle Punch, Exploding Uppercut, Flying Slash, Boot Kick, Kinetic Carbine, Gutshot, Ira Domini, Scrap Grenade,
  Chimera Mk1, Jettison Fuel, Fixation) show the values in their props and unmodelled lists; curation adds their rows (Tasks 5–7).
- **Bound** (M40.1, M40.4): coefficients of these four types are ≥ 0 at every reachable tier on damage inputs and absent from
  cooldowns, else the bound is +∞. Tests: `packages/engine/test/weapon-scales.test.ts` (hand-computed cases, the card numbers
  above, three heroes pinned bit-identical); `packages/optimiser/test/soundness.test.ts` and `bound-property.test.ts` ("M54").

## M55. Stage 2 curation patterns (Tasks 5–8; gate rulings S9–S24)
How the Stage 2 curations use the forms of M50–M54. Each pattern is a reading of the page, so each names its assumption.
- **Melee-scaled hits** (M54, S1): an `instant` of the prop with the `melee` or `heavy_melee` scale, `damageType: 'melee'`,
  no crit, no falloff, additive amps on, citation `scaling`. A T3 switch from light to heavy melee keeps the light row at
  `minTier: 0` (it resolves to 0 from T3 through the scale-only `Multiply`, A6 note below) and adds the heavy row at
  `minTier: 3` (Rend, Bashdown, Puddle Punch). Exploding Uppercut, Flying Slash, Boot Kick: one light row.
- **Weapon-scaled hits** (M54, S2): an `instant` or `dot` of the prop with the `weapon_damage_increase` scale, `damageType:
  'bullet'`, `additiveAmpsApply: false` (M9: bonus-weapon-damage abilities ignore additive amps), crit and falloff only where
  the page states them (Ira Domini's 30% headshot bonus, a page literal), A158 (Gutshot, Ira Domini, Chimera Mk1's explosion
  part, Jettison Fuel's spray). Kinetic Carbine (`weapon_power`, S3, A159) is spirit damage with amps on, at the uncharged
  `MinBonusBulletDamage` (A144, S21).
- **Products** (M50): a rate times a count or a percentage, with `{ const: 0.01 }` for a percent factor: Mini Turret T3
  (`TurretDPS` × `AttackSpeedMult` × 0.01, A161), Heavy Barrage (`DamagePerRocket` × `GrenadesPerSecond`, a zone dot, A162),
  Vexing Bolt's assistant copy (`MinDamage` × `CloneDamagePercentage` × 0.01, behind a default-off toggle, S15).
- **Low-health bonuses** (M51 `multipliers`): the bonus % prop gated by a `context` condition on `targetHealthPct`, with the
  comparison the card's wording supports (S22): `lte` for "half-health enemies" (Itani Lo Sahn), `lt` for "under 50%" (Close
  The Deal). Off at the default target health of 100%.
- **Growth with missing health** (M51 `healthScaling`, S19): `amount` the full-health prop, `maxAmount` the low-health prop,
  `fromPct` and `toPct` the two health props; a straight line by assumption where the page gives only the end points (Lethal
  Venom, A163).
- **Percent-of-health parts** (M52): `amountPctOfHealth` with `amount: { const: 0 }`. Missing health (`of: 'missing'`, S10):
  Rake (A165). Executes (S9): `{ const: 100 }` of current health, pure, `ignoresResist`, `ignoresAmps`, behind
  `targetHealthPct lte` the threshold prop (Guided Owl T3); an execute that is not a kill uses the threshold prop of max health
  (Ira Domini). Parts whose damage type neither card type nor page names stay "Not counted" (S11: Paradoxical Swap T3,
  Borrowed Decree T3).
- **Literal hit counts** where the schema has no sum: Ira Domini's T3 blessed stakes `hits: { const: 2 }` (the card's 3 stakes
  less the final one already blessed; the test pins `StakeCount` = 3 with no upgrade to it) (S21).
- **Charges** (M53): nothing in the row; the engine casts once per charge. Each charge's cast counts the rows on the target
  (S24, A166; auto rows of time-charged abilities carry A166 from the auto classifier). Where the page shows a second charge
  only refreshes the first, the curation sets `chargesStack: false` (S17: Life Drain); no other page read in Stage 2 shows
  that (S23).
- **Weapon locks from page literals** (M49, S20): where the page states the length of each animation the hero cannot shoot
  through, the lock is their sum as a `{ const }` with the revid in the comment: Ira Domini 1 + 2 × 0.8 + 1 = 3.6 s (A167).
  Lengths the player chooses (aiming between stakes) are left out.
- **Left out, with a note** (S12, S16, S21): Screwjab Dagger's per-stack bonus, Serrated Knives' shared refreshed bleed, Slam
  Fire, Close The Deal's fall, Assassinate's low-health bonus, Boot Kick's `BonusDamage`, Rat Swarm, Card Trick, Time Wall,
  Fixation, Splatter's bounces, Scrap Grenade (the page does not say one target takes each detonation).
- **Auto ground areas** (Entangling Thorns' patch, Bookwyrm's and Flame Dash's burning trails) are left as their auto dots, not zones:
  they count the whole duration per cast where M42 would count the ground stay, a known over-count (docs/progress.md).

## M56. Ability modifiers: self buffs and enemy debuffs from abilities (AE5) (`stats`, `spirit_power`, `damage_resistance`, `damage_amplification`)
Not a new game formula and no new assumption: the stats are those of M2–M9, M19 and M20; this section fixes how an *ability*
owns a modifier, what gates it, and how the optimiser's bound (M40) covers it. No ability in `data/dataset.json` carries a
modifier yet (Stage 3 curation adds them); the shapes are tested on synthetic data.

**How the engine applies one** (`collectActive`, `resolveStats` in `packages/engine/src/stats.ts`; one path for every owner).
Every unlocked ability (not `locked`) and every owned item is an owner; an ability's modifiers go through the same filters as
an item's, in this order:
1. **Tier.** The modifier counts only when `minTier` ≤ the ability's tier (an item's tier is 0, so its `minTier` is 0). A
   locked ability gives nothing.
2. **Derived gate** (M20): `requires: 'headshots'` needs a headshot rate above 0; `requires: 'spirit_damage'` needs a spirit
   profile that is active in the build (an ability's rows count).
3. **Condition.** A toggle (on = 1), a stacks condition (the value is multiplied by the count; in a fight with a stored ramp
   and no stated count, the M38 average), a context condition (M14: distance or target health against a threshold read at the
   owner's tier, zero spirit power and no weapon or melee figures) or an `ability_slot` value. The condition is the ability's own
   (`ability.<key>.…`) or a global one; the toggle appears in the Conditions panel from the modifier's tier on, labelled with the
   ability's name.
4. **Value.** The ability's prop at its tier (A6: the upgrades of tiers 1..t applied in order), then M1 spirit scaling (the
   spirit power resolved without the modifier's own stats: spirit power and spirit power % resolve at 0, M2), boon scaling (A15),
   × the stack count; `negate` flips the sign. Self stats resolve with no weapon, melee, duration, range or cooldown figures
   (M54: they are built from these values); an enemy stat's value resolves with the full context (so a `duration` scale on an
   enemy value would read the build's duration %: the bound's preconditions exclude any such scale).
5. **Scope.** `target: 'self'` modifiers feed the build's stats; `target: 'enemy'` modifiers on an enemy-side stat feed the
   target (M8, M9); a self amp, or an enemy modifier on a non-enemy stat, does nothing (as for an item). `appliesTo` (M19) limits
   a modifier to the matching abilities' own rows; `exceptUltimate` keeps it out of the ultimate's own resolution.
An ability differs from an item in three ways: it costs nothing (no M11 investment, no spend), its values read its props at
its tier, and its modifier is gated by its tier. A fourth, in lane mode only: A127's debuff uptime reads `itemTiming`
(`engine/src/lane.ts`, `compute.ts`), which exists for item owners only, so an ability's `enemy_weapon_damage_pct` /
`enemy_fire_rate_pct` debuff would count at 100% uptime. No ability carries such a debuff yet; the timed conditions of the next
task will handle it (the engine is unchanged). Lane mode's `nonDominatedTierSets` (A133) assumes a higher tier is never worse,
which an ability penalty at a higher tier would break (no proof depends on it: the optimiser's bound ranges over every tier set). The trace step of a stat line carries the ability's name and key (the label is
`<ability name>: <stat>`, the same form as an item's), so the web's stat tooltips name the ability.

**No double count.** An ability's modifier changes the *build's* stats. A row of the same ability whose own amount already
includes the buff (a card figure that adds it) must not also carry the modifier, and a buff the page limits to the ability's own
bullets or damage is a modifier with `appliesTo`, not a build-wide one (curation rules; the engine does not guess).

**The bound (M40).** An ability's modifiers are ingredient sources like an item's (M40.2.5): per ability and ingredient the
largest contribution over the tiers the ability can reach, summed over the abilities, added to x(P) at every node. The proof, step
by step (each inequality is one the code asserts, `packages/optimiser/src/bound.ts`, `prepareBound`, `boundWith`):
1. *Pooling.* For a build with items C and tier set τ, each stat the engine resolves is a function of the pooled modifiers of
   the owners C ∪ {abilities at τ}: M2's flat sum and Σ ln(1 + %), M8's shred, M32's chance, the additive stats' sums. Each
   pooled quantity is the sum of its owners' parts, and each part ≥ the same part with penalties counted as 0.
2. *Per-ingredient maximum.* The ability vector A (per ingredient: Σ over abilities of the maximum over reachable tiers of that
   ability's contribution) satisfies (Σ_i c_{i,τ_i})_I ≤ A_I for every valid tier set τ, because τ_i is one of the reachable
   tiers of ability i (or `locked`, contributing 0 ≤ the maximum, every c ≥ 0). The maxima are taken per ingredient and per
   ability independently, so A may combine tiers no single tier set has (tier 1 of one ingredient with tier 3 of another): a
   valid, looser ceiling. The tier sets' ability points and unlock counts are ignored too (looser, valid).
3. *Values.* Each contribution is the modifier's value at the larger end of [0, SP̄] (an affine function of spirit power, by the
   M40.1 precondition (c), takes its extremes at the ends), times its stack count or toggle state at the settings (taken exactly,
   or at min(cap, max) for a stored ramp in a fight: at least the time average; the bound's `conditions` record also gets that
   count for an ability's ramp, so the ability's own rows gated by the condition read it in D⁺ as an item's do: without it a
   ramp-gated row would read its default of 0 stacks and be lost), counted only when the condition is on and the
   tier is reached. A modifier that lowers a higher-is-better stat contributes 0 (penalty). SP̄ includes the abilities' flat spirit
   power and spirit power % (M40.2.2), so it is ≥ the spirit power of every build whatever its tier set; the modifiers' values at
   SP ≤ SP̄ are then ≤ their values at the larger end.
4. *The optimistic pass.* D⁺ strips the abilities' modifiers and the boosters carry X = x(P) + LP(R) + A (M40.3, M40.4): X ≥
   x(C) + a(τ) for every completion and tier set, ingredient by ingredient. Every engine step is non-decreasing in the booster
   values (M40.4), so every stat, and so every row the ability and item terms read from D⁺, is ≥ the real one. Because the
   abilities carry no modifiers in D⁺, the row of ability i at tier t depends only on t and the node's stats: M40.5's per-tier
   maximisation is exact for it, and the maximum over a tier set's abilities is at most the sum of the per-ability maxima (M40.5).
5. *Cooldowns.* The per-node cooldown check (M40.1) reads the boosters' spirit power and the sums of the ability cooldown % and
   item cooldown % ingredients from X, which contain A: an ability that gives enough cooldown reduction to make some cooldown
   non-positive at the ceilings makes the node +∞ (explored, never pruned).
6. *Tangent bound* (M40.10): the model's x(P) and its node ceilings start from A as the other ingredients do; the log-concave
   pieces are functions of x alone, and ℓ is non-decreasing in every ingredient.
What is **not** covered (a stated M40.1 precondition, bound +∞): an ability modifier that is an extra cast or a magazine-limited
clip modifier; a product in a modifier or a condition it reads; a modifier value with a scale other than spirit power or boons
(weapon, melee, duration, range, cooldown, charges) or with a spirit coefficient below 0; a stack cap that scales; a context
threshold that reads weapon figures. A buff that is *timed* (a duration under a cooldown) is a toggle that counts as fully on
(the item-pass rule): the curation states the duration and cooldown in the toggle's label, M56 does not model uptime.
Relevance (spec 5.1, `relevance.ts`) keeps every item on a stat in the family (weapon, ability, melee, defensive) of a stat any
of the hero's abilities gives, for every measure; the always-on view (`alwaysOn.ts`) turns an ability's toggles off and gives a
stored ramp on an ability's stacks condition its M38 average over the window (the smallest over the tiers, since a stack
default is one number), as for an item.

Evidence: `packages/optimiser/test/soundness.test.ts` ("M56": Infernus with a self weapon % behind a toggle, a self fire rate
with stacks from tier 1, an enemy spirit shred that scales with spirit power, a self spirit amp from tier 2 (inert), cooldown
reduction, flat spirit power, spirit power % from tier 3, an enemy amp behind a context condition; brute force over every
tier set for the weapon, combo and fight measures, any / gun / spirit, Lane and Early, toggles, stacks and target health
varied; the ability vector and the spirit power ceiling checked by value; one failing case per precondition; phase 2 proves the
optimum), `bound-property.test.ts` (random problems with the same hero, drawn toggles and stacks), `ability-modifiers.test.ts`
(an ability's modifier gives the same stats as an item's; relevance; the always-on view); the review fixes are in
`soundness.test.ts` ("M40.1 (e)": the counterexamples for fire rate, clip, reload, spirit power and spirit damage reduction; "mutation
guards": the cooldown, tier-maximum, sum, ramp and cap cases; "more modifier fields"; "minEhp"), `apps/web/src/test/
ability-modifiers-ui.test.tsx` (the toggle in the Conditions panel; the stat line names the ability).

## A6 note (Stage 2, Task 3b, ruling S8). Scale-only `Multiply` on upgrade deltas
Not a new formula: how a raw upgrade delta is read (A6). In `Data:AbilityData` a delta carries `Multiply` either on the entry
(the value and every coefficient multiply: Baba Hexing Brew T3 ×1.3333, Ground Strike T3 ×2.2) or only on its Scale (Flawless
Advance T3 {+30 / +45 / +65, spirit ×1.15}; Puddle Punch T3 `Damage` {−40, melee ×0}; Rend and Bashdown T3 {0, melee ×0}). The
ingest keeps a scale-only `Multiply` as `op: 'add'` with `multiply: true` on that scale; the engine (`applyUpgradeDelta`) adds the
value and multiplies the existing coefficient(s) of that scale type (none: nothing added). Flawless Advance T3 `PerfectDamage`
is then 65 + 65 = 130 with spirit 1.55 × 1.15 = 1.7825 (the card's "+65 Perfect Damage with improved Spirit scaling"); Puddle
Punch T3 `Damage` is 20 + 20 − 40 = 0 with melee 0.6 × 0 = 0 (its T3 hit is heavy melee, `DamageHeavyMelee`). The optimiser's
bound (M40.1) and the web's upgrade text read deltas through the same step. Test: `packages/engine/test/upgrades.test.ts`.

## M57. Timed conditions: buffs and debuffs that last a set time after each cast (AE4, G1) (`stats`, `damage_amplification`, `damage_resistance`, `weapon_damage`)
A toggle or stacks condition owned by an ability may carry `lasts`, a `ValueRef` in seconds (a duration scale reads ability
duration %, A14). The effect it gates starts with a cast of the ability and lasts `lasts` seconds. It counts weighted by the
share of time it is up, so a 6 s buff on a 24 s cooldown counts a quarter of its value. Two shares, no others:
- **Steady share** (`computeBuild`, the stat panel, sustained figures, the weapon measure, the combo): min(1, `lasts` ÷ the
  ability's resolved cooldown), 1 when the ability has no cooldown. The cooldown is the one the ability's rows use (A14, cooldown
  reduction, M19's own stats for an ability with filtered modifiers); charges are ignored (a lower share, so a floor).
- **Fight share** (`fightDamage`, so `measure` fight, M43, and lane damage): the covered seconds of the merged windows
  [t, t + `lasts`) in [0, T) ÷ T, with t the ability's cast times of M38 (`castTimes`), charges included (M53). Overlapping windows
  (back-to-back casts, a charged ability) count once; a window cut by the end of the fight counts what is inside; with no
  cooldown there is one cast at t = 0.
A modifier's value is multiplied by the share (and, for a stacks condition, by the stack count): the trace line reads
`<ability>: <stat> × <share> of the time up (M57)`. A timed condition that is off contributes nothing, as any toggle. Time-averaging
is exact for damage that is linear in the stat and an approximation otherwise (two buffs up together multiply, the average does
not): the rows are `approximate` (proposed A168).
**How the fight gets cast times and `lasts` before the stats are final.** They depend on the ability's cooldown, duration % and
charges, and the Dataset check forbids a timed modifier on exactly those stats (`ability_cooldown_pct`, `ability_duration_pct`,
`ability_charges`, `item_cooldown_pct`) and on spirit power in a hero whose window or cooldown scales with it. So a pre-pass
resolves the stats with every timed modifier left out (per ability with its own filtered modifiers, M19), reads `lasts`, the
cooldown and the charges from them exactly, and the main pass then multiplies. The pre-pass runs only for a build that has a timed
modifier switched on (a build with none does no extra work), is cached with the other tier-variant work, and for a timed bullet
row alone (no timed modifier) the main pass's own stats are the pre-pass. The fight does the same once more: the first
evaluation's `meta.timed` (lasts, cooldown, charges) gives the windows, and the build is evaluated again with the fight shares
(`CoreOpts.timedShares`), like M38's ramp averages and M42's zone pieces (it reuses their merging of intervals and their masks).
**Bullet-triggered rows gated by a timed condition** (M58): outside a fight the row's per-second figure × the steady share; in a
fight only the firing seconds that fall inside the windows (the M38 firing timeline, paused during channel locks, M49, so no
firing second inside a lock counts) and, with zone pieces, inside the piece (M42). The row keeps its while-up figure in the fight's
own evaluation, so nothing is weighted twice. In the **combo** a timed bullet proc adds its one hit unweighted, as any bullet proc
(a hit is a count, not a rate; the bound's treatment is the same).
**Lane mode (M41).** An ability's enemy-output debuff (`enemy_weapon_damage_pct`, `enemy_fire_rate_pct`) gated by a timed
condition reaches `outputCut` already multiplied by its steady share (the modifier's value in `ownTargetMods`); M41's uptime
(`itemTiming`) exists for item owners only, so an ability owner reads 1 and is weighted once. An untimed ability debuff stays at
full value. A shred or amp crossing to a teammate is the source's steady-share value. Test: `timed-conditions.test.ts`.
**Always-on only** treats a timed condition as any toggle or stacks default (off, 0): nothing it gates counts.
**Not modelled:** the share of a timed buff with the stacks ramp (M38) is the product of the two averages; a timed condition's
window does not shorten or lengthen with a refresh on hit.
**Bound.** A timed condition counts as plainly on (M40.1, M40.2.1): share ≤ 1. Evidence: `packages/optimiser/test/timed-bound.test.ts`.
Tests: `packages/engine/test/timed-conditions.test.ts` (steady share, fight share with one cast, two casts, overlapping windows,
a charged ability, a window longer than the fight, stacks, lasts reading duration %, lane), schema `Dataset` cases, and
`apps/web/src/test/timed-conditions-ui.test.tsx`.

## M58. Bullet-triggered rows owned by abilities (AE4, G10, G11) (`items`, `build_up`)
An ability's `on_hit_proc` with trigger `bullet` or `headshot`, or `build_up`, counts exactly as an item's does:
- **Weapon measure** (`procDps`, `procSustainedDps`, M15): the same rate model (A11, A24, M37 refresh, M23 page chain on items); the
  weapon's hits per second give the rate. The proc's own cooldown is not cut by item cooldown reduction (M18: an ability's is an
  ability cooldown).
- **Combo:** a proc adds its hit once and its nested rows once (M15, M26), not × charges (it is no cast); a build-up adds nothing;
  the rows a bullet row fires (`onTrigger`, a build-up's triggered row) are never counted as casts, and an extra cast (M31)
  does not repeat them. They are also never the "triggering ability hit" of an item's %-of-hit proc (M22, M25, M34, M36).
- **Fight** (M38): a rate row over firing seconds (the M49 clock, so none inside a channel lock), as an item's; a timed gate
  (M57) restricts it to the windows.
- **Delivery (M43):** the class an item's bullet proc has, `gun`, whatever the damage type, so a Spirit build counts none of it
  and a Gun build counts it (`deliveryOf('ability', profile)`).
- **Tiers and conditions:** the row exists from its `minTier` and while its condition is on, as every ability row.
- **Dataset check:** no `amountPctOfHit` on such a row (an ability row has no triggering hit). The bound's preconditions are in M40.1.
- **Power Surge (G11)** fires once per burst: its chance is 1 ÷ the weapon's bullets per burst, a literal the curation pins
  against the hero's weapon data.
Tests: `packages/engine/test/ability-bullet-rows.test.ts` (the same rows owned by an ability and by an item give the same weapon,
combo and fight figures, any / gun / spirit; windows, overlap, channel lock; tier gating; the extra cast).

## M59. Build-up with a per-target cooldown (AE9, G15) (`build_up`, `fightDamage`; Mina rev 245375 "PerTargetCooldown", Build-Up page)
`build_up.cooldown` (a `ValueRef`, nullable, optional): after the status fires on the target it cannot fire again for this many
seconds. Ability rows only, not together with `refreshOnHit`, not gated by a timed condition (M57: the fight spaces the triggers on
the firing clock, which a window would have to cut): the Dataset check. A value of 0 or below, or null, is no cooldown.
- **Rate** (weapon measure, `procDps`, `procSustainedDps`, M15): triggers per second = min(hits per second ÷ shots to trigger,
  1 ÷ cooldown), then A24's cap (1 ÷ the triggered effect's duration) as for any build-up; damage per second = that × the triggered
  row's per-use damage. `procDps` reads the hits per second while firing, `procSustainedDps` the sustained cycle's (M4), as before.
- **The meter during the cooldown (the choice, proposed assumption).** The meter keeps filling while the status is on cooldown
  (capped at 100%). The next trigger is the first hit at or after the cooldown's end that finds the meter full. That is the reading
  `min(hits per second ÷ shots, 1 ÷ cooldown)` implies: when firing is fast enough the next trigger comes exactly at the cooldown's
  end, so the rate is 1 ÷ cooldown. The lower reading (the meter starts to fill only after the cooldown ends) would give
  1 ÷ (cooldown + refill time). The meter's own decay (M12) is not modelled, as for every build-up.
- **Fight (M38).** A build-up with a cooldown triggers at discrete times, not as a rate over firing seconds (a build-up without one is
  unchanged). With F = shots ÷ hits per second (seconds of firing to fill the meter) and the weapon's firing clock c(t) (the M38 magazine
  timeline, paused during a channel lock, M49, so a reload or a lock fills nothing): the first trigger is at the first t with
  c(t) = F; after a trigger at t_k the next is the first instant at or after e = max(t_k + spacing, the t with c(t) = c(t_k) + F)
  at which the weapon is firing (a full meter needs a hit: when e falls in a reload or a lock the trigger waits for firing to resume).
  spacing = max(cooldown, the triggered effect's duration) (A24). Only triggers before T count; each deals the triggered row's per-use
  damage, a DoT or pulse cut by the ticks that land before T as a cast's are (M38) and, in a zone piece (M42), only inside it. The
  cooldown is wall-clock seconds, the refill is firing time. Delivery is gun (M58). Example (synthetic hero, 9.5238 hits per second,
  magazine 2.625 s, reload 2.35 s): 5 shots, a 2 s cooldown: triggers at 0.525, 2.525, 5.40, 7.40 s; a fifth would need the third
  magazine (10.275 s), so four in 10 s. Tests: `packages/engine/test/ae9.test.ts`.
- **Which cooldown.** The prop's own value (A6 upgrades, A14 scales). Ability cooldown reduction does **not** cut it unless the prop
  carries a `cooldown` scale (as `AbilityCooldownBetweenCharge` does not, M53); item cooldown reduction never applies to an ability row.
- **A `cooldown`-type scale on a damage input** (Card Trick's `CardResourceGenPctScale`: 68, T3 76, one scale of type `cooldown`,
  coefficient −1). The engine's A14 branch multiplies the value built so far (base plus the additive scales: spirit, boons, weapon and
  melee) by `1 − coef × cooldown% ÷ 100`, so with coefficient −1 and 30% ability cooldown reduction `68 × 1.3 = 88.4`; at 0% no step
  is added. The other multiplicative scales (duration, range) multiply on top. Used as a factor of a `product` (M50) in `perHitPct`:
  `CardResourceGenPctScale × CardResourcePerBulletHit × 0.01` = 2.72% at 0%, 3.536% at 30%. Note: the research (stage3-research 4.4)
  reads the page's `100 − 10000 ÷ (100 + CDR)` percent as agreeing with this; the two differ for any CDR above 0 (at 30: +23.1% on the
  page's expression, +30% from the data's scale; the page's CDR variable may be a different quantity). The engine's behaviour is unchanged.
  The bound's treatment is in M40.1.

## M60. Stacks per bullet hit (AE9, G16) (`fightDamage`; Haze's Fixation, Fixation page)
`stacks.ramp.perHit` (a `ValueRef`) with an optional `headshotBonus`: a third way for a stack count to build (exactly one of
`perSecond`, `secondsToMax`, `perHit`; `headshotBonus` only with `perHit`; ability conditions only). The count rises by `perHit` for every
bullet that hits and by `headshotBonus` more on a headshot, up to `cap` (limited to the condition's `max`, as M38).
- **Rate.** Stacks per second of firing = hits per second × (perHit + headshotBonus × the settings' headshot rate), the hits per
  second the weapon row uses (rounds per second × the bullets that deal damage per shot: `hitOnceAcrossAllBullets` counts one, M4).
- **Fight (M38).** The ramp averages as every ramp does (0 at the start, linear to the cap, `cap × (1 − t_max ÷ 2T)` once the cap is
  reached), but **over firing time, not wall time**: the stacks change only with bullets, and the bullet damage they raise is dealt only
  while firing, so the figure that multiplies the per-second damage is the average over the firing seconds. `averageRampStacks` is
  evaluated with the window's firing seconds (the M38 magazine timeline with the locks of every channel ability cast, M49) in place of T
  and the rate per firing second. A 4 s window on the synthetic hero holds 2.625 s of firing: 9.5238 × 2.625 ÷ 2 = 12.5 stacks, not the
  wall-time 9.5238 × 4 ÷ 2 = 19.05. The locks are those of every channel ability cast; a fight that leaves a channel uncast fires a little more, so the average used is a little
  lower than that fight's (a floor). Outside the fight (`computeBuild`, the weapon measure, the combo) the condition reads its default stack count, as every
  stored ramp does; a count the build sets wins in the fight too.
- **Not modelled:** stack decay (Fixation's stacks last 6 s or 11 s: the page does not say whether they refresh), whether stacks past the
  cap keep producing a stack-count proc, and the stacks' own lifetime beyond the ramp (G16: the lower reading).
- **Dataset check (no cycle).** A modifier gated by a per-hit ramp may not give `fire_rate_pct`, `clip_size_pct`, `clip_size_flat`,
  `reload_time_pct`, `spirit_power` or `spirit_power_pct` (they move the hit rate the stacks are built from, directly or through a hero's
  fire-rate scaling with spirit power, A8).
Tests: `packages/engine/test/ae9.test.ts` (the cap reached mid-fight, the firing-time average, a 50% headshot rate, pellets, a count set
by the build), schema `Dataset` cases.
