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
