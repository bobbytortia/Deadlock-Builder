# Ability pass, batch 4: melee scales

Heroes: Bebop, Drifter, Billy, Viscous, Yamato, Silver. Curation: `packages/ingest/src/curation/abilities/batch4.ts`;
tests: `packages/ingest/test/curation/abilities-batch4.test.ts`.

Rule used for this batch: an amount with a `melee` or `heavy_melee` scale is never curated as its flat base alone. Only
a separate spirit component (its own prop, card type `tech_damage`) is curated now; the melee part waits for AE2.

Assumption ids: profiles cite the proposed AP numbers in comments (`ASSUMPTION(APn)`) with an empty `assumptions` array,
because the A numbers (A136+) are assigned at integration. Integration should fill in the A ids listed below.

Summary: 4 curated (Hyper Beam, Rend, Bashdown, Power Slash), 7 unmodelled, 0 no_damage.

## citadel_ability_uppercut: Exploding Uppercut (Bebop, rev 247426): unmodelled

- Counted: nothing.
- Left out: the hit on the launched target, `UppercutDamage` = 0.01 + 1 × light melee (AE2). `LandingDamage` is left
  out for good on one target: the page says the launched enemies don't take the landing damage; it hits others near the
  landing spot. T2's +30% weapon damage for 9 s after a hero hit needs AE5. The fire-rate slow is lane mode only.
- Assumption when AE2 lands: AP1 (`melee` is light melee).

## citadel_ability_bebop_laser_beam: Hyper Beam (Bebop, rev 247426): curated

- Counted: `beam`, a spirit `dot` of `DPS` for `AbilityChannelTime` (11 s), ticking every `Interval` (0.1 s), from the
  page's note that damage is dealt in `Interval` steps. T2 +108 `DPS` is picked up through the prop. Not a zone: the beam
  is aimed by Bebop, not a ground area (R7). Not approximate.
- Left out: the close-range penalty (`BeamCloseDamagePercent` 75% within about 9 m of the arm). The 9 m figure is only on
  the page and the engine has no per-row distance cut, so the target is taken to be beyond it. T3 lifesteal is healing.
- Assumptions: AP4 (full channel), AP5 (the target stays in the beam). Proposed new text: "Hyper Beam's target is more
  than about 9 m from Bebop's arm, so the close-range 25% damage cut does not apply."

## drifter_blood_blast: Rend (Drifter, rev 244405): curated, partial

- Counted: `swipe`, one spirit `instant` hit of `BonusDamage` (40 + 1.4 × SP; T1 +40).
- Left out: the close-range melee bonus, `Damage` = 1.2 × light melee within `RangeForBonusDamage` (8 m); from T3
  `DamageHeavyMelee` = 0.55 × heavy melee (AE2). The old auto row read `Damage` (0 today) and is replaced.
  `approximate: true`.
- Assumption when AE2 lands: AP1; the melee part uses a `context` distance condition ≤ `RangeForBonusDamage`.
- Data oddity: the prop names run against their meaning. `BonusDamage` is the base spirit hit and `Damage` is the
  close-range melee bonus.

## ability_drifter_hunger: Bloodscent (Drifter, rev 244405): unmodelled (R4)

- Counted: nothing (buff only).
- Left out: `AmpDamagePercent` amplified damage against heroes below `LowHealthThreshold` (T3 +12), and
  `WeaponDmgPerIsolationKill` permanent weapon damage per isolated kill (AE5).
- Assumptions when AE5 lands: the amp sits in the additive pool behind a `context` target-health condition; kill
  stacks default to 0 (AP6). The page says the permanent weapon damage also applies to melee.

## ability_punkgoat_ult: Bashdown (Billy, rev 246716): curated, partial

- Counted: `shockwave`, one spirit `instant` hit of `Damage` (35 + 1.1 × SP). This keeps what the auto row counted.
- Left out: the bat slam's melee damage, `MeleeDamage` = 0.9 × light melee, from T3 `HeavyMeleeDamage` = 0.5 × heavy
  melee (AE2). T2's second charge (AE6, R8). `approximate: true`.
