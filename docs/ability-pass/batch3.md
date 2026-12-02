# Ability pass, batch 3: notes

Heroes: Baba, Rem, Victor, Apollo, Graves, Nurse Harrow, Mirage, Celeste. Curation:
`packages/ingest/src/curation/abilities/batch3.ts`; tests: `packages/ingest/test/curation/abilities-batch3.test.ts`.
Pages read from the ingest cache with `scripts/show-ability-page.ts <key> --props` (revids as in data/ability-pages.json).

Result: 8 curated (6 partial), 7 unmodelled, 0 no_damage. No literal numbers: every value is a prop on the ability.

Assumption ids: AP4 = A139 and AP6 = A141 as R11 assigns them. The batch-specific proposals below (B3-1 …) have no
number yet.

## Curated

### Threadsap (ability_baba_bubbling_brew), Baba 245406: partial
- Counted: one burst of `Damage` per cast (instant, one hit). The data gives it no spirit scaling, so it is 50 at any
  spirit power and every tier.
- Not counted: the per-bullet spirit damage while Baba holds stolen spirit (`MagicDamagePerBullet`, lasting
  `DebuffDuration`; T1 and T2 change only these), AE4. The stolen spirit power (`TechPowerGain` ×
  `StolenSpiritEffectiveness`%, capped by `MaxStacks`), AE5. T3's extra charge, AE6 (R8).
- Assumption: none new.
- Data: `TechPowerGain` and `StolenSpiritEffectiveness` are unit `unknown` in the dataset (a count of spirit points and
  a percent).

### Granny Long Legs (ability_baba_bench_run), Baba 245406: partial
- Counted: one heavy-melee ground pound (`HeavyMeleeSpiritDamage`) per cast.
- Not counted: further kicks (`MeleeSpiritDamage`) and pounds during `AbilityDuration`; the engine has no melee hit
  rate (no AE covers this yet).
- Proposed assumption B3-1: "While Granny Long Legs is active, one heavy-melee ground pound lands per cast; further
  kicks and pounds are not counted (no melee hit rate), as PA6 counts heavy melee once per combo."
- Tiers change only utility.

### Feed The Birds (ability_baba_ultimate_2), Baba 245406: curated
- Counted: one pigeon barrage of `BarrageMaxDamage` per cast, as an instant hit at the end of the channel (not a dot:
  the damage is dealt once, when the channel ends). T3 adds +125 and a 1.5 spirit scale through the prop.
- Assumption: AP4 (A139), full channel: the page's per-tick table reaches 100% of the max after 8 bread ticks.
- One pigeon per target (`MaxLockonStacks` 1).

### Naptime (ability_familiar_ability01), Rem 247424: curated
- Counted: one wake hit (`AwakeDamage`) per cast. Tiers change only utility (T3 cooldown).
- Left out: the slow and the sleep (not damage).

### Shocking Reanimation (ability_frank_revive), Victor 244427: partial
- Counted: the revive blast (`Damage`, T3 +175 through the prop), behind the toggle `ability.ability_frank_revive.just_revived`
  "Victor has just revived", default off (gate ruling R5). When on, it counts once per cooldown like any ability.
- Not counted: T1's fire rate (`BonusFireRate`) and per-bullet spirit damage (`BonusDamagePerBullet`) while the ability
  is on cooldown after a revive (AE4, AE5).
- Proposed assumption B3-2: "Shocking Reanimation's blast needs Victor to die and revive, so it is off by default
  (toggle "Victor has just revived"); when on it counts once per cooldown." (AP2's rule: a trigger that needs your death
  is off.)
- Data: `BonusFireRate` exists only as a T1 delta (no base prop).

### Itani Lo Sahn (ability_fencer_ultimate), Apollo 247416: partial
- Counted: `ImpactDamage` and `DelayedDamage`, one hit each per cast (both land on a struck target, card).
- Not counted: the delayed hit's +`BonusDamagePercent`% below `LowHealthEnemyThresholdPct` health (AE7; the card ties
  the bonus to the delayed damage, so only that row is approximate). T3 adds only to `BonusDamagePercent`, so T3 changes
  nothing counted; the T3 text/data question in the table stays open and is moot until AE7.
- Not modelled: the time slow's damage reduction on the target (`IncomingDamageReductionPercent`), which cuts other
  damage dealt during the slow.
- Data: T3 card text is the placeholder "IGNORED[]% Max Health Damage" while the delta is `BonusDamagePercent` +60.

### Borrowed Decree (ability_necro_gravestone), Graves 245407: partial
- Counted: one ghoul explosion (`Damage`) per cast.
- Not counted: further ghouls. The gravestone summons `SummonBurstCount` every `SummonFrequency` for `AbilityDuration`,
  but neither page nor card says how many reach and explode on one target (R5). T3's current-health hit on ghoul death
  (AE10). `BonusSpiritDamagePercentage` and the per-stack spirit-resist props (`TechArmorDamageReductionPerStack`,
  `MaxStacks`), whose meaning neither source gives (R5). Ghoul melee hits only troopers and haunts (page), so it is out.
- Proposed assumption B3-3: "Borrowed Decree: one ghoul explodes on the target per cast; how many more reach one hero is
  not given, so they are not counted."