- Assumption: AP3 (the shockwave hits the pulled-down target once per cast). AP1 when AE2 lands.

## ability_punkgoat_blasted: Blasted (Billy, rev 246716): unmodelled (R4)

- Counted: nothing (buff only).
- Left out: wrecked, `BulletDamageAmp` (10, T2 +7) more bullet damage taken for `BulletDamageAmpDuration` after a melee
  hit (AE5; on by default under AP2 once modelled). Bonus health and ammo refills aren't damage.
- Data oddity: `BulletDamageAmp` has unit `flat`, but the T2 text gives it as a percent ("+7% Wrecked Bullet Amp").

## viscous_telepunch: Puddle Punch (Viscous, rev 244430): unmodelled

- Counted: nothing. The old auto row (20, the flat base of a melee-scaled amount) is removed, because it silently
  dropped the melee part.
- Left out: the punch, `Damage` = 20 + 0.6 × light melee as melee damage (T1 +20). The page calls 20 the non-melee base,
  but it is part of the melee hit, not a separate spirit part. From T3 it's `DamageHeavyMelee` = 40 + 0.6 × heavy melee
  (AE2). T1's extra charge needs AE6.
- Data oddity (already in docs/ability-effects.md): T3 multiplies `Damage` by −40, so its melee coefficient becomes
  −24. That must be fixed (R10) before AE2 reads the scale.

## citadel_ability_power_slash: Power Slash (Yamato, rev 244434): curated

- Counted: `slash`, one spirit `instant` hit of `FullChargeDamage` (145 + 1.96 × SP; T3 +150 and +0.53 coefficient).
  The card type is `tech_damage`. Not approximate.
- Left out: the page's partial-charge stages (30% and 50%); not needed under AP4.
- Assumption: AP4 (charged to the 1.4 s full stage).

## citadel_ability_flying_strike: Flying Slash (Yamato, rev 244434): unmodelled

- Counted: nothing. The only damage is `Damage` = 1.2 × light melee on arrival (AE2), with no spirit part. The old auto
  row (0 today) is removed.
- Left out: T2 +`SpiritBonus` spirit power for `BuffDuration` (AE5; on under AP2), T3 charges (AE6).

## ability_werewolf_unloadgun: Slam Fire (Silver, rev 245338): unmodelled

- Counted: nothing.
- Left out: the empowered shots (`MaxShots`, `BonusFireRate`, `CurrentHealthDamagePercentage` of current health as
  weapon damage) need AE3 and AE10. T1 `BaseAttackDamagePercent` needs AE5. T3 `BonusCurrentHealthDamagePercentage` if
  every shot hits needs AE10. `Damage` 40 (no scaling) is unexplained by page and card; this is the open escalation in
  docs/ability-effects.md, so it is not counted (R5).
- Data oddity: `MaxShots` has unit `seconds`; it is a count.

## ability_werewolf_kickflip: Boot Kick (Silver, rev 245338): unmodelled

- Counted: nothing. The old auto row read `Damage` (0 + 0.9 × melee) as spirit and is removed.
- Left out: the kick, `Damage` = 0.9 × light melee (AE2). The page says the kick is melee damage although the card shows
  the spirit icon. `BonusDamage` (25 + 2 × SP, T3 +80) is the spirit bonus on a marked target, but neither page nor
  card says whether the kick itself triggers it or Silver's next hit within `MarkDuration`. The question is escalated in
  docs/ability-effects.md and has no ruling yet, so it is not counted (R5).
- Needs a ruling: once the trigger is settled, `BonusDamage` is a plain spirit `instant` and can be curated without AE2.

## Proposed mechanics text

No new mechanic. All curated rows use existing profile kinds (`instant`, `dot` with a tick interval).