- Data: the card description starts "Innate: Abilities can summon Ghouls …", which reads like Graves's innate, not this
  ability. `MaxGravestones` is unit `unknown` (a count).

### Leech Therapy (ability_nurse_leech_therapy), Nurse Harrow 245216: partial
- Counted: a `dot` of `DPS` (per second, card "Damage Per Second") for `AbilityDuration`, ticking every `TickRate`
  (A5). Not a zone: the leeches attach to the target (R7). T3 adds a 0.3 spirit scale through the prop.
- Not counted: more than one `DPS` on one target. Neither page nor card says whether `DPS` is per leech or for the whole
  jar, or how many of the `LeechCount` leeches attach to one hero (R5). Counting it once is the lower reading of both.
  T2's spirit power per picked-up leech: stacks default to 0 (AP6, A141) and the buff waits for AE5.
- Proposed assumption B3-4: "Leech Therapy deals its listed DPS once to a target for its duration; whether more leeches
  multiply it is not given."
- Data: hand check at T0, SP 100: 42 DPS, floor(5 / 0.38) = 13 ticks of 15.96 = 207.48 (the test pins it).

## Unmodelled (R3, R4, R5)

### Tag Along (ability_familiar_attach), Rem: buff-only (R4)
No damage. The T3 spirit power buff (+`TechPowerPercent`%, +`BonusSpiritPower`, for `HopOffEffecDuration` after
napping) waits for AE5. Heals are out of scope.

### Lil Helpers (ability_familiar_helpinghands), Rem: unsettled (R5)
`Damage` 20 (flat, no scaling) is on the card, but neither page nor card says what it hits. The only hero damage the page
names is 1 per available helper when Rem is killed (a death trigger; `DPSPerSprite` 1 may be it). The trooper buff helps
troopers only. The automatic one-hit row is removed. **Ruling wanted:** the table proposed `no_damage`; this batch uses
`unmodelled` because `no_damage` is only for abilities with nothing damage-relevant, and `Damage` is unexplained.

### Aura of Suffering (ability_frank_painaura), Victor: unsettled (R5)
A toggled aura, damage every `TickRate` (page), DPS climbing from `MinDPS` to `MaxDPS`. Unsettled: the climb time
(`AbilityDuration` 8 s, no duration scale, may be it; nothing says so) and how long the aura is on (a toggle, no
duration), so a per-use total needs a guess. Unsettled: `Damage` (0 + 1.1 × SP), which the old automatic row counted;
removed. T3's +16% damage taken waits for AE5. **Ruling wanted** if a floor is acceptable, for example a passive
`pulse` (M30) of `MinDPS` every 1 s with no duration (the aura held all fight, no ramp). Not done here: the 1 s interval
is a unit, not a page figure, and "held all fight" is a positioning choice.
- Data: T2's delta key is `MinDps`, the base prop is `MinDPS` (already in Data observations).

### Flawless Advance (ability_fencer_lunge), Apollo: unsettled (R5, R10)
T3's deltas are `multiply` ×30, ×45, ×65 on `BaseDamage`, `MaxDamageBeforePerfect`, `PerfectDamage` (and their spirit
scales) while the text says "+65 Perfect Damage". Under A6 the T3 perfect stab reads 65 × 65 = 4225 + 100.75 × SP, so any
row on these props is badly wrong at T3 and the optimiser would favour it; no profile can be limited to tiers 0–2. Also
open: which figure a stab deals (hold timing is a player choice) and whether all `MaxStabs` stabs hit. The old automatic
row (`BaseDamage`, ×30 at T3) is removed. **Ruling wanted:** fix the T3 deltas as additions in the ingest (R10) and rule
on the stab figure (e.g. `PerfectDamage` × `MaxStabs` behind a "perfect timing" toggle); then this is a two-line curation.

### Essence Theft (ability_necro_fear), Graves: buff-only (R4)
Steals weapon damage (`MaxStolenAttackDamage`) for Graves and spirit resist (`MaxStolenSpiritResist`) from the target,
built per bullet over `ShootDurationForMax`. Waits for AE5 (and AE9 for the per-bullet build).
- Data: `MaxStolenSpiritResist`, `ProgressLossMultiplier`, `MeleeBuildUp` are unit `unknown`.

### Djinn's Mark (mirage_sand_phantom), Mirage: unsettled (R5, AE9)
The page gives the payoff (1/2/4/8/16 × `ProcDamageBase` at 1–5 marks, consumed at once by the active) but not what
applies a mark or how often (`ProcChance` 100 and a per-target `ProcCooldown` suggest a hit trigger it does not name), nor
when marks pay out without the active.
- Data: `DMarkMultiplierPerStack` 2 is unit `unknown` (a multiplier).

### Light Eater (ability_unicorn_radiantblast), Celeste: gate ruling R5
Unmodelled until the mark mechanic is settled. Unsettled: which prop is the cone blast and which the follow-up
(`Damage`, which T3 raises, or `FlareDamage`); whether the follow-up is spent on Celeste's first attack (the page: a
melee "detonates" the full bonus) or repeats per attack, at most every `TickRate`, for `AbilityDuration`. A per-attack
follow-up would need AE4. The old automatic one-hit row (`Damage`) is removed.

## Proposed mechanics text

None new: every curated row uses existing profile kinds (instant, dot) and an ordinary toggle.
